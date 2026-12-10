use std::{marker::PhantomData, sync::Arc};

pub mod any_vec;
pub mod as_of;
pub mod clone;
pub mod fold;
pub mod readable;
mod traversable;
pub mod typed;

pub use as_of::AsOf;
pub use fold::*;

use vecdb::{ReadableBoxedVec, VecIndex, VecValue, Version};

use crate::RangeMapVec;

/// Lazy aggregation vector that maps coarser output indices to ranges in a finer source.
///
/// Values are computed on demand from a readable source and resident boundaries.
pub struct LazyAggVec<I, O, S1I, S1T = O, Strat = AsOf>
where
    I: VecIndex,
    O: VecValue,
    S1I: VecIndex,
    S1T: VecValue,
{
    name: Arc<str>,
    version: Version,
    source: ReadableBoxedVec<S1I, S1T>,
    mapping: RangeMapVec<I, S1I>,
    _phantom: PhantomData<fn() -> (I, O, Strat)>,
}

impl<I, O, S1I, S1T, Strat> LazyAggVec<I, O, S1I, S1T, Strat>
where
    I: VecIndex,
    O: VecValue,
    S1I: VecIndex,
    S1T: VecValue,
{
    pub(crate) fn source(&self) -> &ReadableBoxedVec<S1I, S1T> {
        &self.source
    }

    /// The view's version is `version` plus the source's and the boundary mapping's.
    pub(crate) fn new(
        name: &str,
        version: Version,
        source: ReadableBoxedVec<S1I, S1T>,
        mapping: &RangeMapVec<I, S1I>,
    ) -> Self {
        Self {
            name: Arc::from(name),
            version,
            source,
            mapping: mapping.clone(),
            _phantom: PhantomData,
        }
    }
}
