use bitview_cohort::AgeRange;
use bitview_primitives::BoundedRatio;
use brk_types::{Height, Sats};
use vecdb::{Cursor, ReadableVec};

/// A populated cohort needs an observation; an empty one may have none. An undefined weight
/// moves nothing (as in `WeightedCohortState::new`): its coins count on the unweighted side.
pub fn resolve_cohort_weight(value: Option<BoundedRatio>, supply: Sats) -> Option<BoundedRatio> {
    match value {
        Some(value) if !value.is_nan() => Some(value),
        Some(_) => Some(BoundedRatio::ZERO),
        None if supply == Sats::ZERO => Some(BoundedRatio::ZERO),
        None => None,
    }
}

/// One block's cohort weights as exact [`BoundedRatio`]s, read through cursors: a per-block loop
/// decodes each page once instead of once per block.
pub fn collect_cohort_weights<V: ReadableVec<Height, BoundedRatio>>(
    height: Height,
    weights: &mut AgeRange<Cursor<'_, Height, BoundedRatio, V>>,
    supplies: &AgeRange<Sats>,
) -> Option<AgeRange<BoundedRatio>> {
    AgeRange::try_from_fn(|age| {
        let supply = *age.select(supplies);
        resolve_cohort_weight(age.select_mut(weights).get(usize::from(height)), supply).ok_or(())
    })
    .ok()
}
