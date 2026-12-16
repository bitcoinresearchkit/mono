use std::sync::LazyLock;

use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::ImportContext;
use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use bitview_vecs::WindowStarts;
use brk_error::Result;
use vecdb::{IndexVec, ReadableCloneableVec};

use crate::{
    STORAGE, Vecs,
    blocks::{self, is_patoshi},
};

impl Vecs {
    pub fn import(
        context: ImportContext<'_>,
        indexer: &Indexer,
        mappings: &MappingsVecs,
        window_starts: &WindowStarts<'_>,
        price: &PriceVecs,
    ) -> Result<Self> {
        LazyLock::force(&blocks::LISTED);
        let db = STORAGE.open_database(context, 100_000)?;
        let version = STORAGE.schema_version() + blocks::VERSION;
        let spot = price.spot.cents.height.read_only_boxed_clone();

        let this = Self {
            is_patoshi: IndexVec::new(
                "is_patoshi",
                version,
                indexer.vecs().blocks.timestamp.read_only_boxed_clone(),
                is_patoshi,
            ),
            supply: Supply::import(&db, "patoshi_supply", version, mappings, &spot)?,
            outflow: CumulativeValue::import(&db, "patoshi_outflow", version, mappings, window_starts)?,
            coinbases: None,
            db,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
