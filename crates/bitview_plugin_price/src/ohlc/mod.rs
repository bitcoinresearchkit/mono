mod candle;

use bitview_primitives::{OHLCCents, OHLCDollars};
use bitview_traversable::Traversable;
use bitview_vecs::{AggResolutions, IndexSources, LazyIndexes};
use brk_types::{Cents, Height, Version};
use vecdb::{Convert, ReadableBoxedVec};

use candle::Ohlc;

const COMPUTE_VERSION: Version = Version::new(3);

pub(crate) type OhlcCents = AggResolutions<OHLCCents, Cents, Ohlc>;

/// OHLC candles of the spot price per resolution: cents, with a lazy USD view. Not a `Price`, whose
/// unit is a single price: a candle's is its value type's.
#[derive(Clone, Traversable)]
#[traversable(merge)]
pub(crate) struct OhlcPrice {
    usd: LazyIndexes<OHLCDollars, OHLCCents>,
    #[traversable(hidden)]
    pub(crate) cents: OhlcCents,
}

impl OhlcPrice {
    pub(crate) fn new(
        name: &str,
        version: Version,
        indexes: &IndexSources,
        prices: &ReadableBoxedVec<Height, Cents>,
    ) -> Self {
        let cents = OhlcCents::aggregate(
            &format!("{name}_cents"),
            version + COMPUTE_VERSION,
            prices,
            indexes,
        );
        let usd = LazyIndexes::from_resolutions::<Convert>(name, version, &cents);
        Self { usd, cents }
    }
}
