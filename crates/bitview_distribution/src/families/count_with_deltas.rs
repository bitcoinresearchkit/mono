use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::{Count, CountSigned, PartsPerMillionSigned64};
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, LazyPerBlockWithDeltas, LazyWindowStartVec, shapes::Windows};
use brk_error::Result;
use brk_types::Version;
use vecdb::{Database, Rw, StorageMode, WritableVec};

use super::import_stored_rolling;

/// A count, stored under its name, with its change over each trailing window.
#[derive(Traversable)]
pub struct CountWithDeltas<M: StorageMode = Rw> {
    #[traversable(flatten)]
    count: LazyPerBlockWithDeltas<Count, CountSigned, PartsPerMillionSigned64>,
    #[traversable(hidden)]
    pub stored: CachedSeries<Count, M>,
}

impl CountWithDeltas {
    pub fn import(
        db: &Database,
        name: &str,
        version: Version,
        mappings: &MappingsVecs,
        window_starts: &Windows<&LazyWindowStartVec>,
    ) -> Result<Self> {
        let stored = import_stored_rolling(db, name, version, mappings)?;
        let count = LazyPerBlockWithDeltas::from_height_source(
            name,
            version,
            &stored,
            Version::TWO,
            mappings,
            window_starts,
        );
        Ok(Self { count, stored })
    }

    #[inline(always)]
    pub fn push(&mut self, count: Count) {
        self.stored.push(count);
    }
}
