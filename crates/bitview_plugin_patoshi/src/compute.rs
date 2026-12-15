use bitview_compute::{Inputs, write_chunks, write_locked};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::HeightLookup;
use bitview_plugin_outputs::Spends;
use bitview_primitives::TxInIndex;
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
            input_heights,
            spends,
            prices,
        } = dependencies;
        let exit = context.exit();
        let vecs = indexer.vecs();

        // Read by output or input, not by height: their versions only.
        let by_row = [
            spends.version(),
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

        let (mined, moved) = events(indexer, input_heights, spends, range.end);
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
/// each spend at the block of the input that spends it. Spends past `end` are kept: the caller
/// reads events only up to `end`.
fn events(
    indexer: &Indexer,
    input_heights: &HeightLookup<TxInIndex>,
    spends: &Spends,
    end: usize,
) -> (Events, Events) {
    let vecs = indexer.vecs();
    let heights = blocks::listed_below(end).collect::<Vec<_>>();
    let Some(&last) = heights.last() else {
        return (Vec::new(), Vec::new());
    };
    let coinbases = vecs.transactions.first_tx_index.collect_range_at(0, last + 1);
    // A coinbase's outputs end where the next transaction's start, or at the last output.
    let first_txout = &vecs.transactions.first_txout_index;
    let tx_end = (coinbases[last].to_usize() + 2).min(first_txout.len());
    let first_outputs = first_txout.collect_range_at(0, tx_end);
    let first_output = |tx: usize| first_outputs.get(tx).map(|output| output.get().to_usize());
    let outputs_end = first_output(coinbases[last].to_usize() + 1)
        .unwrap_or_else(|| vecs.outputs.value.len());
    let outputs_start = first_output(coinbases[heights[0]].to_usize())
        .expect("a listed block's coinbase has its first output indexed");
    let values = vecs.outputs.value.collect_range_at(outputs_start, outputs_end);
    let spent = spends.collect_range_at(outputs_start, outputs_end);

    let (mut mined, mut moved) = (Vec::new(), Vec::new());
    for height in heights {
        let coinbase = coinbases[height].to_usize();
        let outputs = first_output(coinbase).expect("a listed block's coinbase has its first output indexed")
            ..first_output(coinbase + 1).unwrap_or(outputs_end);
        for output in outputs {
            let value = values[output - outputs_start];
            mined.push((height, value));
            let txin = spent
                .get(output - outputs_start)
                .unwrap_or_else(|| panic!("no spends row for output {output}: Outputs computes first"))
                .get();
            if txin.is_unspent() {
                continue;
            }
            let spent_at = input_heights
                .get(txin)
                .unwrap_or_else(|| panic!("input {txin:?} of output {output} has no block"));
            moved.push((spent_at.to_usize(), value));
        }
    }
    moved.sort_unstable_by_key(|&(height, _)| height);
    (mined, moved)
}
