use bitview_compute::{Inputs, write_chunks, write_locked};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_traversable::Traversable;
use brk_error::Result;
use bitview_primitives::{Index40, TxInIndex, TxOutIndex};
use brk_types::{Cents, Sats};
use vecdb::{AnyVec, ReadableVec, VecIndex};

use crate::{
    Dependencies, Vecs,
    blocks::{self, Coin},
};

/// Sats entering or leaving the listed outputs, by the block they do it in, ascending.
type Events = Vec<(usize, Sats)>;

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    /// Each block's unspent total and outflow, from the listed coinbase outputs and the blocks
    /// that spend them. Every update rereads all ~22k outputs' spends (one range read), so a
    /// resume or a reorg needs no state beyond the rows kept.
    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let Dependencies {
            indexer,
            mappings,
            outputs,
            price,
        } = dependencies;
        let exit = context.exit();
        let vecs = indexer.vecs();
        let prices = &price.spot.cents.height;
        let spends = &*outputs.spent.spending_txin_index;

        let range = Inputs::new(
            spends.version() + vecs.outputs.value.version(),
            [&vecs.blocks.timestamp as &dyn AnyVec, prices],
        )
        .prepare(
            self.iter_any_stored_mut().collect::<Vec<_>>(),
            indexer.compute_start().height.to_usize(),
            exit,
        )?;
        if range.is_empty() {
            return Ok(());
        }

        let (mined, moved) = match &self.coins {
            Some(coins) => events(coins, mappings, spends),
            None => {
                let (coins, complete) = blocks::coins(indexer, range.end);
                let events = events(&coins, mappings, spends);
                if complete {
                    self.coins = Some(coins);
                }
                events
            }
        };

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
                let cents = if out == Sats::ZERO { Cents::ZERO } else { out.value_at(price) };
                self.outflow.push_block(out, cents);
            }
            write_locked(self.iter_any_stored_mut(), exit)?;
        }
        Ok(())
    }
}

/// The listed coins as they're mined, and as they're spent: each spend at the block of the
/// input that spends it.
fn events(
    coins: &[Coin],
    mappings: &MappingsVecs,
    spends: &impl ReadableVec<TxOutIndex, Index40<TxInIndex>>,
) -> (Events, Events) {
    let mined = coins.iter().map(|coin| (coin.height.to_usize(), coin.value)).collect();
    let (Some(first), Some(last)) = (coins.first(), coins.last()) else {
        return (mined, Vec::new());
    };
    let first = first.output.to_usize();
    let raw = spends.collect_range_at(first, last.output.to_usize() + 1);
    let mut moved = coins
        .iter()
        .filter_map(|coin| {
            let txin = raw.get(coin.output.to_usize() - first)?.get();
            (!txin.is_unspent()).then_some(())?;
            let height = mappings.input_heights.get(txin).expect("an indexed input has a block");
            Some((height.to_usize(), coin.value))
        })
        .collect::<Events>();
    moved.sort_unstable_by_key(|&(height, _)| height);
    (mined, moved)
}
