use bitview_primitives::{BoundedRatio, NullableCount, Percent, Ratio};
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, DayVec, LazyPerBlock, Price};
use brk_types::Cents;
use vecdb::{AnyStoredVec, Rw, StorageMode, WritableVec};

use super::{
    Calibrated, EarlierIds, EntryLayers, EntryVecs, Evaluated, Holding, Measures, Percentiles,
    PriceBands, ProfitPercentiles,
};

#[derive(Traversable)]
pub struct ModeVecs<M: StorageMode = Rw> {
    #[traversable(flatten)]
    pub measures: Measures<MeasureVecs<M>>,
    #[traversable(flatten)]
    pub(crate) earlier: EarlierIds,
}

#[derive(Traversable)]
pub struct MeasureVecs<M: StorageMode = Rw> {
    /// The low tail of the version's prior finite shares in profit, as the loss-share thresholds
    /// are the high tail of its shares in loss: each is the complement of the loss threshold at
    /// the matching rank (95th is 5th), over the same history (the represented block excluded).
    #[traversable(lead = "Thin-profit threshold: the share in profit it calls extreme.")]
    pub in_profit_share_threshold: ProfitPercentiles<LazyPerBlock<Percent, BoundedRatio>>,
    /// Historical share in loss that Bedrock treats as a stressed condition for this version: a
    /// nearest-rank percentile of the version's finite block shares in loss from the first
    /// halving (block 210,000) to the block before the represented one, over as many as there are:
    /// all seven from block 210,001, while the represented block has a share. Stored as a bounded
    /// share and exposed as a percentage. Calibration remains full precision.
    #[traversable(lead = "Stress threshold: the share in loss it calls extreme.")]
    pub in_loss_share_threshold: Percentiles<LazyPerBlock<Percent, BoundedRatio>>,
    /// The blocks from the first halving (block 210,000) to the one before the represented one
    /// whose share in loss was at or beyond the threshold, as it stands at the represented block.
    /// Null where the threshold is.
    #[traversable(lead = "Block count: the earlier blocks with losses at least this heavy.")]
    pub in_loss_share_threshold_block_count: Percentiles<LazyPerBlock<NullableCount>>,
    /// How many of the version's thresholds the block's share in loss is at or beyond, 0 to 7:
    /// in the rock from 1. Null where the 95th-percentile threshold is.
    #[traversable(lead = "Depth: how many thresholds the share in loss is at or beyond; in the rock from 1.")]
    pub in_loss_share_depth: LazyPerBlock<NullableCount>,
    /// The part of the version's prior finite block shares in loss at or beyond the day's close
    /// (its last block, UTC), over the history the thresholds use: at most 0.01 when the close's
    /// share in loss is at or beyond the 99th-percentile threshold; so for the others. Null until
    /// that history holds a block before the close.
    #[traversable(lead = "Profit rank: the part of earlier blocks with as little in profit as today, or less.")]
    pub in_profit_share_rank: M::Stored<DayVec<Ratio>>,
    /// The day's lowest share in profit: 100% less the highest share in loss among its blocks
    /// (UTC), at the first block to reach it. Null on a day without a share.
    #[traversable(lead = "Profit low: the day's lowest share in profit, at its deepest block.")]
    pub in_profit_share_low: M::Stored<DayVec<Percent>>,
    /// The day's deepest block's profit rank, as it stood at that block: the part of the version's
    /// prior finite block shares in loss, over the history the thresholds use, at or beyond that
    /// block's. Null until that history holds a block before it.
    #[traversable(lead = "Profit low rank: the part of earlier blocks with as little in profit as the day's low, or less.")]
    pub in_profit_share_low_rank: M::Stored<DayVec<Ratio>>,
    #[traversable(flatten)]
    /// Bedrock maps the version's historically stressed shares in loss onto the represented
    /// block's UTXO creation prices, weighted by the mode and counted in the version's measure,
    /// to estimate lower price bands. A UTXO's creation price is Bitcoin's spot price when that
    /// output was created.
    pub prices: PriceBands<Price<LazyPerBlock<Cents>>>,
    #[traversable(flatten)]
    pub entry: EntryVecs<M>,
    #[traversable(hidden)]
    pub(crate) in_loss_share_threshold_stored: Percentiles<CachedSeries<BoundedRatio, M>>,
    #[traversable(hidden)]
    pub(crate) prices_stored: PriceBands<CachedSeries<Cents, M>>,
    #[traversable(hidden)]
    pub(crate) block_count_stored: Percentiles<CachedSeries<NullableCount, M>>,
    #[traversable(hidden)]
    pub(crate) depth_stored: CachedSeries<NullableCount, M>,
    /// [`Evaluated::marks_at_spot`], which places the block's coins among the slices.
    #[traversable(hidden)]
    pub(crate) marks_at_spot_stored: CachedSeries<NullableCount, M>,
}

impl ModeVecs {
    /// The vecs the walk stores: each version's calibration, prices and marks at spot.
    pub(crate) fn walk_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.measures.iter_mut().flat_map(|vecs| {
            vecs.in_loss_share_threshold_stored
                .iter_any_stored_mut()
                .chain(vecs.prices_stored.iter_any_stored_mut())
                .chain(vecs.block_count_stored.iter_any_stored_mut())
                .chain(vecs.depth_stored.iter_any_stored_mut())
                .chain(vecs.marks_at_spot_stored.iter_any_stored_mut())
        })
    }

    pub(crate) fn entry_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.measures
            .iter_mut()
            .flat_map(|vecs| vecs.entry.iter_any_stored_mut())
    }

    pub(crate) fn push(&mut self, results: &Measures<Evaluated>, calibrations: &Measures<Calibrated>) {
        for ((vecs, result), calibrated) in self
            .measures
            .iter_mut()
            .zip(results.iter())
            .zip(calibrations.iter())
        {
            for (vec, &value) in vecs
                .in_loss_share_threshold_stored
                .iter_mut()
                .zip(calibrated.thresholds.iter())
            {
                vec.push(value);
            }
            for (vec, &value) in vecs.block_count_stored.iter_mut().zip(calibrated.block_counts.iter()) {
                vec.push(value);
            }
            vecs.depth_stored.push(calibrated.depth);
            for (vec, &value) in vecs.prices_stored.iter_mut().zip(result.prices.iter()) {
                vec.push(value);
            }
            vecs.marks_at_spot_stored.push(result.marks_at_spot);
        }
    }

    /// Pushes a block's holdings, None for a layer before it can hold a coin.
    pub(crate) fn push_entry(&mut self, held: &Measures<EntryLayers<Option<Holding>>>) {
        for (held, vecs) in held.iter().zip(self.measures.iter_mut()) {
            vecs.entry.push(held);
        }
    }
}
