use std::{collections::BTreeMap, path::PathBuf, result::Result as StdResult, sync::Arc};

use parking_lot::RwLock;
use rawdb::{Database, Region};

use super::decode::{self, decode};
use crate::{
    AnyStoredVec, AnyVec, BytesVec, Error, Header, ImportOptions, ImportableVec, MutableVec,
    OverflowVecReader, OverflowVecValue, ReadOnlyOverflowVec, ReadableBoxedVec,
    ReadableCloneableVec, ReadableVec, Result, SharedLen, Stamp, StoredVec, TypedVec, VecIndex,
    Version, WritableVec, base::clear_pushed, vec_region_name_with,
};

const VERSION: Version = Version::ONE;

/// One logical raw vector with compact inline values and a full-width overflow
/// sidecar for the uncommon values that do not fit.
#[derive(Debug)]
#[must_use]
pub struct OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    compact: MutableVec<BytesVec<I, T::Compact>>,
    overflow: MutableVec<BytesVec<usize, T>>,
    pushed: Vec<T>,
    visible_len: SharedLen,
    /// Excludes readers while the two halves change together, except while writing updates its
    /// owner serves until written (see [`crate::ImportOptions::with_unread_updates`]).
    gate: Arc<RwLock<()>>,
    unread_updates: bool,
}

impl<I, T> OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    #[inline(always)]
    fn decode(&self, compact: T::Compact, reader: &OverflowVecReader<I, T>) -> T {
        decode::<T>(compact, |index| {
            reader
                .overflow(&self.overflow, index)
                .expect("OverflowVec pointer must reference a stored value")
        })
    }

    #[inline(always)]
    fn decode_current(&self, compact: T::Compact) -> T {
        decode::<T>(compact, |index| {
            self.overflow
                .collect_one_at(index)
                .expect("OverflowVec pointer must reference a stored value")
        })
    }

    /// Reads overflow values, unsaved ones included, through one sidecar reader.
    fn sidecar(&self) -> impl Fn(usize) -> T + '_ {
        let reader = self.overflow.reader();
        move |index| {
            self.overflow
                .get_with_reader_at(index, &reader)
                .expect("OverflowVec pointer must reference a stored value")
        }
    }

    fn store_overflow(overflow: &mut MutableVec<BytesVec<usize, T>>, value: T) -> usize {
        overflow
            .fill_first_hole_or_push(value)
            .expect("OverflowVec sidecar hole must remain writable")
    }

    #[inline(always)]
    fn encode_with_overflow(
        overflow: &mut MutableVec<BytesVec<usize, T>>,
        value: &T,
    ) -> T::Compact {
        if let Some(compact) = value.to_compact() {
            debug_assert!(T::overflow_index(compact).is_none());
            return compact;
        }

        let index = Self::store_overflow(overflow, value.clone());
        let compact = T::from_overflow_index(index);
        debug_assert_eq!(T::overflow_index(compact), Some(index));
        compact
    }

    /// The new compact value replacing `old`, or `None` when `old` still points at the
    /// (updated) overflow record and needs no rewrite.
    fn replace_compact(&mut self, old: T::Compact, value: &T) -> Result<Option<T::Compact>> {
        Ok(match (T::overflow_index(old), value.to_compact()) {
            (Some(overflow_index), None) => {
                self.overflow.update_at(overflow_index, value.clone())?;
                None
            }
            (Some(overflow_index), Some(compact)) => {
                self.overflow.delete_at(overflow_index);
                Some(compact)
            }
            (None, Some(compact)) => Some(compact),
            (None, None) => {
                let overflow_index = Self::store_overflow(&mut self.overflow, value.clone());
                Some(T::from_overflow_index(overflow_index))
            }
        })
    }

    fn delete_with_reader(&mut self, index: I, reader: &OverflowVecReader<I, T>) {
        if let Some(compact) = reader.compact(&self.compact, index) {
            if let Some(overflow_index) = T::overflow_index(compact) {
                self.overflow.delete_at(overflow_index);
            }
            self.compact.delete_at(index.to_usize());
        }
    }

    pub fn reader(&self) -> OverflowVecReader<I, T> {
        OverflowVecReader::new(&self.compact, &self.overflow)
    }

    #[inline(always)]
    pub fn get_with_reader(&self, index: I, reader: &OverflowVecReader<I, T>) -> Option<T> {
        reader
            .compact(&self.compact, index)
            .map(|compact| self.decode(compact, reader))
    }

    /// Replaces existing values, each index at most once: `IndexTooHigh` for an index past the
    /// length.
    pub fn update_many(&mut self, mut values: Vec<(I, T)>) -> Result<()> {
        self.header().check_writable()?;
        values.sort_unstable_by_key(|(index, _)| index.to_usize());
        debug_assert!(
            values.windows(2).all(|pair| pair[0].0 != pair[1].0),
            "OverflowVec update batch must contain one final value per index"
        );
        if let Some((index, _)) = values.last()
            && index.to_usize() >= self.len()
        {
            let index = index.to_usize();
            return Err(Error::IndexTooHigh {
                index,
                len: self.len(),
                name: self.name().to_string(),
            });
        }

        let reader = self.reader();
        let stored_len = self.compact.stored_len();
        let mut compact_updates = Vec::with_capacity(values.len());
        for (index, value) in values {
            let index_at = index.to_usize();
            let compact = if self.compact.holes().contains(&index_at) {
                Some(Self::encode_with_overflow(&mut self.overflow, &value))
            } else {
                let old = reader
                    .compact(&self.compact, index)
                    .expect("validated OverflowVec update index");
                self.replace_compact(old, &value)?
            };

            if let Some(compact) = compact {
                compact_updates.push((index, compact));
            }
            if index_at >= stored_len {
                self.pushed[index_at - stored_len] = value;
            }
        }
        self.compact.update_many(compact_updates)
    }

    pub fn delete_many(&mut self, indices: impl IntoIterator<Item = I>) {
        self.header().assert_writable();
        let reader = self.reader();
        for index in indices {
            self.delete_with_reader(index, &reader);
        }
    }

    /// Fills the lowest available indexes, then appends, preserving input order.
    pub fn fill_holes_or_push_many(&mut self, values: Vec<T>) -> Vec<I> {
        self.header().assert_writable();
        let compacts = values
            .iter()
            .map(|value| Self::encode_with_overflow(&mut self.overflow, value));
        let indices = self.compact.fill_holes_or_push_many(compacts);
        let stored_len = self.compact.stored_len();
        // `pushed` mirrors the compact half's pushed values, which only grew.
        self.pushed
            .reserve(self.compact.len() - stored_len - self.pushed.len());
        for (&index, value) in indices.iter().zip(values) {
            let index = index.to_usize();
            if index >= stored_len {
                let offset = index - stored_len;
                if offset < self.pushed.len() {
                    self.pushed[offset] = value;
                } else {
                    debug_assert_eq!(offset, self.pushed.len());
                    self.pushed.push(value);
                }
            }
        }
        indices
    }

    fn write_inner(&mut self) -> Result<bool> {
        let guard = self.header().begin_write()?;
        let overflow = self.overflow.write()?;
        let compact = self.compact.write()?;
        self.written();
        guard.finish(Ok(compact || overflow))
    }

    /// After both halves wrote: nothing is pushed, readers see the stored length.
    fn written(&mut self) {
        clear_pushed(&mut self.pushed);
        self.visible_len.set(self.compact.stored_len());
    }

    /// After both halves rolled back or dropped their unsaved changes: the pushed values follow
    /// the compact half's (a rollback may restore rows past its stored length), readers see the
    /// stored length.
    fn restore_pushed(&mut self) {
        let stored_len = self.compact.stored_len();
        let holes = self.compact.holes();
        let pushed = self
            .compact
            .pushed()
            .iter()
            .enumerate()
            .map(|(offset, &compact)| {
                // A hole's pointer may name a deleted sidecar entry: its value is never read.
                if holes.contains(&(stored_len + offset)) {
                    T::default()
                } else {
                    self.decode_current(compact)
                }
            })
            .collect();
        self.pushed = pushed;
        self.visible_len.set(stored_len);
    }
}

impl<I, T> ImportableVec for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    fn import_with(mut options: ImportOptions) -> Result<Self> {
        options.version = options.version + VERSION + T::VERSION;
        let overflow_name = format!("{}_overflow", options.name);
        let overflow_options = ImportOptions {
            name: &overflow_name,
            ..options
        };

        // A missing or incompatible half cannot be recovered from the other half's pointers.
        // Let the owner rebuild its dataset, including both halves and their undo histories.
        let compact_region = vec_region_name_with::<I>(options.name);
        let overflow_region = vec_region_name_with::<usize>(&overflow_name);
        let has_bytes = |name: &str| options.db.region(name)
            .is_some_and(|region| region.meta().byte_len() > 0);
        let has_compact = has_bytes(&compact_region);
        let has_overflow = has_bytes(&overflow_region);
        if has_compact != has_overflow {
            return Err(Error::CorruptedRegion {
                name: if has_compact { overflow_region } else { compact_region },
                region_len: 0,
            });
        }

        let unread_updates = options.unread_updates;
        let compact = MutableVec::<BytesVec<_, _>>::import_strict_with(options)?;
        let overflow = MutableVec::<BytesVec<_, _>>::import_strict_with(overflow_options)?;

        if compact.stamp() != overflow.stamp() {
            return Err(Error::StampMismatch {
                name: overflow_region,
                file: overflow.stamp(),
                vec: compact.stamp(),
            });
        }

        let len = compact.len();
        Ok(Self {
            compact,
            overflow,
            pushed: Vec::new(),
            visible_len: SharedLen::new(len),
            gate: Arc::new(RwLock::new(())),
            unread_updates,
        })
    }
}

impl<I, T> AnyVec for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    fn version(&self) -> Version {
        self.compact.version()
    }

    fn name(&self) -> &str {
        self.compact.name()
    }

    fn len(&self) -> usize {
        self.compact.len()
    }

    fn is_mutable(&self) -> bool {
        true
    }

    crate::any_vec_type_methods!(I, T);

    fn region_names(&self) -> Vec<String> {
        let mut names = self.compact.region_names();
        names.extend(self.overflow.region_names());
        names
    }
}

impl<I, T> TypedVec for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    type I = I;
    type T = T;
}

impl<I, T> AnyStoredVec for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    fn db_path(&self) -> PathBuf {
        self.compact.db_path()
    }

    fn region(&self) -> &Region {
        self.compact.region()
    }

    fn header(&self) -> &Header {
        self.compact.header()
    }

    fn mut_header(&mut self) -> &mut Header {
        self.compact.mut_header()
    }

    fn saved_stamped_changes(&self) -> u16 {
        self.compact.saved_stamped_changes()
    }

    fn write(&mut self) -> Result<bool> {
        let gate = Arc::clone(&self.gate);
        let _guard = (!self.unread_updates).then(|| gate.write());
        self.write_inner()
    }

    fn db(&self) -> Database {
        self.compact.db()
    }

    fn real_stored_len(&self) -> usize {
        self.compact.real_stored_len()
    }

    fn stored_len(&self) -> usize {
        self.compact.stored_len()
    }

    fn update_stamp(&mut self, stamp: Stamp) {
        self.overflow.update_stamp(stamp);
        self.compact.update_stamp(stamp);
    }

    fn write_header(&mut self) -> Result<()> {
        self.overflow.write_header()?;
        self.compact.write_header()
    }

    /// Both undo records exist before either half is overwritten.
    fn any_save_changes(&self, stamp: Stamp) -> Result<()> {
        self.overflow.any_save_changes(stamp)?;
        self.compact.any_save_changes(stamp)
    }

    fn any_write_checkpoint(&mut self, stamp: Stamp) -> Result<()> {
        let gate = Arc::clone(&self.gate);
        let _guard = (!self.unread_updates).then(|| gate.write());
        self.overflow.any_write_checkpoint(stamp)?;
        self.compact.any_write_checkpoint(stamp)?;
        self.written();
        Ok(())
    }

    fn any_remove_changes_above(&self, stamp: Stamp) -> Result<()> {
        self.overflow.any_remove_changes_above(stamp)?;
        self.compact.any_remove_changes_above(stamp)
    }

    fn serialize_changes(&self) -> Result<Vec<u8>> {
        let compact = self.compact.serialize_changes()?;
        let overflow = self.overflow.serialize_changes()?;
        let mut changes = Vec::with_capacity(8 + compact.len() + overflow.len());
        changes.extend_from_slice(&(compact.len() as u64).to_le_bytes());
        changes.extend(compact);
        changes.extend(overflow);
        Ok(changes)
    }

    fn remove(self) -> Result<()> {
        self.overflow.remove()?;
        self.compact.remove()
    }

    fn any_truncate_if_needed_at(&mut self, index: usize) -> Result<()> {
        self.truncate_if_needed_at(index)
    }

    fn any_reset(&mut self) -> Result<()> {
        self.reset()
    }
}

impl<I, T> WritableVec<I, T> for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    #[inline(always)]
    fn push(&mut self, value: T) {
        self.header().assert_writable();
        let compact = Self::encode_with_overflow(&mut self.overflow, &value);
        self.compact.push(compact);
        self.pushed.push(value);
    }

    fn pushed(&self) -> &[T] {
        &self.pushed
    }

    fn truncate_if_needed_at(&mut self, index: usize) -> Result<()> {
        self.header().check_writable()?;
        let len = self.len();
        if index >= len {
            return Ok(());
        }

        let reader = self.reader();
        for current in index..len {
            if let Some(compact) = reader.compact(&self.compact, I::from(current))
                && let Some(overflow_index) = T::overflow_index(compact)
            {
                self.overflow.delete_at(overflow_index);
            }
        }

        self.compact.truncate_if_needed_at(index)?;
        self.pushed.truncate(self.compact.pushed().len());
        Ok(())
    }

    fn reset(&mut self) -> Result<()> {
        let write_guard = self.header().begin_write()?;
        let gate = Arc::clone(&self.gate);
        let _guard = gate.write();
        self.overflow.reset()?;
        self.compact.reset()?;
        self.pushed = Vec::new();
        self.visible_len.set(0);
        write_guard.finish(Ok(()))
    }

    fn reset_unsaved(&mut self) {
        self.header().assert_writable();
        let gate = Arc::clone(&self.gate);
        let _guard = gate.write();
        self.overflow.reset_unsaved();
        self.compact.reset_unsaved();
        self.restore_pushed();
    }

    fn is_dirty(&self) -> bool {
        self.compact.is_dirty() || self.overflow.is_dirty()
    }

    fn rollback(&mut self) -> Result<()> {
        let write_guard = self.header().begin_write()?;
        let gate = Arc::clone(&self.gate);
        let _guard = gate.write();
        self.overflow.rollback()?;
        self.compact.rollback()?;
        self.restore_pushed();
        write_guard.finish(Ok(()))
    }

    fn find_rollback_files(&self) -> Result<BTreeMap<Stamp, PathBuf>> {
        let compact = self.compact.find_rollback_files()?;
        let overflow = self.overflow.find_rollback_files()?;
        debug_assert!(compact.keys().eq(overflow.keys()));
        Ok(compact)
    }

    fn save_rollback_state(&mut self) {
        self.header().assert_writable();
        self.overflow.save_rollback_state();
        self.compact.save_rollback_state();
    }
}

impl<I, T> ReadableVec<I, T> for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    #[inline(always)]
    fn collect_one_at(&self, index: usize) -> Option<T> {
        self.compact
            .collect_one_at(index)
            .map(|compact| self.decode_current(compact))
    }

    #[inline]
    fn prefetch_all_at(&self, indices: &[usize]) {
        let len = self.len();
        let end = indices.partition_point(|&i| i < len);
        self.compact.prefetch_all_at(&indices[..end]);
    }

    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<T>) {
        decode::read_sorted_into(&self.compact, self.len(), indices, out, || self.sidecar());
    }

    #[inline]
    fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<T>) {
        decode::read_into(&self.compact, self.len(), from, to, buf, || self.sidecar());
    }

    #[inline]
    fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(T)) {
        let overflow = self.sidecar();
        self.compact
            .for_each_range_dyn_at(from, to, &mut |compact| f(decode(compact, &overflow)));
    }

    #[inline]
    fn try_fold_range_at<B, E, F: FnMut(B, T) -> StdResult<B, E>>(
        &self,
        from: usize,
        to: usize,
        init: B,
        mut f: F,
    ) -> StdResult<B, E> {
        let overflow = self.sidecar();
        self.compact
            .try_fold_range_at(from, to, init, |acc, compact| {
                f(acc, decode(compact, &overflow))
            })
    }
}

impl<I, T> StoredVec for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    type ReadOnly = ReadOnlyOverflowVec<I, T>;

    fn read_only_clone(&self) -> Self::ReadOnly {
        ReadOnlyOverflowVec::new(
            self.compact.read_only_clone(),
            self.overflow.read_only_clone(),
            self.visible_len.clone(),
            Arc::clone(&self.gate),
        )
    }
}

impl<I, T> ReadableCloneableVec<I, T> for OverflowVec<I, T>
where
    I: VecIndex,
    T: OverflowVecValue,
{
    fn read_only_boxed_clone(&self) -> ReadableBoxedVec<I, T> {
        ReadableBoxedVec::from_read_only(self.read_only_clone())
    }
}
