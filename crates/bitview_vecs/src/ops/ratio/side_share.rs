use std::{marker::PhantomData, ops::Add};

use vecdb::BinaryTransform;

use super::Quotient;

/// One side's share of both sides together: `side / (side + other)`. Sides each rounded once can
/// sum to a little more or less than an exact whole; dividing by their own total keeps each share
/// within 100%.
pub struct SideShare<P>(PhantomData<P>);

impl<T, P> BinaryTransform<T, T, P> for SideShare<P>
where
    T: Add<Output = T> + Copy,
    Quotient<P>: BinaryTransform<T, T, P>,
{
    #[inline(always)]
    fn apply(side: T, other: T) -> P {
        Quotient::apply(side, side + other)
    }
}
