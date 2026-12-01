//! One cohort's stored series and their public views, shared by the cohort plugins. Each takes
//! the cohort's series name (`age_1d_to_1w_supply`, `balance_1_to_10_btc_supply`); its
//! stored series add a suffix (`_sats`, `_cumulative`).

mod count_with_deltas;
mod cumulative_fiat;
mod cumulative_quantity;
mod cumulative_value;
mod fiat;
mod supply;

pub use count_with_deltas::CountWithDeltas;
pub use cumulative_fiat::CumulativeFiat;
pub use cumulative_quantity::CumulativeQuantity;
pub use cumulative_value::CumulativeValue;
pub use fiat::Fiat;
pub use supply::Supply;

use brk_error::Result;
use brk_types::Version;
use vecdb::{Database, PcoVecValue};

use bitview_vecs::{CachedSeries, IndexSources, import_cached, import_cached_rolling};

pub(crate) fn import_stored<T: PcoVecValue>(
    db: &Database,
    name: &str,
    version: Version,
    indexes: &IndexSources,
) -> Result<CachedSeries<T>> {
    import_cached(db, name, version + Version::TWO, indexes)
}

/// [`import_stored`] for a series the standard trailing windows read.
pub(crate) fn import_stored_rolling<T: PcoVecValue>(
    db: &Database,
    name: &str,
    version: Version,
    indexes: &IndexSources,
) -> Result<CachedSeries<T>> {
    import_cached_rolling(db, name, version + Version::TWO, indexes)
}
