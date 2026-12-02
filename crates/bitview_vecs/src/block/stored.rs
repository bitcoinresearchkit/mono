use bitview_traversable::Traversable;
use brk_error::Result;
use brk_types::Version;
use derive_more::{Deref, DerefMut};
use schemars::JsonSchema;
use vecdb::{Database, PcoVecValue, Rw, StorageMode};

use crate::{
    CachedSeries, IndexSources, LazyWindowStartVec, Resolutions, import_cached,
    import_cached_windows,
};

#[derive(Deref, DerefMut, Traversable)]
#[traversable(merge)]
pub struct PerBlock<T, M: StorageMode = Rw>
where
    T: PcoVecValue + PartialOrd + JsonSchema,
{
    pub height: CachedSeries<T, M>,
    #[deref]
    #[deref_mut]
    #[traversable(flatten)]
    pub resolutions: Box<Resolutions<T>>,
}

impl<T> PerBlock<T>
where
    T: PcoVecValue + PartialOrd + JsonSchema + 'static,
{
    pub fn import(
        db: &Database,
        name: &str,
        version: Version,
        indexes: &IndexSources,
    ) -> Result<Self> {
        let height = import_cached(db, name, version, indexes)?;
        Ok(Self::from_height(name, version, indexes, height))
    }

    /// [`Self::import`] for a series the standard trailing windows read
    /// ([`import_cached_rolling`]).
    pub(crate) fn import_rolling(
        db: &Database,
        name: &str,
        version: Version,
        indexes: &IndexSources,
    ) -> Result<Self> {
        Self::import_windows(db, name, version, indexes, &indexes.windows.as_array())
    }

    /// [`Self::import`] for a series `windows` read ([`import_cached_windows`]).
    pub(crate) fn import_windows(
        db: &Database,
        name: &str,
        version: Version,
        indexes: &IndexSources,
        windows: &[&LazyWindowStartVec],
    ) -> Result<Self> {
        let height = import_cached_windows(db, name, version, indexes, windows)?;
        Ok(Self::from_height(name, version, indexes, height))
    }

    fn from_height(
        name: &str,
        version: Version,
        indexes: &IndexSources,
        height: CachedSeries<T>,
    ) -> Self {
        let resolutions = Resolutions::from_source(name, &height, version, indexes);
        Self {
            height,
            resolutions: Box::new(resolutions),
        }
    }
}
