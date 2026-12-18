use std::{mem, ops::Range, slice};

use parking_lot::lock_api::RawRwLock;

use crate::Database;

use super::Region;

/// Zero-copy reader that keeps this region's bytes and bounds stable.
///
/// Drop before modifying this region.
#[must_use = "Reader holds a region read lock"]
pub struct Reader {
    /// The region's first byte in the database mapping, which never moves while `_db` lives.
    base: *const u8,
    len: usize,
    _region: Region,
    _db: Database,
}

impl Reader {
    #[inline]
    pub(super) fn new(region: &Region) -> Self {
        let db = region.db();
        let access = region.read_lock();

        // SAFETY: access keeps start stable for the reader's lifetime; the length only grows.
        let (start, len, _) = unsafe { region.0.bounds() };

        let mapping = db.inner.data.mapping();
        debug_assert!(start <= mapping.len() && len <= mapping.len() - start);
        // SAFETY: start lies within the mapping.
        let base = unsafe { mapping.as_ptr().add(start) };

        let reader = Self {
            base,
            len,
            _region: region.clone(),
            _db: db,
        };
        // The reader already owns the region that locates this lock. Transfer
        // the shared lock count without storing another pointer to that region.
        mem::forget(access);
        reader
    }

    pub fn read(&self, offset: usize, len: usize) -> &[u8] {
        assert!(len <= self.len && offset <= self.len - len);
        // SAFETY: allocation/import validate region bounds; the owned region lock keeps these bytes
        // in place and unchanged (unread writes never run while a reader lives), and the database
        // keeps the mapping alive.
        unsafe { slice::from_raw_parts(self.base.add(offset), len) }
    }

    pub fn read_all(&self) -> &[u8] {
        self.read(0, self.len)
    }

    /// Slice from offset to the end of this region, borrowing nothing before `offset`.
    pub fn read_from(&self, offset: usize) -> &[u8] {
        assert!(offset <= self.len);
        self.read(offset, self.len - offset)
    }

    /// Starts reading a batch of byte ranges, so the device serves their pages together rather
    /// than one fault at a time. Ranges on the same or adjacent VM pages share one advisory, and a
    /// lone run gets none (one fault reads it as fast).
    pub fn prefetch(&self, ranges: impl IntoIterator<Item = Range<usize>>) {
        self.prefetch_runs(ranges, false);
    }

    /// Starts reading even a lone page run when not already resident in memory, for callers
    /// issuing advisories across multiple independent columns before reading any of them.
    pub fn prefetch_all(&self, ranges: impl IntoIterator<Item = Range<usize>>) {
        self.prefetch_runs(ranges, true);
    }

    fn prefetch_runs(&self, ranges: impl IntoIterator<Item = Range<usize>>, include_lone: bool) {
        #[cfg(unix)]
        self.visit_page_runs(ranges, |runs| {
            if !include_lone && runs.len() < 2 {
                return;
            }
            let data = &self._db.inner.data;
            let mapping = data.mapping();
            let mut states = Vec::new();
            for run in runs {
                if !include_lone
                    || !super::residency::is_fully_resident(
                        mapping,
                        run.start,
                        run.len(),
                        &mut states,
                    )
                {
                    data.advise_read(run.start, run.len());
                }
            }
        });
        #[cfg(not(unix))]
        let _ = (ranges, include_lone);
    }

    /// Coalesces page-aligned runs for `ranges` in a small stack buffer (spilling to a `Vec` only
    /// past 8 runs) and passes the sorted, disjoint slice to `f`.
    #[cfg(unix)]
    fn visit_page_runs(
        &self,
        ranges: impl IntoIterator<Item = Range<usize>>,
        f: impl FnOnce(&[Range<usize>]),
    ) {
        let Some(page_size) = super::residency::vm_page_size() else {
            return;
        };
        let mapping = self._db.inner.data.mapping();
        let base = self.base.addr() - mapping.as_ptr().addr();
        let mut inline: [Range<usize>; 8] = std::array::from_fn(|_| 0..0);
        let mut inline_len = 0usize;
        let mut spill: Vec<Range<usize>> = Vec::new();
        for range in ranges {
            if range.is_empty() || range.end > self.len {
                continue;
            }
            let run = (base + range.start) / page_size * page_size
                ..(base + range.end).next_multiple_of(page_size);
            if spill.is_empty() {
                if inline_len > 0
                    && run.start >= inline[inline_len - 1].start
                    && run.start <= inline[inline_len - 1].end
                {
                    inline[inline_len - 1].end = inline[inline_len - 1].end.max(run.end);
                } else if inline_len < inline.len() {
                    inline[inline_len] = run;
                    inline_len += 1;
                } else {
                    spill.reserve(16);
                    spill.extend_from_slice(&inline);
                    spill.push(run);
                }
            } else {
                spill.push(run);
            }
        }
        if spill.is_empty() {
            let len = coalesce_runs(&mut inline[..inline_len]);
            f(&inline[..len]);
        } else {
            let len = coalesce_runs(&mut spill);
            f(&spill[..len]);
        }
    }
}

#[cfg(unix)]
fn coalesce_runs(runs: &mut [Range<usize>]) -> usize {
    if runs.len() <= 1 || runs.windows(2).all(|w| w[0].end < w[1].start) {
        return runs.len();
    }
    runs.sort_unstable_by_key(|run| run.start);
    let mut write = 0;
    for read in 1..runs.len() {
        if runs[read].start <= runs[write].end {
            runs[write].end = runs[write].end.max(runs[read].end);
        } else {
            write += 1;
            runs[write] = runs[read].clone();
        }
    }
    write + 1
}

// SAFETY: the pointed-to bytes stay in place and unchanged while the reader holds its region's
// shared access (unread writes never run while a reader lives), and its database handle keeps the mapping alive; shared reads need nothing else.
unsafe impl Sync for Reader {}

impl Drop for Reader {
    fn drop(&mut self) {
        // SAFETY: new transfers exactly one shared lock count after construction
        // succeeds. The region remains owned here, and the region lock is released
        // before the database field can join deferred workers.
        unsafe { self._region.0.access.raw().unlock_shared() };
    }
}
