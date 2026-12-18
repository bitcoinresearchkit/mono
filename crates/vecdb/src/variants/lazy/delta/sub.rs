use crate::CheckedSub;

use super::DeltaOp;

/// `current - before`, from a running total: a rolling sum (`cum[h] - cum[start - 1]`), a
/// block's or a period's flow. A running total never decreases, so an underflow means wrong
/// data: debug builds panic, release builds give `T::default()`.
#[derive(Clone, Copy)]
pub struct DeltaSub;

impl<T> DeltaOp<T, T> for DeltaSub
where
    T: CheckedSub + Default,
{
    #[inline]
    fn combine(current: T, before: T, _count: usize) -> T {
        let sum = current.checked_sub(before);
        debug_assert!(sum.is_some(), "delta underflow: its running total decreased");
        sum.unwrap_or_default()
    }
}

/// Over a running total that may be missing: a missing current stays missing, a missing
/// `before` counts as zero.
impl<T> DeltaOp<Option<T>, Option<T>> for DeltaSub
where
    T: CheckedSub + Default,
{
    #[inline]
    fn combine(current: Option<T>, before: Option<T>, count: usize) -> Option<T> {
        current.map(|current| Self::combine(current, before.unwrap_or_default(), count))
    }
}
