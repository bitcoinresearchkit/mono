use std::{io::Read, sync::Arc};

use crate::{ReadPin, check_bound};
use bitcoin::{
    consensus::{Decodable, encode::VarInt},
    hex::DisplayHex,
    io::FromStd,
};
use bitview_plugin_pools::pools;
use bitview_primitives::{Bytes32, Difficulty, Lengths, PoolSlug};
use bitview_types::{BlockExtras, BlockHeader, BlockInfo, BlockInfoV1, BlockPool};
use brk_types::{
    BlkPosition, BlockHash, CheckedSub, Dollars, FeeRate, Height, Hex, Sats, Timestamp, TxIndex,
    Weight32,
};
use vecdb::{ReadableVec, VecIndex, VecValue};

use super::{AdjacentRows, StaleBlocks, coinbase::Coinbase, header::HEADER_SIZE};
use crate::{Error, OptionData, Query, Result, api::mempool_fee_rate};

/// Reads strictly ascending `rows`: uses the contiguous range path when every row is consecutive
/// (`v1_blocks_height`), falling back to `read_sorted_at` for sparse sets (`pool_blocks`).
#[inline]
fn read_heights<I: VecIndex, T: VecValue>(
    vec: &impl ReadableVec<I, T>,
    rows: &[usize],
    contiguous: bool,
) -> Vec<T> {
    if rows.is_empty() {
        Vec::new()
    } else if contiguous {
        vec.collect_range_at(rows[0], rows[rows.len() - 1] + 1)
    } else {
        vec.read_sorted_at(rows)
    }
}

#[inline]
fn is_contiguous(rows: &[usize]) -> bool {
    rows.len() <= 1 || rows[rows.len() - 1] - rows[0] + 1 == rows.len()
}

/// Covers the 80-byte block header, transaction-count varint, and coinbase transaction start.
const HEADER_AND_COINBASE_BYTES: usize = 4096;

/// Applies per-request mutable overlays (stale-block orphans and block audit summary) onto a
/// built V1 block row. Used by both the cached recent-rows path and the uncached builder.
pub(super) fn overlay_block_v1(
    row: &mut BlockInfoV1,
    stale: &StaleBlocks,
    audit: Option<brk_mempool::audit::Summary>,
) {
    let id = row.info.id;
    // Until the list's next read, a reorg can leave a row's own block on it.
    row.extras.orphans = stale
        .at(row.info.height)
        .iter()
        .filter(|orphan| orphan.hash != id)
        .cloned()
        .collect();
    row.extras.match_rate = audit.map(|s| s.match_percent());
    row.extras.expected_fees = audit.map(|s| s.expected_fees);
    row.extras.expected_weight = audit.map(|s| s.expected_weight);
    row.extras.similarity = audit.map(|s| s.similarity);
}

impl Query {
    /// The canonical hash at `height` in one published chain view, and whether it lies below
    /// the reorg window.
    pub fn resolve_block_hash(&self, height: Height) -> Result<(BlockHash, bool)> {
        let guard = self.pin_safe_lengths()?;
        let hash = self.block_hash_by_height(height, &guard)?;
        Ok((hash, guard.lengths().is_settled(height)))
    }

    /// Block hash by height within the retained published prefix.
    /// Bounded typed-index read with a semantic
    /// bounds gate (`OutOfRange` for past-tip, `Internal` if the data
    /// is unexpectedly missing inside the gate).
    pub(crate) fn block_hash_by_height(
        &self,
        height: Height,
        guard: &ReadPin,
    ) -> Result<BlockHash> {
        check_bound(guard, height, guard.lengths().height)?;
        if height >= guard.lengths().height {
            return Err(Error::OutOfRange("Block height out of range".into()));
        }
        self.indexer()
            .vecs()
            .blocks
            .blockhash
            .collect_one(height)
            .data()
    }

    /// Build descending-height rows within the caller's protected safe bounds.
    pub(super) fn blocks_range_at(
        &self,
        begin: usize,
        end: usize,
        guard: &ReadPin,
    ) -> Result<Vec<BlockInfo>> {
        let heights: Vec<usize> = (begin..end).collect();
        let tx_rows = AdjacentRows::new(&heights, guard.lengths().height.to_usize());
        BlockColumns::prefetch(self, &heights, &tx_rows);
        self.indexer().vecs().blocks.blockhash.prefetch_all_at(&heights);
        let columns = BlockColumns::capture_heights(self, heights, &tx_rows, guard.lengths())?;
        let blockhashes = self.indexer().vecs().blocks.blockhash.collect_range_at(begin, end);
        if blockhashes.len() != columns.len() {
            return Err(Error::Internal("Incomplete block data"));
        }
        let places: Vec<_> = columns
            .positions
            .iter()
            .map(|&position| (position, HEADER_SIZE))
            .collect();
        let raw_headers = self.reader().read_raw_batch(&places)?;
        let mut blocks = Vec::with_capacity(columns.len());
        for i in (0..columns.len()).rev() {
            let id = blockhashes[i];
            let header = Self::decode_header(&raw_headers[i], &id)?;
            blocks.push(columns.info(i, id, header, columns.tx_counts[i]));
        }
        Ok(blocks)
    }
    /// Capture every column for strictly ascending `heights` under one pin. All columns are
    /// advised together before any is read so the device serves them as one batch; the returned
    /// builder uses only owned values and immutable block files.
    pub(super) fn capture_blocks_v1_heights(
        &self,
        heights: Vec<usize>,
        pin: &ReadPin,
        overlay: Option<(Arc<StaleBlocks>, Vec<Option<brk_mempool::audit::Summary>>)>,
    ) -> Result<impl FnOnce() -> Result<Vec<BlockInfoV1>> + '_> {
        let count = heights.len();
        let indexer = self.indexer();
        let plugins = self.plugins();
        let reader = self.reader();
        let all_pools = pools();

        let tx_rows = AdjacentRows::new(&heights, pin.lengths().height.to_usize());
        if count > 0 {
            let blocks_vecs = &indexer.vecs().blocks;
            BlockColumns::prefetch(self, &heights, &tx_rows);
            blocks_vecs.blockhash.prefetch_all_at(&heights);
            if bitview_plugin_pools::STORAGE.available() {
                plugins.pools.block_pool.prefetch_all_at(&heights);
            }
            blocks_vecs.segwit_tx_count.prefetch_all_at(&heights);
            blocks_vecs.segwit_tx_size.prefetch_all_at(&heights);
            blocks_vecs.segwit_tx_weight.prefetch_all_at(&heights);
            plugins.mining.rewards.fees.block.sats.prefetch_all_at(&heights);
            plugins.mining.rewards.coinbase.block.sats.prefetch_all_at(&heights);
            plugins.inputs.count.block.prefetch_all_at(&heights);
            plugins.outputs.count.block.prefetch_all_at(&heights);
            plugins.utxo_set.count.height.prefetch_all_at(&heights);
            plugins.price.spot.cents.height.prefetch_all_at(&heights);
            plugins.transactions.transfer_volume.block.sats.prefetch_all_at(&heights);
            plugins
                .transactions
                .fees
                .effective_fee_rate
                .distribution
                .map_with_suffix(|_, v| v.height.prefetch_all_at(&heights));
            plugins
                .transactions
                .fees
                .fee
                .distribution
                .map_with_suffix(|_, v| v.height.prefetch_all_at(&heights));
        }

        let columns = BlockColumns::capture_heights(self, heights, &tx_rows, pin.lengths())?;
        let heights = &columns.heights;
        let contiguous = is_contiguous(heights);
        let blockhashes = read_heights(&indexer.vecs().blocks.blockhash, heights, contiguous);
        let pool_slugs = if bitview_plugin_pools::STORAGE.available() {
            let slugs = read_heights(&plugins.pools.block_pool, heights, contiguous);
            if slugs.len() != count {
                return Err(Error::Internal("Incomplete block pool data"));
            }
            slugs
        } else {
            Vec::new()
        };
        let pool_block_numbers = plugins.pools.heights.block_numbers_at(&pool_slugs, heights);

        let segwit_txs = read_heights(&*indexer.vecs().blocks.segwit_tx_count, heights, contiguous);
        let segwit_sizes = read_heights(&*indexer.vecs().blocks.segwit_tx_size, heights, contiguous);
        let segwit_weights =
            read_heights(&*indexer.vecs().blocks.segwit_tx_weight, heights, contiguous);

        let fee_sats =
            read_heights(&plugins.mining.rewards.fees.block.sats.height, heights, contiguous);
        let coinbase_sats =
            read_heights(&plugins.mining.rewards.coinbase.block.sats.height, heights, contiguous);
        let input_counts = read_heights(&plugins.inputs.count.block.height, heights, contiguous);
        let output_counts = read_heights(&plugins.outputs.count.block.height, heights, contiguous);
        let utxo_set_sizes = read_heights(&plugins.utxo_set.count.height, heights, contiguous);
        let prices = read_heights(&plugins.price.spot.cents.height, heights, contiguous);
        let input_volumes = read_heights(
            &plugins.transactions.transfer_volume.block.sats.height,
            heights,
            contiguous,
        );

        // Effective fee rates: CPFP-adjusted.
        let mut fr = plugins
            .transactions
            .fees
            .effective_fee_rate
            .distribution
            .map_with_suffix(|_, v| read_heights(&v.height, heights, contiguous));
        // Fee amounts, in sats.
        let mut fa = plugins
            .transactions
            .fees
            .fee
            .distribution
            .map_with_suffix(|_, v| read_heights(&v.height, heights, contiguous));

        if [
            blockhashes.len(),
            segwit_txs.len(),
            segwit_sizes.len(),
            segwit_weights.len(),
            fee_sats.len(),
            coinbase_sats.len(),
            input_counts.len(),
            output_counts.len(),
            utxo_set_sizes.len(),
            input_volumes.len(),
            prices.len(),
        ]
        .into_iter()
        .chain(fr.as_mut_array().map(|column| column.len()))
        .chain(fa.as_mut_array().map(|column| column.len()))
        .any(|len| len != count)
        {
            return Err(Error::Internal("Incomplete extended block data"));
        }

        Ok(move || {
            // Always advise `.blk` header + coinbase spans on the uncached path: small per-height
            // columns are usually resident in production while the ~700 GB `.blk` files are cold.
            reader.advise_positions(&columns.positions, HEADER_AND_COINBASE_BYTES);
            let mut blocks = Vec::with_capacity(count);

            for i in (0..count).rev() {
                let tx_count = columns.tx_counts[i];

                // Single reader for header + coinbase (adjacent in blk file).
                // Read failures must not produce partial block data.
                let mut blk = reader
                    .reader_at(columns.positions[i])
                    .map_err(|_| Error::Internal("Failed to open block reader"))?;
                let mut raw_header = [0u8; HEADER_SIZE];
                blk.read_exact(&mut raw_header)
                    .map_err(|_| Error::Internal("Failed to read block header"))?;
                let id = blockhashes[i];
                let header = Self::decode_header(&raw_header, &id)?;
                let varint_len = Self::read_block_tx_count(&mut blk, tx_count)?;
                let Coinbase {
                    raw_hex: coinbase_raw,
                    primary_address: coinbase_address,
                    addresses: coinbase_addresses,
                    payout_asm: coinbase_signature,
                    scriptsig_ascii: coinbase_signature_ascii,
                    scriptsig_bytes,
                    total_size: coinbase_total_size,
                    weight: coinbase_weight,
                    lock_time: coinbase_lock_time,
                    sequence: coinbase_sequence,
                } = Coinbase::parse(blk)?;

                let info = columns.info(i, id, header, tx_count);
                let (weight, size) = (info.weight, info.size);
                let total_fees = fee_sats[i];
                let reward = coinbase_sats[i];
                let total_inputs = *input_counts[i];
                let total_outputs = *output_counts[i];
                let total_fees_u64 = u64::from(total_fees);
                // Bitcoin Core's average fee rate (`getblockstats`): fees over the fee-paying
                // transactions' weight, without the header, the transaction count and the coinbase.
                let fee_paying_weight = u64::from(weight)
                    .saturating_sub(4 * (HEADER_SIZE + varint_len) as u64)
                    .saturating_sub(u64::from(coinbase_weight));
                let non_coinbase = u64::from(tx_count - 1);

                let non_coinbase_size =
                    (size as usize).saturating_sub(HEADER_SIZE + varint_len + coinbase_total_size);

                let pool = pool_slugs.get(i).map(|&slug| {
                    let pool = all_pools.get(slug);
                    BlockPool {
                        id: pool.mempool_unique_id(),
                        name: pool.name.to_string(),
                        slug,
                        block_number: pool_block_numbers[i],
                        miner_names: if slug == PoolSlug::Ocean {
                            Coinbase::datum_miner_names(&scriptsig_bytes)
                        } else {
                            None
                        },
                    }
                });

                let total_input_amt = input_volumes[i];
                // Non-coinbase output value: input value minus fees.
                let total_output_amt = total_input_amt
                    .checked_sub(total_fees)
                    .ok_or(Error::Internal("Block fees exceed input volume"))?;

                let extras = BlockExtras {
                    total_fees,
                    median_fee: mempool_fee_rate(fr.median[i]),
                    fee_range: [
                        fr.min[i],
                        fr.p10[i],
                        fr.p25[i],
                        fr.median[i],
                        fr.p75[i],
                        fr.p90[i],
                        fr.max[i],
                    ]
                    .map(mempool_fee_rate),
                    reward,
                    pool,
                    avg_fee: Sats::from(total_fees_u64.checked_div(non_coinbase).unwrap_or(0)),
                    avg_fee_rate: mempool_fee_rate(FeeRate::from(
                        total_fees_u64 as f64 * 4.0 / fee_paying_weight as f64,
                    )),
                    coinbase_raw,
                    coinbase_address,
                    coinbase_addresses,
                    coinbase_signature,
                    coinbase_signature_ascii,
                    avg_tx_size: (non_coinbase_size as f64 / tx_count as f64 * 100.0).round()
                        / 100.0,
                    total_inputs,
                    total_outputs,
                    total_output_amt,
                    median_fee_amt: fa.median[i],
                    fee_percentiles: [
                        fa.min[i],
                        fa.p10[i],
                        fa.p25[i],
                        fa.median[i],
                        fa.p75[i],
                        fa.p90[i],
                        fa.max[i],
                    ],
                    segwit_total_txs: u32::from(*segwit_txs[i]),
                    segwit_total_size: u64::from(*segwit_sizes[i]),
                    segwit_total_weight: segwit_weights[i].into(),
                    header: Hex::from(raw_header.to_lower_hex_string()),
                    utxo_set_change: total_outputs as i64 - total_inputs as i64,
                    utxo_set_size: *utxo_set_sizes[i],
                    total_input_amt,
                    // Unrounded, as mempool.space reports it.
                    virtual_size: u64::from(weight) as f64 / 4.0,
                    coinbase_bip54: Coinbase::bip54(
                        info.height,
                        info.timestamp,
                        coinbase_lock_time,
                        coinbase_sequence,
                    ),
                    first_seen: None,
                    orphans: Vec::new(),
                    match_rate: None,
                    expected_fees: None,
                    expected_weight: None,
                    similarity: None,
                    price: (!prices[i].is_nan()).then(|| Dollars::from(prices[i])),
                };

                let mut row = BlockInfoV1 {
                    info,
                    stale: false,
                    extras,
                };
                if let Some((stale, audits)) = &overlay {
                    overlay_block_v1(&mut row, stale, audits[i]);
                }
                blocks.push(row);
            }

            Ok(blocks)
        })
    }
    /// The half-open window of `count` heights ending at the requested height (default the
    /// safe tip), clamped to the published `height_len` (zero for no blocks): a window past the
    /// tip keeps only its published part.
    pub(crate) fn resolve_block_range(
        start_height: Option<Height>,
        count: u32,
        height_len: Height,
    ) -> (usize, usize) {
        let height_len = height_len.to_usize();
        let end = start_height.map_or(height_len, |height| height.to_usize().saturating_add(1));
        let begin = end.saturating_sub(count as usize).min(height_len);
        (begin, end.min(height_len))
    }
    pub(crate) fn block_tx_count(first: TxIndex, next: TxIndex, limit: TxIndex) -> Result<u32> {
        (*next)
            .checked_sub(*first)
            .filter(|&count| count != 0 && next <= limit)
            .ok_or(Error::Internal("Invalid block transaction range"))
    }
    /// Validate the on-disk count before interpreting the following coinbase.
    pub(crate) fn read_block_tx_count(reader: impl Read, expected: u32) -> Result<usize> {
        let count = VarInt::consensus_decode(&mut FromStd::new(reader))
            .map_err(|_| Error::Internal("Failed to decode block transaction count"))?;
        if count.0 != u64::from(expected) {
            return Err(Error::Internal(
                "Block transaction count differs from index",
            ));
        }
        Ok(count.size())
    }
}

/// The columns of blocks at strictly ascending `heights`, captured complete under one pin.
struct BlockColumns {
    heights: Vec<usize>,
    difficulties: Vec<Difficulty>,
    sizes: Vec<Bytes32>,
    weights: Vec<Weight32>,
    positions: Vec<BlkPosition>,
    tx_counts: Vec<u32>,
    timestamps: Vec<Timestamp>,
    median_times: Vec<Timestamp>,
}

impl BlockColumns {
    fn prefetch(query: &Query, heights: &[usize], tx_rows: &AdjacentRows) {
        if heights.is_empty() {
            return;
        }
        let vecs = query.indexer().vecs();
        let blocks = &vecs.blocks;
        blocks.difficulty.prefetch_all_at(heights);
        blocks.size.prefetch_all_at(heights);
        blocks.weight.prefetch_all_at(heights);
        blocks.position.prefetch_all_at(heights);
        vecs.transactions
            .first_tx_index
            .prefetch_all_at(tx_rows.as_slice());
        blocks.timestamp.prefetch_all_at(heights);
        blocks.median_time.prefetch_all_at(heights);
    }

    /// Blocks at strictly ascending `heights` within the published heights of `safe`. Callers
    /// issue [`Self::prefetch`] alongside any other columns they read.
    fn capture_heights(
        query: &Query,
        heights: Vec<usize>,
        tx_rows: &AdjacentRows,
        safe: Lengths,
    ) -> Result<Self> {
        let height_len = safe.height.to_usize();
        debug_assert!(heights.windows(2).all(|w| w[0] < w[1]));
        debug_assert!(heights.last().is_none_or(|&h| h < height_len));
        let count = heights.len();
        let contiguous = is_contiguous(&heights);
        let tx_slice = tx_rows.as_slice();
        let tx_contiguous = is_contiguous(tx_slice);
        let vecs = query.indexer().vecs();
        let blocks = &vecs.blocks;
        let difficulties = read_heights(&blocks.difficulty, &heights, contiguous);
        let sizes = read_heights(&*blocks.size, &heights, contiguous);
        let weights = read_heights(&*blocks.weight, &heights, contiguous);
        let positions = read_heights(&blocks.position, &heights, contiguous);
        let first_tx_indexes = read_heights(&vecs.transactions.first_tx_index, tx_slice, tx_contiguous);
        let timestamps = read_heights(&blocks.timestamp, &heights, contiguous);
        let median_times = read_heights(&blocks.median_time, &heights, contiguous);

        // The published bounds cover these columns; validate returned lengths
        // before indexing so incomplete local data cannot produce partial rows.
        if [
            difficulties.len(),
            sizes.len(),
            weights.len(),
            positions.len(),
            timestamps.len(),
            median_times.len(),
        ]
        .into_iter()
        .any(|len| len != count)
            || first_tx_indexes.len() != tx_rows.as_slice().len()
        {
            return Err(Error::Internal("Incomplete block data"));
        }

        let tx_counts = tx_rows
            .spans(&heights, &first_tx_indexes, safe.tx_index)
            .map(|(first, next)| Query::block_tx_count(first, next, safe.tx_index))
            .collect::<Result<Vec<_>>>()?;

        Ok(Self {
            heights,
            difficulties,
            sizes,
            weights,
            positions,
            tx_counts,
            timestamps,
            median_times,
        })
    }

    fn len(&self) -> usize {
        self.heights.len()
    }

    /// Row `i` with its verified header.
    fn info(&self, i: usize, id: BlockHash, header: BlockHeader, tx_count: u32) -> BlockInfo {
        let height = Height::from(self.heights[i]);
        BlockInfo {
            id,
            height,
            version: header.version,
            timestamp: self.timestamps[i],
            bits: header.bits,
            nonce: header.nonce,
            difficulty: *self.difficulties[i],
            merkle_root: header.merkle_root,
            tx_count,
            size: u64::from(*self.sizes[i]),
            weight: self.weights[i].into(),
            previous_block_hash: (height != Height::ZERO).then_some(header.previous_block_hash),
            median_time: self.median_times[i],
        }
    }
}
