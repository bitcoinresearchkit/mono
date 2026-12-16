use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::ImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use bitview_vecs::{LazyPerBlock, WindowStarts};
use brk_error::Result;
use vecdb::{ImportableVec, PcoVec, ReadableCloneableVec};

use crate::{NoneAtZero, STORAGE, Vecs};

impl Vecs {
    pub fn import(
        context: ImportContext<'_>,
        mappings: &MappingsVecs,
        window_starts: &WindowStarts<'_>,
        price: &PriceVecs,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 100_000)?;
        let version = STORAGE.schema_version();
        let spot = price.spot.cents.height.read_only_boxed_clone();

        let last_outflow_height_or_zero =
            PcoVec::import(&db, "patoshi_last_outflow_height_or_zero", version)?;
        let last_outflow_height = LazyPerBlock::from_height_source::<NoneAtZero>(
            "patoshi_last_outflow_height",
            version,
            &last_outflow_height_or_zero,
            mappings,
        );

        let this = Self {
            is_patoshi: PcoVec::import(&db, "is_patoshi", version)?,
            supply: Supply::import(&db, "patoshi_supply", version, mappings, &spot)?,
            outflow: CumulativeValue::import(&db, "patoshi_outflow", version, mappings, window_starts)?,
            last_outflow_height_or_zero,
            last_outflow_height,
            coinbases: None,
            db,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
