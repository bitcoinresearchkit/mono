use std::sync::Arc;

use arc_swap::ArcSwap;
use parking_lot::Mutex;

use crate::Result;

/// One value derived from a publication, shared by the reads pinning it.
pub struct PublicationCache<T> {
    /// The latest publication's entry and the one it replaced: the reads still pinned to the
    /// last publication when a new one lands hit the second, as they hit the first a moment before.
    entries: ArcSwap<[Option<Arc<(u64, T)>>; 2]>,
    /// Held by the one read building the value; the others missing it wait, then share it.
    building: Mutex<()>,
}

impl<T> Default for PublicationCache<T> {
    fn default() -> Self {
        Self {
            entries: ArcSwap::default(),
            building: Mutex::new(()),
        }
    }
}

impl<T: Clone> PublicationCache<T> {
    /// Returns the cached value for `revision`, if already built.
    pub(crate) fn get(&self, revision: u64) -> Option<T> {
        self.entries
            .load()
            .iter()
            .flatten()
            .find(|entry| entry.0 == revision)
            .map(|entry| entry.1.clone())
    }

    /// `build` reads the publication `revision` names (the caller's pin). One read builds at a
    /// time: the others missing the entry meanwhile wait for it and share it (once a
    /// publication), never an error. A read on the publication before the latest still hits its
    /// entry; one older than that builds on its own, never waiting on the lock, and never
    /// replaces the newer entry.
    pub fn get_or_try_init(&self, revision: u64, build: impl FnOnce() -> Result<T>) -> Result<T> {
        self.get_or_try_update(revision, |_| build())
    }

    /// As [`Self::get_or_try_init`], with an entry of an earlier or the latest publication for
    /// `build` to extend (it checks the entry still fits the publication it reads).
    pub(crate) fn get_or_try_update(
        &self,
        revision: u64,
        build: impl FnOnce(Option<&T>) -> Result<T>,
    ) -> Result<T> {
        let mut building = None;
        let entries = loop {
            // Every store happens under `building`: a load under it sees the latest entries.
            let entries = self.entries.load_full();
            if let Some(entry) = entries.iter().flatten().find(|entry| entry.0 == revision) {
                return Ok(entry.1.clone());
            }
            let [latest, before] = &*entries;
            if latest.as_ref().is_some_and(|entry| entry.0 > revision) {
                drop(building);
                return build(before.as_ref().or(latest.as_ref()).map(|entry| &entry.1));
            }
            if building.is_some() {
                break entries;
            }
            building = Some(self.building.lock());
        };
        let latest = &entries[0];
        let value = build(latest.as_ref().map(|entry| &entry.1))?;
        self.entries
            .store(Arc::new([Some(Arc::new((revision, value.clone()))), latest.clone()]));
        Ok(value)
    }
}
