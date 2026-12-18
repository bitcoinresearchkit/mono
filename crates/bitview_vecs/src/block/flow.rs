use bitview_traversable::Traversable;
use brk_types::{Height, Version};
use derive_more::Deref;
use schemars::JsonSchema;
use vecdb::{CheckedSub, Formattable, VecValue};

use crate::{LazyPreviousDeltaVec, PeriodSums, Resolutions};

/// A flow read from its running total: each block's value, and at each time-period index the
/// total over the period, both exact differences of the running total.
#[derive(Clone, Deref, Traversable)]
#[traversable(merge)]
pub struct LazyFlow<T>
where
    T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema,
{
    #[deref]
    pub height: LazyPreviousDeltaVec<Height, T>,
    #[traversable(flatten)]
    pub(crate) periods: Box<PeriodSums<T>>,
}

impl<T> LazyFlow<T>
where
    T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema + 'static,
{
    /// Over the running total's period views, shared with its other readers.
    pub fn new(name: &str, version: Version, cumulative: &Resolutions<T>) -> Self {
        Self {
            height: LazyPreviousDeltaVec::new(name, version, cumulative.height_source()),
            periods: Box::new(PeriodSums::from_cumulative(name, version, cumulative)),
        }
    }
}
