use bitview_compute::{Inputs, write_chunks, write_locked};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::HeightOfVec;
use bitview_primitives::{TxInIndex, TxOutIndex};
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_types::{Sats, Version};
use vecdb::{AnyVec, ReadableVec, VecIndex};

use crate::{Dependencies, Vecs, blocks};

/// Sats entering or leaving the listed outputs, by the block they do it in, ascending.
type Events = Vec<(usize, Sats)>;

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    /// Each block's unspent total and outflow, from the listed coinbase outputs and the blocks
    /// that spend them. Every update rereads those outputs and their spends (a few range reads), so
    /// it keeps no state beyond its rows: a resume, a reorg or a dependency that lags (it stops
    /// at the shortest of the chain and the price) recomputes from the rows kept.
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

        // Read by output or input, not by height: their versions only.
        let by_row = [
            spend_heights.version(),
            vecs.outputs.value.version(),
            vecs.transactions.first_txout_index.version(),
            vecs.inputs.first_txin_index.version(),
        ];
        let range = Inputs::new(
            by_row.into_iter().sum::<Version>(),
            [&vecs.transactions.first_tx_index as &dyn AnyVec, prices],
        )
        .prepare(
            self.iter_any_stored_mut().collect::<Vec<_>>(),
            indexer.compute_start().height.to_usize(),
            exit,
        )?;
        if range.is_empty() {
            return Ok(());
        }

        let (mined, moved) = events(indexer, spend_heights, range.end);
        // The total through the block before `range`, then each block's events in turn.
        let before = |events: &Events| events.partition_point(|&(height, _)| height < range.start);
        let (mut next_mined, mut next_moved) = (before(&mined), before(&moved));
        let sum = |events: &[(usize, Sats)]| events.iter().map(|&(_, sats)| sats).sum::<Sats>();
        let mut supply = sum(&mined[..next_mined]);
        supply -= sum(&moved[..next_moved]);
        let take = |events: &Events, next: &mut usize, height: usize| {
            let start = *next;
            *next += events[start..].partition_point(|&(at, _)| at == height);
            sum(&events[start..*next])
        };

        for chunk in write_chunks(range) {
            let chunk_prices = prices.collect_range_at(chunk.start, chunk.end);
            for (height, price) in chunk.zip(chunk_prices) {
                supply += take(&mined, &mut next_mined, height);
                let out = take(&moved, &mut next_moved, height);
                supply -= out;
                self.supply.push(supply);
                self.outflow.push_block(out, out.value_at(price));
            }
            write_locked(self.iter_any_stored_mut(), exit)?;
        }
        Ok(())
    }
}

/// The coinbase outputs of the listed blocks below `end`, as they're mined and as they're spent,
/// each spend at the block Outputs' `spending_txin_height` gives. Spends past `end` are kept: the
/// caller reads events only up to `end`.
///
/// At the tip, the spends of the block being computed are read in the update that indexes them:
/// Mappings, which Outputs depends on, has already extended its input heights to every indexed
/// input; Outputs, which runs before this plugin in its branch, has written their spends; and a
/// compute reads outside any request's read scope, so `spending_txin_height` serves every spend
/// written (its published-spend rule bounds only requests). This plugin's rows publish with the
/// rest of the update, so no request sees them ahead of those spends.
fn events(
    indexer: &Indexer,
    spend_heights: &HeightOfVec<TxOutIndex, TxInIndex>,
    end: usize,
) -> (Events, Events) {
    let vecs = indexer.vecs();
    let heights = blocks::listed_below(end).collect::<Vec<_>>();
    let Some(&last) = heights.last() else {
        return (Vec::new(), Vec::new());
    };
    let coinbases = vecs.transactions.first_tx_index.collect_range_at(0, last + 1);
    let first_txout = &vecs.transactions.first_txout_index;
    let first_outputs =
        first_txout.collect_range_at(0, (coinbases[last].to_usize() + 2).min(first_txout.len()));
    // A coinbase's outputs end where the next transaction's start, or at the last output.
    let outputs = |height: usize| {
        let coinbase = coinbases[height].to_usize();
        let next = first_outputs.get(coinbase + 1);
        first_outputs[coinbase].get().to_usize()
            ..next.map_or_else(|| vecs.outputs.value.len(), |output| output.get().to_usize())
    };
    let listed = heights
        .iter()
        .flat_map(|&height| outputs(height).map(move |output| (height, output)))
        .collect::<Vec<_>>();
    let indices = listed.iter().map(|&(_, output)| output).collect::<Vec<_>>();
    let values = vecs.outputs.value.read_sorted_at(&indices);
    // Only the listed outputs: their range holds every early output, mostly spent, each a lookup.
    let spent_at = spend_heights.read_sorted_at(&indices);
    if let Some(output) = indices.get(spent_at.len()) {
        panic!("no spends row for output {output}: Outputs computes first");
    }

    let (mut mined, mut moved) = (Vec::new(), Vec::new());
    for ((&(height, _), value), spent_at) in listed.iter().zip(values).zip(spent_at) {
        mined.push((height, value));
        if let Some(spent_at) = spent_at {
            moved.push((spent_at.to_usize(), value));
        }
    }
    moved.sort_unstable_by_key(|&(height, _)| height);
    (mined, moved)
}
