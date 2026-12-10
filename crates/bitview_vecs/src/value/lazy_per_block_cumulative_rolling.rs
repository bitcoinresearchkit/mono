use bitview_traversable::Traversable;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::ReadableCloneableVec;

use crate::{
    IndexSources, LazyCumulativeValuePerBlock, LazyRollingSumsAmountFromHeight, LazyValueBlock,
    shapes::Windows,
};

#[derive(Clone, Traversable)]
#[traversable(client = "ValueFlow")]
pub struct LazyValuePerBlockCumulativeRolling {
    /// Value for the represented block.
    #[traversable(accumulation = Flow)]
    pub block: LazyValueBlock,
    /// Cumulative value through the represented block. At time-period indexes,
    /// the value is taken at the last block at or before the period's end.
    #[traversable(accumulation = Cumulative)]
    pub cumulative: LazyCumulativeValuePerBlock,
    pub sum: LazyRollingSumsAmountFromHeight,
}

impl LazyValuePerBlockCumulativeRolling {
    pub fn from_cumulative_sources(
        name: &str,
        version: Version,
        cumulative_sats: &(impl ReadableCloneableVec<Height, Sats> + ?Sized),
        cumulative_cents: &(impl ReadableCloneableVec<Height, Cents> + ?Sized),
        indexes: &IndexSources,
        window_starts: &Windows<&impl ReadableCloneableVec<Height, Height>>,
    ) -> Self {
        let cumulative = LazyCumulativeValuePerBlock::from_sources(
            &format!("{name}_cumulative"),
            version,
            cumulative_sats,
            cumulative_cents,
            indexes,
        );
        let block = LazyValueBlock::from_cumulative_sources(
            name,
            version,
            &cumulative.sats.height,
            &cumulative.cents.height,
        );
        let sum = LazyRollingSumsAmountFromHeight::new(
            &format!("{name}_sum"),
            version,
            &cumulative.sats.height,
            &cumulative.cents.height,
            window_starts,
            indexes,
        );

        Self {
            block,
            cumulative,
            sum,
        }
    }
}
