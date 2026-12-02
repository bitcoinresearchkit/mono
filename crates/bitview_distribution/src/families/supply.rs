use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, LazySpotValuePerBlock};
use brk_error::Result;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::{Database, ReadableBoxedVec, Rw, StorageMode, WritableVec};

use super::{import_stored, import_stored_rolling};

/// One cohort's sats, stored as `{name}_sats` and valued at the block's spot price.
#[derive(Traversable)]
pub struct Supply<M: StorageMode = Rw> {
    #[traversable(flatten)]
    pub value: LazySpotValuePerBlock,
    #[traversable(hidden)]
    pub stored: CachedSeries<Sats, M>,
}

impl Supply {
    pub fn import(
        db: &Database,
        name: &str,
        version: Version,
        mappings: &MappingsVecs,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Result<Self> {
        let stored = import_stored(db, &format!("{name}_sats"), version, mappings)?;
        Ok(Self::from_stored(name, version, stored, mappings, spot_price))
    }

    /// [`Self::import`] for a supply the standard trailing windows read.
    pub(crate) fn import_rolling(
        db: &Database,
        name: &str,
        version: Version,
        mappings: &MappingsVecs,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Result<Self> {
        let stored = import_stored_rolling(db, &format!("{name}_sats"), version, mappings)?;
        Ok(Self::from_stored(name, version, stored, mappings, spot_price))
    }

    fn from_stored(
        name: &str,
        version: Version,
        stored: CachedSeries<Sats>,
        mappings: &MappingsVecs,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Self {
        let value =
            LazySpotValuePerBlock::from_sats_source(name, version, &stored, mappings, spot_price);
        Self { value, stored }
    }

    #[inline(always)]
    pub fn push(&mut self, sats: Sats) {
        self.stored.push(sats);
    }
}
