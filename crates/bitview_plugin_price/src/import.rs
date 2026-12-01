use bitview_plugin::ImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_vecs::{LazyPerBlock, Price, ops::CentsToSatsPerDollar, shapes::ByLookbackPeriod};
use brk_error::Result;
use vecdb::{ImportableVec, PcoVec, ReadableCloneableVec};

use crate::{STORAGE, Vecs, ohlc::OhlcPrice, split::SplitPrice};

impl Vecs {
    pub fn import(context: ImportContext<'_>, mappings: &MappingsVecs) -> Result<Self> {
        let db = STORAGE.open_database(context, 100_000)?;
        let version = STORAGE.schema_version();
        // The price returns read the spot price over every lookback period.
        let windows =
            ByLookbackPeriod::from_fn(|_, days| mappings.lookback.start_vec(days).clone());
        let spot = Price::import_windows(&db, "price", version, mappings, &windows.as_array())?;
        let prices = spot.cents.height.read_only_boxed_clone();
        let ohlc = OhlcPrice::new("price_ohlc", version, mappings, &prices);
        let split = SplitPrice::new("price", version, mappings, &prices, &ohlc);
        let sats_per_dollar = LazyPerBlock::from_resolutions::<CentsToSatsPerDollar>(
            "sats_per_dollar",
            version,
            &spot.cents,
        );
        let oracle_bin = PcoVec::import(&db, "oracle_bin", version)?;

        let this = Self {
            db,
            split,
            ohlc,
            spot,
            sats_per_dollar,
            oracle_bin,
            oracle: None,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
