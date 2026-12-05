use bitview_primitives::CentsCompact;

use crate::{MODE_COUNT, Measures};

/// Cumulative amounts at one price in a sorted, unique-price distribution, by measure and mode:
/// supply in sats, capital in sats times cents. Both are f64: whole sats stay exact (the supply is
/// far under 2^53), and capital's rounding is far under a published share's step.
pub(crate) struct CumulativeBucket {
    pub price: CentsCompact,
    pub amounts: Measures<[f64; MODE_COUNT]>,
}
