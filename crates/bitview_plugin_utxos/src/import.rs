use bitview_distribution::{RealizedCaps, metrics::ShareTotals};
use bitview_plugin::ImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use bitview_vecs::{LazyWindowStartVec, OpenDayBook, shapes::Windows};
use brk_error::Result;
use vecdb::ReadableCloneableVec;

use crate::{SAVED_CHECKPOINTS, STORAGE, Vecs, gini::AmountGini, metrics::CohortMetrics};
impl Vecs {
    pub fn import(
        context: ImportContext<'_>,
        mappings: &MappingsVecs,
        windows: &Windows<&LazyWindowStartVec>,
        prices: &PriceVecs,
        totals: ShareTotals<'_>,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 20_000_000)?;
        let caps = RealizedCaps::import_caps(&db, SAVED_CHECKPOINTS)?;
        let cohorts = CohortMetrics::import(
            &db,
            STORAGE.schema_version(),
            mappings,
            windows,
            &prices.spot.cents.height.read_only_boxed_clone(),
            totals,
        )?;
        let amount_gini = AmountGini::import(&db, STORAGE.schema_version(), mappings, open_days)?;
        let this = Self {
            db,
            caps,
            cohorts,
            amount_gini,
            live: None,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
