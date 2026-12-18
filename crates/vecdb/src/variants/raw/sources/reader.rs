use std::marker::PhantomData;

use rawdb::{Reader, Region};

use super::super::{RawStrategy, ReadWriteRawVec};
use crate::{AnyStoredVec, HEADER_OFFSET, ReadOnlyRawVec, VecIndex, VecValue, cache::CachePolicy};

/// Read-only random-access handle into a raw vector's stored data.
///
/// Created via `raw_vec.reader()` on a `BytesVec` or `ZeroCopyVec`.
/// Provides O(1) point reads directly from the memory-mapped file.
///
/// Only sees **stored** (persisted) values, not pushed values. A
/// [`MutableVec`](crate::MutableVec) applies its update and hole overlays around
/// this reader.
///
/// The reader keeps its region's bytes in place: drop long-lived readers before
/// writes that rewrite, truncate or move the region. Appends within its
/// reserved capacity do not wait for them; ones that must grow it do.
pub struct VecReader<I, T, S> {
    // SAFETY: `_reader` holds the region's shared access and its database handle keeps the fixed
    // mapping alive. `data` points into that mapping and has no destructor, so `_reader` outlives
    // every use of it; the bytes stay in place and unchanged while it holds that access.
    _reader: Reader,
    pub(super) data: *const u8,
    stored_len: usize,
    _marker: PhantomData<(I, T, S)>,
}

impl<I, T, S> VecReader<I, T, S>
where
    T: VecValue,
    S: RawStrategy<T>,
{
    const SIZE_OF_T: usize = size_of::<T>();

    /// Returns the value at typed `index`.
    ///
    /// # Panics
    /// Panics if `index >= stored_len()`.
    #[inline(always)]
    pub fn get(&self, index: I) -> T
    where
        I: VecIndex,
    {
        self.get_at(index.to_usize())
    }

    /// Returns the value at raw `index`.
    ///
    /// # Panics
    /// Panics if `index >= stored_len()`.
    #[inline(always)]
    pub fn get_at(&self, index: usize) -> T {
        assert!(
            index < self.stored_len,
            "index {index} out of bounds (len {})",
            self.stored_len
        );
        // SAFETY: index < stored_len guarantees offset + SIZE_OF_T <= data_len
        unsafe { S::read_from_ptr(self.data, index * Self::SIZE_OF_T) }
    }

    /// Returns the value at typed `index`, or `None` if out of bounds.
    #[inline(always)]
    pub fn try_get(&self, index: I) -> Option<T>
    where
        I: VecIndex,
    {
        self.try_get_at(index.to_usize())
    }

    /// Returns the value at raw `index`, or `None` if out of bounds.
    #[inline(always)]
    pub fn try_get_at(&self, index: usize) -> Option<T> {
        if index >= self.stored_len {
            return None;
        }
        // SAFETY: index < stored_len guarantees offset + SIZE_OF_T <= data_len
        Some(unsafe { S::read_from_ptr(self.data, index * Self::SIZE_OF_T) })
    }

    /// Starts reading the pages of a batch of point reads (see [`Reader::prefetch`]).
    pub(crate) fn prefetch(&self, indexes: impl IntoIterator<Item = I>)
    where
        I: VecIndex,
    {
        self._reader.prefetch(self.index_ranges(indexes));
    }

    /// Starts reading the pages of point reads, including a lone run (see
    /// [`Reader::prefetch_all`]).
    pub fn prefetch_all(&self, indexes: impl IntoIterator<Item = I>)
    where
        I: VecIndex,
    {
        self._reader.prefetch_all(self.index_ranges(indexes));
    }

    fn index_ranges(
        &self,
        indexes: impl IntoIterator<Item = I>,
    ) -> impl Iterator<Item = std::ops::Range<usize>>
    where
        I: VecIndex,
    {
        let stored_len = self.stored_len;
        indexes
            .into_iter()
            .map(VecIndex::to_usize)
            .filter(move |&index| index < stored_len)
            .map(|index| HEADER_OFFSET + index * Self::SIZE_OF_T)
            .map(|offset| offset..offset + Self::SIZE_OF_T)
    }

    #[inline(always)]
    pub(crate) fn stored_len(&self) -> usize {
        self.stored_len
    }

    /// `stored_len` was read before the region's shared access was taken: it is bounded by the
    /// bytes the reader now holds, so a truncation in between never leaves rows past them.
    pub(crate) fn from_region(region: &Region, stored_len: usize) -> Self {
        let reader = region.create_reader();
        let slice = reader.read_from(HEADER_OFFSET);
        let stored_len = stored_len.min(slice.len() / Self::SIZE_OF_T);
        let ptr = slice.as_ptr();

        Self {
            _reader: reader,
            data: ptr,
            stored_len,
            _marker: PhantomData,
        }
    }
    pub(crate) fn from_read_write<C: CachePolicy>(vec: &ReadWriteRawVec<I, T, S, C>) -> Self
    where
        I: VecIndex,
    {
        Self::from_region(vec.region(), vec.stored_len())
    }
    pub(crate) fn from_read_only<C: CachePolicy>(vec: &ReadOnlyRawVec<I, T, S, C>) -> Self
    where
        I: VecIndex,
    {
        Self::from_region(vec.region(), vec.stored_len())
    }
}

unsafe impl<I: Send, T: Send, S: Send> Send for VecReader<I, T, S> {}

unsafe impl<I: Sync, T: Sync, S: Sync> Sync for VecReader<I, T, S> {}
