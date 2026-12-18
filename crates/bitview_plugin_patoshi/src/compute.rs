use std::ops::Range;

use bitview_compute::{Inputs, write_chunks, write_locked};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::HeightOfVec;
use bitview_primitives::{TxInIndex, TxOutIndex};
use bitview_traversable::Traversable;
use brk_error::Result;
use bitview_primitives::Boolean;
use brk_types::{Height, OutputType, Sats, Version};
use vecdb::{AnyVec, ReadableVec, VecIndex, WritableVec};

use crate::{Dependencies, Vecs, detect};

/// Sats entering or leaving the Patoshi blocks' coinbase outputs, by the block they do it in, ascending.
type Events = Vec<(usize, Sats)>;

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    /// Each block's classification, and the unspent total and outflow of the Patoshi blocks'
    /// coinbase outputs. No row is written until the chain holds every block below `detect::END`:
    /// the classification reads them all at once. The blocks and their outputs are then read once
    /// and kept, as mined blocks don't change; every update rereads the outputs' spends (one
    /// sorted read) and carries the supply on from the row before `range`, so a resume, a reorg
    /// or a dependency that lags (it stops at the shortest of the chain and the price) recomputes
    /// from the rows kept.
    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let Dependencies {
            indexer,
            spend_heights,
            prices,
        } = dependencies;
        let exit = context.exit();
        let vecs = indexer.vecs();

        // Read by output or transaction, not by height: their versions only.
        let by_row = [
            spend_heights.version(),
            vecs.outputs.value.version(),
            vecs.transactions.first_txout_index.version(),
        ];
        let blocks = &vecs.blocks;
        let range = Inputs::new(
            by_row.into_iter().sum::<Version>(),
            [
                &vecs.transactions.first_tx_index as &dyn AnyVec,
                &blocks.coinbase_tag,
                &blocks.difficulty,
                &blocks.position,
                &blocks.blockhash,
                prices,
            ],
        )
        .prepare(
            self.iter_any_stored_mut().collect::<Vec<_>>(),
            indexer.compute_start().height.to_usize(),
            exit,
        )?;
        if range.is_empty() || range.end < detect::END {
            return Ok(());
        }

        let coinbases = match self.coinbases.take() {
            Some(coinbases) => coinbases,
            None => Coinbases::new(indexer, &detect::patoshi_heights(indexer)?),
        };
        let (mined, moved) = coinbases.events(spend_heights, &range);
        self.coinbases = Some(coinbases);

        let before = range.start.checked_sub(1);
        let mut supply = before.map_or(Sats::ZERO, |before| {
            self.supply.stored.collect_one_at(before).expect("prepare keeps the rows before range")
        });
        let mut last_outflow = before.map_or(Height::ZERO, |before| {
            self.last_outflow_height_or_zero.collect_one_at(before).expect("prepare keeps the rows before range")
        });
        let (mut next_mined, mut next_moved) = (0, 0);
        let take = |events: &Events, next: &mut usize, height: usize| {
            let start = *next;
            *next += events[start..].partition_point(|&(at, _)| at == height);
            events[start..*next].iter().map(|&(_, sats)| sats).sum::<Sats>()
        };

        for chunk in write_chunks(range) {
            let chunk_prices = prices.collect_range_at(chunk.start, chunk.end);
            for (height, price) in chunk.zip(chunk_prices) {
                let first_mined = next_mined;
                supply += take(&mined, &mut next_mined, height);
                // A Patoshi block's coinbase has an output (every transaction does), so an event.
                self.is_patoshi.push(Boolean::from(next_mined > first_mined));
                let out = take(&moved, &mut next_moved, height);
                supply -= out;
                if out > Sats::ZERO {
                    last_outflow = Height::from(height);
                }
                self.supply.push(supply);
                self.outflow.push_block(out, out.value_at(price));
                self.last_outflow_height_or_zero.push(last_outflow);
            }
            write_locked(self.iter_any_stored_mut(), exit)?;
        }
        Ok(())
    }
}

/// The coinbase outputs of the Patoshi blocks, ascending: each output's index, and the block
/// that mined it with its value. Kept: they're far below any reorg.
pub(crate) struct Coinbases {
    outputs: Vec<usize>,
    mined: Events,
}

impl Coinbases {
    fn new(indexer: &Indexer, heights: &[usize]) -> Self {
        let vecs = indexer.vecs();
        let Some(&last) = heights.last() else {
            return Self { outputs: Vec::new(), mined: Vec::new() };
        };
        let coinbases = vecs.transactions.first_tx_index.collect_range_at(0, last + 1);
        let first_txout = &vecs.transactions.first_txout_index;
        let first_outputs = first_txout
            .collect_range_at(0, (coinbases[last].to_usize() + 2).min(first_txout.len()));
        // A coinbase's outputs end where the next transaction's start, or at the last output.
        let outputs = |height: usize| {
            let coinbase = coinbases[height].to_usize();
            let next = first_outputs.get(coinbase + 1);
            first_outputs[coinbase].get().to_usize()
                ..next.map_or_else(|| vecs.outputs.value.len(), |output| output.get().to_usize())
        };
        let (heights, outputs): (Vec<_>, Vec<_>) = heights
            .iter()
            .flat_map(|&height| outputs(height).map(move |output| (height, output)))
            .unzip();
        // `patoshi_supply` counts all of it as exposed, which holds only while every one of these
        // outputs pays to a key: fixed history, proved by the debug build's run from genesis.
        if cfg!(debug_assertions) {
            let types = vecs.outputs.output_type.read_sorted_at(&outputs);
            let other = outputs
                .iter()
                .zip(types)
                .find(|(_, kind)| !matches!(kind, OutputType::P2PK65 | OutputType::P2PK33));
            debug_assert!(
                other.is_none(),
                "Patoshi coinbase output, not pay to public key: {other:?}"
            );
        }
        let values = vecs.outputs.value.read_sorted_at(&outputs);
        Self { mined: heights.into_iter().zip(values).collect(), outputs }
    }

    /// The outputs mined and spent in `range`, each spend at the block Outputs'
    /// `spending_txin_height` gives.
    ///
    /// At the tip, the spends of the block being computed are read in the update that indexes them:
    /// Mappings, which Outputs depends on, has already extended its input heights to every indexed
    /// input; Outputs, which runs before this plugin in its branch, has staged their spends into
    /// its read-only overlay; and a compute reads outside any request's read scope, so
    /// `spending_txin_height` serves every staged spend (its published-spend rule bounds only
    /// requests). This plugin's rows publish with the rest of the update, so no request sees them
    /// ahead of those spends.
    fn events(
        &self,
        spend_heights: &HeightOfVec<TxOutIndex, TxInIndex>,
        range: &Range<usize>,
    ) -> (Events, Events) {
        // Only the Patoshi outputs: their range holds every early output, mostly spent, each a lookup.
        let spent_at = spend_heights.read_sorted_at(&self.outputs);
        if let Some(output) = self.outputs.get(spent_at.len()) {
            panic!("no spends row for output {output}: Outputs computes first");
        }
        let mut moved = self
            .mined
            .iter()
            .zip(spent_at)
            .filter_map(|(&(_, value), spent_at)| Some((spent_at?.to_usize(), value)))
            .filter(|(height, _)| range.contains(height))
            .collect::<Events>();
        moved.sort_unstable_by_key(|&(height, _)| height);
        let mined_before = |end: usize| self.mined.partition_point(|&(height, _)| height < end);
        (self.mined[mined_before(range.start)..mined_before(range.end)].to_vec(), moved)
    }
}
