use std::{collections::HashMap, sync::Arc};

use bitview_plugin_price::{block_payments, block_tally, warm_oracle};
use bitview_primitives::Lengths;
use bitview_types::{
    OracleAmount, OracleBlock, OracleBlockPayments, OracleFit, OraclePayments, PricePoint,
};
use brk_oracle::{
    Config, Oracle, ROUND_DOLLARS, START_HEIGHT_FAST, Tally, bin_to_cents, dollars_bin_offset,
    one_dollar_bin, one_dollar_bin_sats,
};
use brk_types::{BlockHash, Height, Timestamp};
use vecdb::{AnyVec, ReadableVec, VecIndex};

use crate::{Error, OptionData, Query, ReadPin, Result, check_bound};

/// Blocks in one chunk of payments: a day's. Chunks start at its multiples, so their requests are
/// few and fixed, and a settled one never changes.
pub const ORACLE_PAYMENTS_CHUNK: usize = 144;

/// A payments bucket's width, in oracle bins: a tenth, 0.115% of price.
pub const PAYMENT_STEP: f64 = 0.1;

/// Recent payment chunks warmed at startup so initial page loads hit cache without serializing
/// cold chunk rebuilds behind the replay semaphore.
const WARM_PAYMENT_CHUNKS: usize = 8;

/// The blocks an oracle answer reads, pinned: `start..end` on the chain where the last of them
/// is `hash`. Their heights, that hash and the release name the answer before any block is read,
/// and the blocks are read under the same pin.
pub struct ResolvedOracleBlocks {
    pin: ReadPin,
    start: usize,
    end: usize,
    hash: BlockHash,
    settled: bool,
}

impl ResolvedOracleBlocks {
    /// The last block's hash.
    pub fn hash(&self) -> BlockHash {
        self.hash
    }

    /// Whether the answer is whole and its last block lies below the reorg window.
    pub fn is_settled(&self) -> bool {
        self.settled
    }
}

impl Query {
    /// Confirmed block `height`, for [`Self::oracle_block`]: after [`START_HEIGHT_FAST`] (before,
    /// the slow regime's shape profile learns from each pick), and within the oracle's prices.
    pub fn resolve_oracle_block(&self, height: usize) -> Result<ResolvedOracleBlocks> {
        if height <= START_HEIGHT_FAST {
            return Err(Error::OutOfRange(
                format!("the oracle's blocks: after height {START_HEIGHT_FAST}").into(),
            ));
        }
        let pin = self.pin_safe_lengths()?;
        check_bound(&pin, height, pin.lengths().height.to_usize())?;
        self.check_histogram_height(height, pin.lengths())?;
        Ok(ResolvedOracleBlocks {
            start: height,
            end: height + 1,
            hash: self.block_hash_at(height)?,
            settled: pin.lengths().is_settled(Height::from(height)),
            pin,
        })
    }

    /// The oracle at a confirmed block: every candidate bin it scored from the block before's
    /// answer, the bin it picked (the block's price), the smoothed histogram it scored and the
    /// block's outputs as its filter judged them.
    pub fn oracle_block(&self, block: ResolvedOracleBlocks) -> Result<OracleBlock> {
        let (height, safe) = (block.start, block.pin.lengths());
        // (The window's histogram doesn't depend on the seed: the answers do, read as stored.)
        let prev = self.seed_bin_at(height - 1)?;
        let oracle = warm_oracle(self.indexer(), prev, height + 1, Some(&safe))?;
        let bin = self.seed_bin_at(height)?;
        let tally = block_tally(self.indexer(), height, Some(&safe))?;
        reading(height, block.hash, prev, bin, &oracle, tally, false)
    }

    /// The payments chunk from `start` (a multiple of [`ORACLE_PAYMENTS_CHUNK`] past
    /// [`START_HEIGHT_FAST`], else an invalid request), for [`Self::oracle_payments_chunk`]. The
    /// chunk at the tip holds the blocks so far.
    pub fn resolve_oracle_payments(&self, start: usize) -> Result<ResolvedOracleBlocks> {
        if !start.is_multiple_of(ORACLE_PAYMENTS_CHUNK) {
            let first = START_HEIGHT_FAST / ORACLE_PAYMENTS_CHUNK * ORACLE_PAYMENTS_CHUNK
                + ORACLE_PAYMENTS_CHUNK;
            return Err(Error::InvalidParam(format!(
                "the oracle's payments: `start` is a multiple of {ORACLE_PAYMENTS_CHUNK}, as {}",
                (start / ORACLE_PAYMENTS_CHUNK * ORACLE_PAYMENTS_CHUNK).max(first)
            )));
        }
        if start <= START_HEIGHT_FAST {
            return Err(Error::OutOfRange(
                format!("the oracle's payments: after height {START_HEIGHT_FAST}, from 508,032")
                    .into(),
            ));
        }
        let pin = self.pin_safe_lengths()?;
        check_bound(&pin, start, pin.lengths().height.to_usize())?;
        let end = (start + ORACLE_PAYMENTS_CHUNK).min(self.histogram_bound(&pin.lengths()));
        if end <= start {
            return Err(Error::NotFound(format!(
                "no oracle payments from height {start} yet"
            )));
        }
        self.check_histogram_height(end - 1, pin.lengths())?;
        Ok(ResolvedOracleBlocks {
            start,
            end,
            hash: self.block_hash_at(end - 1)?,
            settled: end - start == ORACLE_PAYMENTS_CHUNK
                && pin.lengths().is_settled(Height::from(end - 1)),
            pin,
        })
    }

    /// A chunk's blocks' payments, each read as each of the oracle's round-dollar amounts at its
    /// exact amount in sats, counted by the price each reading implies, in buckets of
    /// [`PAYMENT_STEP`] bins over the block's search window.
    pub fn oracle_payments_chunk(
        &self,
        chunk: ResolvedOracleBlocks,
    ) -> Result<Arc<OraclePayments>> {
        let ResolvedOracleBlocks {
            pin,
            start,
            end,
            hash: last,
            settled: _,
        } = chunk;
        // (Computed once: a settled chunk for good, the others extended incrementally while their
        // previous tail block stays on the chain; a rollback past that block recomputes cleanly.)
        let cached = self.0.payment_chunks.lock().get(start);
        if let Some((cached_end, ref payments)) = cached
            && cached_end == end
            && payments.hash == last
        {
            return Ok(Arc::clone(payments));
        }
        let (compute_start, mut blocks) = match cached {
            Some((cached_end, payments))
                if cached_end < end && self.block_hash_at(cached_end - 1)? == payments.hash =>
            {
                let mut blocks = Vec::with_capacity(end - start);
                blocks.extend_from_slice(&payments.blocks);
                (cached_end, blocks)
            }
            _ => (start, Vec::with_capacity(end - start)),
        };
        let safe = pin.lengths();
        // (Each block's answer before, as stored: where its search window lies.)
        let prevs = self
            .plugins()
            .price
            .oracle_bin
            .collect_range_at(compute_start - 1, end - 1);
        if prevs.len() != end - compute_start {
            return Err(no_oracle_prices());
        }
        let per_bin = (1.0 / PAYMENT_STEP).round() as i64;
        let offsets = ROUND_DOLLARS.map(|dollars| dollars_bin_offset(dollars) / PAYMENT_STEP);
        let min_offset = offsets.iter().copied().fold(f64::INFINITY, f64::min);
        let max_offset = offsets.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        block_payments(
            self.indexer(),
            compute_start..end,
            Some(&safe),
            |height, payments| {
                let prev = f64::from(prevs[height - compute_start]);
                let Some(window) = Config::for_height(height).search_range(prev) else {
                    return;
                };
                // (A bin spans half a bin either side of it: the window's first bucket starts there.)
                let first = window.start as i64 * per_bin - per_bin / 2;
                let mut counts = vec![0u32; window.len() * per_bin as usize];
                // (Most readings miss the window: past a bucket either side, none rounds into it.)
                let near = (first - 1) as f64..(first + counts.len() as i64 + 1) as f64;
                // Conservative integer bounds around `near` (±1 step margin): `one_dollar_bin` is
                // strictly increasing, so amounts outside `[min_sats, max_sats]` cannot hit `near`
                // for any offset in `offsets`.
                let min_sats =
                    one_dollar_bin_sats((near.start + min_offset - 1.0) * PAYMENT_STEP).floor()
                        as u64;
                let max_sats =
                    one_dollar_bin_sats((near.end + max_offset + 1.0) * PAYMENT_STEP).ceil() as u64;
                for sats in payments {
                    if !(min_sats..=max_sats).contains(&*sats) {
                        continue;
                    }
                    let at = one_dollar_bin(sats) / PAYMENT_STEP;
                    for offset in offsets {
                        let at = at - offset;
                        if !near.contains(&at) {
                            continue;
                        }
                        // (A reading on a bucket's edge, as $25 in 25,000 sats is $100,000 exactly, can land
                        // a hair under it in floating point: within a millionth of a bucket is on it.)
                        let edge = at.round();
                        let bucket = if (at - edge).abs() < 1e-6 {
                            edge
                        } else {
                            at.floor()
                        } as i64
                            - first;
                        if let Some(count) =
                            usize::try_from(bucket).ok().and_then(|b| counts.get_mut(b))
                        {
                            *count += 1;
                        }
                    }
                }
                blocks.push(OracleBlockPayments {
                    height: Height::from(height),
                    first_bucket: first as u32,
                    counts,
                });
            },
        )?;
        let payments = Arc::new(OraclePayments {
            hash: last,
            step: PAYMENT_STEP,
            blocks,
        });
        self.0
            .payment_chunks
            .lock()
            .put(start, end, Arc::clone(&payments));
        Ok(payments)
    }

    /// Warms the live oracle cache and recent payment chunks for the published tip before the
    /// HTTP server binds, so initial `/api/oracle/price`, `/api/oracle/live`, and
    /// `/api/oracle/payments/{start}` requests hit cache immediately.
    pub fn warm_live_oracle(&self) -> Result<()> {
        if bitview_vecs::first_price_height().is_none() {
            return Ok(());
        }
        let pin = self.pin_safe_lengths()?;
        let height = pin.lengths().height.to_usize();
        if height == 0 {
            return Ok(());
        }
        self.tip_oracle(&pin)?;
        drop(pin);
        let last_start = (height - 1) / ORACLE_PAYMENTS_CHUNK * ORACLE_PAYMENTS_CHUNK;
        for step in 0..WARM_PAYMENT_CHUNKS {
            let Some(start) = last_start.checked_sub(step * ORACLE_PAYMENTS_CHUNK) else {
                break;
            };
            if start <= START_HEIGHT_FAST {
                break;
            }
            match self.resolve_oracle_payments(start) {
                Ok(chunk) => {
                    self.oracle_payments_chunk(chunk)?;
                }
                Err(Error::NotFound(_) | Error::OutOfRange(_)) => break,
                Err(err) => return Err(err),
            }
        }
        Ok(())
    }

    fn tip_oracle(&self, pin: &ReadPin) -> Result<(usize, Oracle)> {
        let safe = pin.lengths();
        let height = safe.height.to_usize();
        let last = height.checked_sub(1).ok_or_else(no_oracle_prices)?;
        let oracle = self.0.live_oracle.get_or_try_init(pin.revision(), || {
            self.build_live_oracle(height, last, &safe)
        })?;
        Ok((height, oracle))
    }

    fn build_live_oracle(
        &self,
        height: usize,
        last: usize,
        cap: &Lengths,
    ) -> Result<Oracle> {
        if let Some(oracle) = self.plugins().price.oracle_at(height) {
            debug_assert_eq!(
                oracle.ref_bin().to_bits(),
                self.seed_bin_at(last)?.to_bits(),
                "retained oracle ref_bin disagreed with stored oracle_bin"
            );
            return Ok(oracle);
        }
        let seed_bin = self.seed_bin_at(last)?;
        Ok(warm_oracle(self.indexer(), seed_bin, height, Some(cap))?)
    }

    /// The oracle now, from the live oracle the server keeps warm (no replay): with the mempool's
    /// outputs blended in as the next block, its reading of it from the tip's answer; without a
    /// mempool publication at this tip, the tip block's own. One snapshot. After
    /// [`START_HEIGHT_FAST`], as [`Self::oracle_block`].
    pub fn live_block(&self) -> Result<OracleBlock> {
        let live = self.live_oracle()?;
        let (oracle, height, prev) = match live.blended_from {
            Some(prev) => (live.oracle, live.next, prev),
            None => {
                let last = live.next - 1;
                // (Under the same pin as the oracle: a reorganization can't put another fork's answer here.)
                let tip_prev = self.seed_bin_at(last.saturating_sub(1))?;
                (live.oracle, last, tip_prev)
            }
        };
        // (The mempool's outputs, from the same publication as its histogram; without it, the tip's.)
        let tally = match live.mempool {
            Some(tally) => tally,
            None => block_tally(self.indexer(), height, Some(&live.pin.lengths()))?,
        };
        if height <= START_HEIGHT_FAST {
            return Err(Error::OutOfRange(
                format!("the oracle's blocks: after height {START_HEIGHT_FAST}").into(),
            ));
        }
        let hash = live.pin.tip();
        reading(
            height,
            hash,
            prev,
            oracle.ref_bin(),
            &oracle,
            tally,
            live.mempool.is_some(),
        )
    }

    /// The price now and when it came to be: the mempool publication blended into it, or
    /// without one the tip block. A function of the two publications, never of the clock.
    pub fn live_price(&self) -> Result<PricePoint> {
        if bitview_vecs::first_price_height().is_none() {
            let tip = self.pin_tip()?;
            return Ok(PricePoint {
                time: self
                    .indexer()
                    .vecs()
                    .blocks
                    .timestamp
                    .collect_one(tip.height)
                    .data()?,
                usd: None,
            });
        }
        let live = self.live_oracle()?;
        Ok(PricePoint {
            time: live.time,
            usd: Some(live.oracle.price_dollars()),
        })
    }

    /// The live tip oracle: the committed base, with the published pool's mempool outputs
    /// blended in as a final slot when a mempool is configured.
    fn live_oracle(&self) -> Result<LiveOracle> {
        let (mempool, pin) = self.mempool_then_pin()?;
        let tip = pin.tip();
        // Capture the completed mempool publication while the confirmed anchor
        // is held stable, before doing potentially expensive window work. A pool
        // not yet at this tip has nothing to blend.
        let live = match mempool.map(|mempool| mempool.live_payments(&tip)) {
            Some(Ok(payments)) => Some(payments),
            None | Some(Err(brk_error::Error::StateUpdating(_))) => None,
            Some(Err(error)) => return Err(error.into()),
        };
        let (height, mut oracle) = self.tip_oracle(&pin)?;
        let last = height - 1;
        let time = match &live {
            Some((_, _, published)) => *published,
            None => self
                .indexer()
                .vecs()
                .blocks
                .timestamp
                .collect_one_at(last)
                .data()?,
        };
        let (blended_from, mempool) = live
            .map(|(histogram, tally, _)| {
                let from = oracle.ref_bin();
                oracle.process_histogram(&histogram);
                (from, tally)
            })
            .unzip();
        Ok(LiveOracle {
            oracle,
            blended_from,
            mempool,
            time,
            next: height,
            pin,
        })
    }

    /// Seed bin for an oracle warm-up: the oracle's exact reference bin at `height`; `NotFound`
    /// before the oracle reaches it.
    fn seed_bin_at(&self, height: usize) -> Result<f64> {
        self.plugins()
            .price
            .oracle_bin
            .collect_one_at(height)
            .map(f64::from)
            .ok_or_else(no_oracle_prices)
    }

    /// The hash of confirmed block `height`.
    fn block_hash_at(&self, height: usize) -> Result<BlockHash> {
        self.indexer()
            .vecs()
            .blocks
            .blockhash
            .collect_one(Height::from(height))
            .data()
    }

    fn histogram_bound(&self, safe: &Lengths) -> usize {
        self.plugins()
            .price
            .oracle_bin
            .len()
            .min(safe.height.to_usize())
    }

    /// The height must have a published oracle reading.
    fn check_histogram_height(&self, height: usize, safe: Lengths) -> Result<()> {
        if height >= self.histogram_bound(&safe) {
            return Err(Error::NotFound(format!(
                "no oracle reading at height {height} yet"
            )));
        }
        Ok(())
    }
}

/// A stored answer the oracle hasn't published yet.
fn no_oracle_prices() -> Error {
    Error::NotFound("oracle prices not yet computed".to_string())
}

/// How far the fit reaches from the answer, in bins: a factor of about 4 (10^(120/200)) either way.
const FIT_REACH: usize = 120;

/// A block's reading, for the wire: its search from `prev` (the block before's answer), the
/// histogram `oracle` scored, how well the stencil fits around `bin` (the answer) and the block's
/// outputs as the filter judged them.
fn reading(
    height: usize,
    hash: BlockHash,
    prev: f64,
    bin: f64,
    oracle: &Oracle,
    tally: Tally,
    mempool: bool,
) -> Result<OracleBlock> {
    let missing = || Error::NotFound(format!("no oracle reading at height {height}"));
    let search = oracle.search(prev).ok_or_else(missing)?;
    let fit = oracle.fit(bin, FIT_REACH).ok_or_else(missing)?;
    Ok(OracleBlock {
        height: Height::from(height),
        hash,
        mempool,
        price: bin_to_cents(bin).into(),
        bin,
        first_bin: search.first_bin as u16,
        scores: search.scores,
        histogram: oracle.ema().clone(),
        outputs: tally.into(),
        fit: OracleFit {
            first_bin: fit.first_bin as u16,
            scores: fit.scores,
        },
        stencil: OracleAmount::stencil(),
    })
}

/// The live oracle and what its searches start from.
struct LiveOracle {
    oracle: Oracle,
    /// With the mempool blended in, the reference its search started from: the tip's answer.
    blended_from: Option<f64>,
    /// With the mempool blended in, its outputs as the filter judged them.
    mempool: Option<Tally>,
    /// When the reading came to be: the blended mempool's publication, else the tip block.
    time: Timestamp,
    /// The next block's height.
    next: usize,
    /// The pin it was read under, held while it's used: no reorganization between its parts.
    pin: ReadPin,
}

/// Payment chunks already computed: keyed by chunk start height with its exclusive end height
/// and LRU counter; past [`Self::MAX`], the least recently used go first.
pub struct OracleChunks<T> {
    /// Each chunk by its start: its exclusive end height, when it was last used, and the chunk.
    chunks: HashMap<usize, (usize, u64, Arc<T>)>,
    uses: u64,
}

impl<T> Default for OracleChunks<T> {
    fn default() -> Self {
        Self {
            chunks: HashMap::new(),
            uses: 0,
        }
    }
}

impl<T> OracleChunks<T> {
    const MAX: usize = 64;

    fn get(&mut self, start: usize) -> Option<(usize, Arc<T>)> {
        self.uses += 1;
        let (end, used, chunk) = self.chunks.get_mut(&start)?;
        *used = self.uses;
        Some((*end, Arc::clone(chunk)))
    }

    fn put(&mut self, start: usize, end: usize, chunk: Arc<T>) {
        self.uses += 1;
        if self.chunks.len() >= Self::MAX
            && !self.chunks.contains_key(&start)
            && let Some(&unused) = self
                .chunks
                .iter()
                .min_by_key(|(_, (_, used, _))| *used)
                .map(|(start, _)| start)
        {
            self.chunks.remove(&unused);
        }
        self.chunks.insert(start, (end, self.uses, chunk));
    }
}
