use bitview_compute::{NumericValue, Quantity};
use bitview_traversable::Traversable;
use brk_types::{Height, Version};
use schemars::JsonSchema;
use vecdb::{Ident, ReadableCloneableVec};

use crate::{
    IndexSources, LazyFlow, LazyPerBlock, LazyPreviousDeltaVec, LazyRollingSumsFromHeight,
    PeriodSums, Resolutions, shapes::Windows,
};

#[derive(Clone, Traversable)]
#[traversable(client = "Flow")]
pub struct LazyPerBlockCumulativeRolling<T>
where
    T: NumericValue + JsonSchema + Quantity<Sum = T>,
{
    /// Value for the represented block. At time-period indexes, the total over the period.
    #[traversable(accumulation = Flow)]
    pub block: LazyFlow<T>,
    /// Cumulative value through the represented block. At time-period indexes,
    /// the value is taken at the last block at or before the period's end.
    #[traversable(accumulation = Cumulative)]
    pub cumulative: LazyPerBlock<T>,
    pub sum: LazyRollingSumsFromHeight<T>,
}

/// A flow's cumulative value and trailing-window sums without its per-block value, for a count
/// whose block value says nothing: one block per block, a pool's zero or one.
#[derive(Clone, Traversable)]
#[traversable(client = "CumulativeFlow")]
pub struct LazyCumulativeRolling<T>
where
    T: NumericValue + JsonSchema + Quantity<Sum = T>,
{
    // The total over each time period (time-period indexes only); undocumented, so a per-item
    // flow of the same name (`tx_vsize` at `tx_index`) shares its description.
    #[traversable(accumulation = Flow)]
    block: PeriodSums<T>,
    /// Cumulative value through the represented block. At time-period indexes,
    /// the value is taken at the last block at or before the period's end.
    #[traversable(accumulation = Cumulative)]
    pub cumulative: LazyPerBlock<T>,
    pub sum: LazyRollingSumsFromHeight<T>,
}

impl<T> LazyCumulativeRolling<T>
where
    T: NumericValue + JsonSchema + Quantity<Sum = T>,
{
    pub fn from_cumulative_source<V>(
        name: &str,
        version: Version,
        source: &V,
        window_starts: &Windows<&impl ReadableCloneableVec<Height, Height>>,
        indexes: &IndexSources,
    ) -> Self
    where
        V: ReadableCloneableVec<Height, T> + ?Sized,
    {
        let cumulative_name = format!("{name}_cumulative");
        let resolutions = Resolutions::from_source(&cumulative_name, source, version, indexes);
        let cumulative =
            LazyPerBlock::from_resolutions::<Ident>(&cumulative_name, version, &resolutions);
        let sum = LazyRollingSumsFromHeight::new(
            &format!("{name}_sum"),
            version,
            &cumulative.height,
            window_starts,
            indexes,
        );
        let block = PeriodSums::from_cumulative(name, version, &resolutions);
        Self {
            block,
            cumulative,
            sum,
        }
    }
}

impl<T> LazyPerBlockCumulativeRolling<T>
where
    T: NumericValue + JsonSchema + Quantity<Sum = T>,
{
    pub fn from_cumulative_source<V>(
        name: &str,
        version: Version,
        source: &V,
        window_starts: &Windows<&impl ReadableCloneableVec<Height, Height>>,
        indexes: &IndexSources,
    ) -> Self
    where
        V: ReadableCloneableVec<Height, T> + ?Sized,
    {
        let LazyCumulativeRolling {
            block: periods,
            cumulative,
            sum,
        } = LazyCumulativeRolling::from_cumulative_source(
            name,
            version,
            source,
            window_starts,
            indexes,
        );
        let block = LazyFlow {
            height: LazyPreviousDeltaVec::new(name, version, source),
            periods: Box::new(periods),
        };
        Self {
            block,
            cumulative,
            sum,
        }
    }
}
