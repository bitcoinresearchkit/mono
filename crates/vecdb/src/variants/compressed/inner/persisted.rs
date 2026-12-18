use std::{marker::PhantomData, ops::Range, result::Result, sync::Arc};

use parking_lot::RwLock;
use rawdb::Region;

use super::{CompressionStrategy, Pages, ReadWriteCompressedVec};
use crate::{
    CompressedIoSource, CompressedMmapSource, CompressedRangeCursor, VecValue,
    variants::stored_reads::PersistedReads,
};

/// A compressed vector's persisted values: its region and page table. Each read takes the
/// pages before the region (the writer holds the pages while it rewrites the region), mapped
/// when resident, else through buffered I/O.
pub(crate) struct CompressedPersisted<'a, T, S> {
    region: &'a Region,
    pages: &'a Arc<RwLock<Pages>>,
    _marker: PhantomData<(T, S)>,
}

impl<'a, T, S> CompressedPersisted<'a, T, S> {
    #[inline(always)]
    pub(crate) fn new(region: &'a Region, pages: &'a Arc<RwLock<Pages>>) -> Self {
        Self {
            region,
            pages,
            _marker: PhantomData,
        }
    }
}

impl<T, S> CompressedPersisted<'_, T, S>
where
    T: VecValue,
    S: CompressionStrategy<T>,
{
    const PER_PAGE: usize = ReadWriteCompressedVec::<usize, T, S>::PER_PAGE;

    #[inline(always)]
    fn prefers_mmap(&self, from: usize, to: usize) -> bool {
        ReadWriteCompressedVec::<usize, T, S>::prefers_mmap(self.region, self.pages, from, to)
    }

    fn with_page_ranges(
        &self,
        stored: usize,
        indices: impl Iterator<Item = usize>,
        advise: impl FnOnce(&rawdb::Reader, &mut dyn Iterator<Item = std::ops::Range<usize>>),
    ) {
        let pages = self.pages.read_recursive();
        let mut last_page = None;
        let mut last_chunk = None;
        let mut ranges = indices
            .filter(|&index| index < stored)
            .map(|index| index / Self::PER_PAGE)
            .filter(|&number| last_page.replace(number) != Some(number))
            .filter_map(|number| pages.get(number))
            .flat_map(|page| {
                let chunk = page.chunk_start_page;
                let header = (last_chunk.replace(chunk) != Some(chunk))
                    .then_some(page.header_start as usize..page.header_end as usize);
                let body = page.start as usize..page.end() as usize;
                header.into_iter().chain(std::iter::once(body))
            });
        // The page table before the region's reader: the lock order every read uses.
        let reader = self.region.create_reader();
        advise(&reader, &mut ranges);
    }
}

impl<T, S> PersistedReads<T> for CompressedPersisted<'_, T, S>
where
    T: VecValue,
    S: CompressionStrategy<T>,
{
    /// Decodes each missing physical page once. Adjacent pages become one owned range; the
    /// shared cache decides whether to retain that range or points.
    fn load(&self, stored: usize, missing: &[Range<usize>]) -> Vec<(usize, Vec<T>)> {
        let mut ranges: Vec<Range<usize>> = Vec::new();
        for range in missing {
            let from = range.start / Self::PER_PAGE * Self::PER_PAGE;
            let to = range.end.saturating_add(Self::PER_PAGE - 1) / Self::PER_PAGE * Self::PER_PAGE;
            let to = to.min(stored);
            if let Some(last) = ranges.last_mut()
                && from <= last.end
            {
                last.end = last.end.max(to);
            } else {
                ranges.push(from..to)
            }
        }
        ranges
            .into_iter()
            .map(|range| {
                let mut values = Vec::with_capacity(range.len());
                self.read(stored, range.start, range.end, &mut values);
                (range.start, values)
            })
            .collect()
    }

    fn read(&self, stored: usize, from: usize, to: usize, out: &mut Vec<T>) {
        let to = to.min(stored);
        if from >= to {
            return;
        }
        if self.prefers_mmap(from, to) {
            CompressedMmapSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .read_into(out)
        } else {
            CompressedIoSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .read_into(out)
        }
        .expect("compressed page decode failed");
    }

    fn collect_one(&self, stored: usize, index: usize) -> Option<T> {
        let mut values = Vec::with_capacity(1);
        self.read(stored, index, index + 1, &mut values);
        values.pop()
    }

    /// Reads values at sorted `indices`. A single contiguous page run goes through
    /// `CompressedRangeCursor::new` so a cold sequential scan above rawdb's residency threshold
    /// can pick buffered I/O; multi-run scattered reads reuse one
    /// `CompressedRangeCursor::new_mmap` (one lock, one reader, one decoder, zero gap reads).
    fn read_sorted(&self, stored: usize, indices: &[usize], out: &mut Vec<T>) {
        let Some(&first) = indices.first() else {
            return;
        };
        let last = *indices.last().unwrap();
        let mut prev_page = first / Self::PER_PAGE;
        let single_run = indices[1..].iter().all(|&i| {
            let page = i / Self::PER_PAGE;
            let contiguous = page <= prev_page + 1;
            prev_page = page;
            contiguous
        });
        if single_run {
            CompressedRangeCursor::<T, S>::new(self.region, self.pages, stored, first, last + 1)
                .read_sorted_into(indices, out);
        } else {
            CompressedRangeCursor::<T, S>::new_mmap(
                self.region,
                self.pages,
                stored,
                first,
                last + 1,
            )
            .read_sorted_into(indices, out);
        }
    }

    /// Each page's body, plus its chunk's shared header the first time the chunk comes up. The
    /// reader would merge repeated pages and headers too, but this keeps its input short and
    /// sorted: two ranges per index cost ~30 µs more per 4,096 dense indices (measured
    /// 2026-11-20).
    fn prefetch(&self, stored: usize, indices: impl Iterator<Item = usize>) {
        self.with_page_ranges(stored, indices, |reader, ranges| reader.prefetch(ranges));
    }

    fn prefetch_all(&self, stored: usize, indices: impl Iterator<Item = usize>) {
        self.with_page_ranges(stored, indices, |reader, ranges| reader.prefetch_all(ranges));
    }

    /// One decoded page at a time, through one decoder.
    fn for_each_chunk(
        &self,
        stored: usize,
        from: usize,
        to: usize,
        f: &mut dyn FnMut(usize, &[T]),
    ) -> bool {
        let to = to.min(stored);
        if from >= to {
            return true;
        }
        if self.prefers_mmap(from, to) {
            CompressedMmapSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .for_each_chunk(f);
        } else {
            CompressedIoSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .for_each_chunk(f);
        }
        true
    }

    #[inline(always)]
    fn try_fold<B, E, F: FnMut(B, T) -> Result<B, E>>(
        &self,
        stored: usize,
        from: usize,
        to: usize,
        init: B,
        f: F,
    ) -> Result<B, E> {
        if self.prefers_mmap(from, to) {
            CompressedMmapSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .try_fold(init, f)
        } else {
            CompressedIoSource::<T, S>::new_from_parts(self.region, self.pages, stored, from, to)
                .try_fold(init, f)
        }
    }
}
