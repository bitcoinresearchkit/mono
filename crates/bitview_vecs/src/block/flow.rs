use bitview_traversable::Traversable;
use brk_types::{Height, Version};
use derive_more::Deref;
use schemars::JsonSchema;
use vecdb::{CheckedSub, Formattable, VecValue};

use crate::{LazyPreviousDeltaVec, PeriodSums, Resolutions};

/// A flow with a running total: each block's value (`H`, by default the running total's
/// difference), and at each time-period index the total over the period, an exact difference
/// of the running total's closes.
#[derive(Clone, Deref, Traversable)]
#[traversable(merge)]
pub struct LazyFlow<T, H = LazyPreviousDeltaVec<Height, T>>
where
    T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema,
    H: Clone + Traversable,
{
    #[deref]
    pub height: H,
    #[traversable(flatten)]
    pub(crate) periods: Box<PeriodSums<T>>,
}

impl<T> LazyFlow<T>
where
    T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema + 'static,
{
    /// Over the running total's period views, shared with its other readers.
    pub fn new(name: &str, version: Version, cumulative: &Resolutions<T>) -> Self {
        Self::with_height(
            LazyPreviousDeltaVec::new(name, version, cumulative.height_source()),
            name,
            version,
            cumulative,
        )
    }
}

impl<T, H> LazyFlow<T, H>
where
    T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema + 'static,
    H: Clone + Traversable,
{
    /// A block value read another way (as coinblocks created, from the supply), beside the
    /// running total's period totals.
    pub(crate) fn with_height(height: H, name: &str, version: Version, cumulative: &Resolutions<T>) -> Self {
        Self {
            height,
            periods: Box::new(PeriodSums::from_cumulative(name, version, cumulative)),
        }
    }
}
