use bitview_primitives::{BoundedRatio, Percent, Ratio};
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, DayVec, LazyPerBlock, Price};
use brk_types::Cents;
use vecdb::{AnyStoredVec, Rw, StorageMode, WritableVec};

use super::{
    EarlierIds, EntryVecs, FloorBands, Holding, Measures, Percentiles, PriceBands,
    ProfitPercentiles,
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
    /// the matching rank (95th is 5th), over the same history (the represented block excluded,
    /// unavailable before a year of blocks from the first halving).
    #[traversable(lead = "Thin-profit threshold: the share in profit it calls extreme.")]
    pub in_profit_share_threshold: ProfitPercentiles<LazyPerBlock<Percent, BoundedRatio>>,
    /// Historical share in loss that Bedrock treats as a stressed condition for this version: a
    /// nearest-rank percentile of the version's finite block shares in loss from the first
    /// halving (block 210,000) to the block before the represented one, unavailable until its
    /// share exists and at least 52,560 such blocks (a year) are available. Stored as a bounded
    /// share and exposed as a percentage. Calibration remains full precision.
    #[traversable(lead = "Stress threshold: the share in loss it calls extreme.")]
    pub in_loss_share_threshold: Percentiles<LazyPerBlock<Percent, BoundedRatio>>,
    /// The part of the version's prior finite block shares in profit below the day's close (its
    /// last block, UTC), over the history the thresholds use: at most 0.01 when the close's share
    /// in loss reaches the 99th-percentile threshold, and under 0.01 only then; so for the
    /// others. Null where the thresholds are.
    #[traversable(lead = "Profit rank: the part of earlier blocks with less in profit than today.")]
    pub in_profit_share_rank: M::Stored<DayVec<Ratio>>,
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
}

impl ModeVecs {
    /// The vecs the walk stores: each version's thresholds and prices.
    pub(crate) fn walk_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.measures.iter_mut().flat_map(|vecs| {
            vecs.in_loss_share_threshold_stored
                .iter_any_stored_mut()
                .chain(vecs.prices_stored.iter_any_stored_mut())
        })
    }

    pub(crate) fn entry_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.measures
            .iter_mut()
            .flat_map(|vecs| vecs.entry.iter_any_stored_mut())
    }

    pub(crate) fn push(
        &mut self,
        prices: &Measures<PriceBands<Cents>>,
        thresholds: &Measures<Percentiles<BoundedRatio>>,
    ) {
        for ((vecs, prices), thresholds) in self
            .measures
            .iter_mut()
            .zip(prices.iter())
            .zip(thresholds.iter())
        {
            for (vec, &value) in vecs
                .in_loss_share_threshold_stored
                .iter_mut()
                .zip(thresholds.iter())
            {
                vec.push(value);
            }
            for (vec, &value) in vecs.prices_stored.iter_mut().zip(prices.iter()) {
                vec.push(value);
            }
        }
    }

    pub(crate) fn push_entry(&mut self, held: &Measures<FloorBands<Holding>>) {
        for (vecs, held) in self.measures.iter_mut().zip(held.iter()) {
            vecs.entry.push(held);
        }
    }
}
