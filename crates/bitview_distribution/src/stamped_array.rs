use brk_error::Result;
use brk_types::{CentsSats, Height, Version};
use vecdb::{
    AnyStoredVec, AnyVec, BytesVec, BytesVecValue, Database, ImportOptions, ImportableVec,
    MutableVec, ReadableVec, Stamp, WritableVec,
};

/// `N` values of a plugin's running state saved at each write, with the same rollback stamps as
/// its other state.
pub struct StampedArray<T: BytesVecValue, const N: usize> {
    values: MutableVec<BytesVec<usize, T>>,
}

/// Exact cost basis for one plugin's cohorts.
pub type RealizedCaps<const N: usize> = StampedArray<CentsSats, N>;

impl<const N: usize> RealizedCaps<N> {
    pub fn import_caps(db: &Database, saved_checkpoints: u16) -> Result<Self> {
        Self::import(db, "cohort_caps", Version::TWO, saved_checkpoints)
    }
}

impl<T: BytesVecValue, const N: usize> StampedArray<T, N> {
    pub fn import(
        db: &Database,
        name: &str,
        version: Version,
        saved_checkpoints: u16,
    ) -> Result<Self> {
        Ok(Self {
            values: MutableVec::import_with(
                ImportOptions::new(db, name, version).with_saved_stamped_changes(saved_checkpoints),
            )?,
        })
    }

    pub fn end(&self) -> usize {
        if self.values.len() == N {
            usize::from(Height::from(self.values.stamp()).incremented())
        } else {
            0
        }
    }

    pub fn validate(&mut self, version: Version) -> Result<bool> {
        Ok(self
            .values
            .any_validate_computed_version_or_reset(version)?)
    }

    /// The end [`Self::rollback_before`] restores for `stamp`, `None` when the saved changes do
    /// not reach it.
    pub fn rollback_landing(&self, stamp: Stamp) -> Result<Option<usize>> {
        Ok(self
            .values
            .rollback_landing(stamp)?
            .map(|landing| usize::from(Height::from(landing).incremented())))
    }

    pub fn rollback_before(&mut self, stamp: Stamp) -> Result<Stamp> {
        Ok(self.values.rollback_before(stamp)?)
    }

    pub fn reset(&mut self) -> Result<()> {
        self.values.reset()?;
        Ok(())
    }

    pub fn load(&self) -> Option<[T; N]> {
        self.values.collect().try_into().ok()
    }

    pub fn save(
        &mut self,
        values: impl Iterator<Item = T>,
        stamp: Stamp,
        with_changes: bool,
    ) -> Result<()> {
        if self.values.is_empty() {
            self.values.extend(values);
        } else {
            self.values.update_many(values.enumerate())?;
        }
        debug_assert_eq!(self.values.len(), N, "incomplete checkpoint");
        self.values
            .stamped_write_maybe_with_changes(stamp, with_changes)?;
        Ok(())
    }
}
