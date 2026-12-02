use std::{collections::BTreeMap, ops::RangeInclusive, path::PathBuf, sync::Arc};

use bitview_primitives::Day1;
use brk_error::Result;
use brk_types::{Height, Version};
use rangeindex::RangeMap;
use schemars::JsonSchema;
use serde::Serialize;
use vecdb::{
    AnyStoredVec, AnyVec, Budgeted, Database, Formattable, Header, ImportableVec, PcoVec,
    PcoVecValue, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Region, Rw, Stamp,
    StorageMode, StoredVec, TypedVec, WritableVec, before_window,
};

use super::{lazy_window_start_vec::DayStart, range_map::closed_days};
use crate::{IndexSources, LazyWindowStartVec, RangeMapVec};

type HeightVec<T> = PcoVec<Height, T, Budgeted>;
type DayRows<T> = PcoVec<Day1, T>;

/// One stored per-block series and its shared, budgeted cache.
pub type CachedSeries<T, M = Rw> = <M as StorageMode>::Stored<StoredSeries<T>>;

pub fn import_cached<T: PcoVecValue>(
    db: &Database,
    name: &str,
    version: Version,
    indexes: &IndexSources,
) -> Result<CachedSeries<T>> {
    import_cached_windows(db, name, version, indexes, &[])
}

/// [`import_cached`] for a series the standard trailing windows (`_24h`, `_1w`, `_1m`, `_1y`)
/// read: it also stores its value before each window at every closed day.
pub fn import_cached_rolling<T: PcoVecValue>(
    db: &Database,
    name: &str,
    version: Version,
    indexes: &IndexSources,
) -> Result<CachedSeries<T>> {
    import_cached_windows(db, name, version, indexes, &indexes.windows.as_array())
}

/// [`import_cached`] storing the series' value before each of `windows` at every closed day.
pub(crate) fn import_cached_windows<T: PcoVecValue>(
    db: &Database,
    name: &str,
    version: Version,
    indexes: &IndexSources,
    windows: &[&LazyWindowStartVec],
) -> Result<CachedSeries<T>> {
    let height = PcoVec::import(db, name, version)?;
    let day_starts = indexes.first_height.day1.clone();
    // A row is keyed by its closed day: a change to the days (the day map's version) resets every
    // column at import, as a change to a window resets its own; the per-block vector stays.
    let version = version + day_starts.version();
    let edges = std::iter::once(Edge::DayEnd)
        .chain(windows.iter().map(|&window| Edge::Window(window.clone())));
    let columns = edges
        .map(|edge| {
            let rows = match &edge {
                Edge::DayEnd => PcoVec::import(db, name, version)?,
                Edge::Window(window) => {
                    let rows = format!("{name}_{}", window.name());
                    PcoVec::import(db, &rows, version + window.version())?
                }
            };
            Ok(Column { edge, rows })
        })
        .collect::<Result<_>>()?;
    Ok(StoredSeries {
        height,
        day_starts,
        columns,
    })
}

/// The block a day-row column stores a series' value before, at each closed day.
#[derive(Clone)]
enum Edge {
    /// The next day's first block: the column holds the day's close.
    DayEnd,
    /// A trailing window's start at the day's last block: the column holds what the window
    /// takes away there.
    Window(LazyWindowStartVec),
}

impl Edge {
    fn load<'a>(&self, day_starts: &'a RangeMap<Height, Day1>) -> Starts<'a> {
        match self {
            Self::DayEnd => Starts::DayEnd(day_starts),
            Self::Window(window) => Starts::Window(window.closed_day_starts()),
        }
    }
}

/// An [`Edge`]'s block at each closed day it knows, loaded once for a read or a fill.
enum Starts<'a> {
    DayEnd(&'a RangeMap<Height, Day1>),
    Window(Arc<Vec<DayStart>>),
}

impl Starts<'_> {
    /// The closed days it knows the block of.
    fn len(&self) -> usize {
        match self {
            Self::DayEnd(day_starts) => day_starts.len().saturating_sub(1),
            Self::Window(days) => days.len(),
        }
    }

    /// The block at closed `day`.
    fn get(&self, day: usize) -> usize {
        match self {
            Self::DayEnd(day_starts) => usize::from(*day_starts.starts().get(day + 1).unwrap()),
            Self::Window(days) => usize::from(days[day].1),
        }
    }

    /// The first of the first `days` days whose block is after `block`.
    fn after(&self, days: usize, block: usize) -> usize {
        match self {
            // No day closed: the day map may be empty yet.
            Self::DayEnd(_) if days == 0 => 0,
            Self::DayEnd(day_starts) => {
                let starts = day_starts.starts();
                starts.partition_point_in(1..days + 1, |&start| usize::from(start) <= block) - 1
            }
            Self::Window(table) => {
                table[..days].partition_point(|&(_, start)| usize::from(start) <= block)
            }
        }
    }
}

/// A series' value before an [`Edge`], one row a closed day.
#[derive(Clone)]
struct Column<V> {
    edge: Edge,
    /// Row `day`: the series at the block before `edge`'s block at `day`.
    rows: V,
}

/// A per-block series stored with its value at the last block of every closed day, and before
/// each trailing window that reads it there.
///
/// A day, week or month view asks for one block per period, and a compressed page holds about a
/// week of blocks, so reading those from the per-block vector decodes nearly all of it. The day
/// closes are the same values in a few pages, and so are the values a window over the series
/// takes away at each day's close. Readers take those blocks from the columns and every other
/// block from the per-block vector ([`SeriesReader`]).
pub struct StoredSeries<T: PcoVecValue> {
    height: HeightVec<T>,
    day_starts: RangeMapVec<Day1, Height>,
    /// The day closes, then a column for each window, filled for the days the stored blocks close.
    columns: Box<[Column<DayRows<T>>]>,
}

/// The most day rows a series holds for after the publication: an update at the tip closes one
/// day. Anything more (a sync, a catch-up after an outage, the first write over data from before
/// the day rows) writes its rows with the blocks.
const HELD_DAYS: usize = 1;

/// `height` at `blocks` (in any order, repeats allowed): from disk below its stored length, in one
/// sorted read whatever their number, and from its pushed rows above.
fn values_at<T: PcoVecValue>(height: &HeightVec<T>, blocks: &[usize]) -> Vec<T> {
    let stored = height.stored_len();
    let mut on_disk = blocks
        .iter()
        .copied()
        .filter(|&block| block < stored)
        .collect::<Vec<_>>();
    on_disk.sort_unstable();
    on_disk.dedup();
    let values = height.read_sorted_at(&on_disk);
    assert_eq!(
        values.len(),
        on_disk.len(),
        "{}: a short read of its blocks",
        height.name()
    );
    let pushed = height.pushed();
    blocks
        .iter()
        .map(|&block| match block.checked_sub(stored) {
            Some(offset) => pushed[offset],
            None => values[on_disk.binary_search(&block).unwrap()],
        })
        .collect()
}

/// Pushes the rows of the days `height` closes onto each column that lacks a number of days in
/// `gaps`; the others wait. Returns whether a row was pushed.
fn fill<T: PcoVecValue>(
    columns: &mut [Column<DayRows<T>>],
    height: &HeightVec<T>,
    day_starts: &RangeMap<Height, Day1>,
    gaps: RangeInclusive<usize>,
) -> bool {
    let closed = closed_days(day_starts, height.len());
    // A block of 0 has none before it; its row holds the first block's value, never read.
    let fills = columns
        .iter()
        .enumerate()
        .filter(|(_, column)| gaps.contains(&closed.saturating_sub(column.rows.len())))
        .map(|(at, column)| {
            let starts = column.edge.load(day_starts);
            let days = column.rows.len()..closed.min(starts.len());
            let blocks = days.map(|day| before_window(starts.get(day)).unwrap_or(0));
            (at, blocks.collect::<Vec<_>>())
        })
        .filter(|(_, blocks)| !blocks.is_empty())
        .collect::<Vec<_>>();
    if fills.is_empty() {
        return false;
    }
    let blocks = fills
        .iter()
        .flat_map(|(_, blocks)| blocks)
        .copied()
        .collect::<Vec<_>>();
    let mut values = values_at(height, &blocks).into_iter();
    for (at, blocks) in fills {
        for value in values.by_ref().take(blocks.len()) {
            columns[at].rows.push(value);
        }
    }
    true
}

/// The regions of a series and of its columns.
fn region_names<V: AnyVec>(height: &impl AnyVec, columns: &[Column<V>]) -> Vec<String> {
    let mut names = height.region_names();
    names.extend(columns.iter().flat_map(|column| column.rows.region_names()));
    names
}

impl<T: PcoVecValue> StoredSeries<T> {
    /// Runs one `write` of the per-block vector and keeps the columns in step with it. Rows the
    /// blocks on disk no longer back (after a truncation, reset or rollback) go first, so a stop
    /// between the writes leaves the columns short, which readers fall back from, never stale.
    /// The days the write closes are held for [`AnyStoredVec::write_held`], which runs once the
    /// update is published: their rows land in pages last written a day ago, and a window's row
    /// reads a block up to years old, and reading those back from disk must not delay the block.
    /// Readers take those blocks from the per-block vector until then. More days than are held
    /// (a sync, a catch-up after an outage, the first write over data from before the columns)
    /// write their rows with the blocks.
    fn write_with<R>(
        &mut self,
        write: impl FnOnce(&mut HeightVec<T>) -> vecdb::Result<R>,
    ) -> vecdb::Result<R> {
        let day_starts = self.day_starts.load();
        let kept = closed_days(&day_starts, self.height.stored_len());
        for column in &mut self.columns {
            if kept < column.rows.len() {
                column.rows.truncate_if_needed_at(kept)?;
                column.rows.write()?;
            }
        }
        let filled = fill(
            &mut self.columns,
            &self.height,
            &day_starts,
            HELD_DAYS + 1..=usize::MAX,
        );
        let result = write(&mut self.height)?;
        if filled {
            self.write_columns()?;
        }
        Ok(result)
    }

    fn write_columns(&mut self) -> vecdb::Result<()> {
        for column in &mut self.columns {
            if !column.rows.pushed().is_empty() {
                column.rows.write()?;
            }
        }
        Ok(())
    }
}

impl<T: PcoVecValue> AnyVec for StoredSeries<T> {
    fn version(&self) -> Version {
        self.height.version()
    }

    fn name(&self) -> &str {
        self.height.name()
    }

    fn len(&self) -> usize {
        self.height.len()
    }

    fn is_mutable(&self) -> bool {
        self.height.is_mutable()
    }

    fn region_names(&self) -> Vec<String> {
        region_names(&self.height, &self.columns)
    }

    vecdb::any_vec_type_methods!(Height, T);
}

impl<T: PcoVecValue> TypedVec for StoredSeries<T> {
    type I = Height;
    type T = T;
}

impl<T: PcoVecValue> AnyStoredVec for StoredSeries<T> {
    fn db_path(&self) -> PathBuf {
        self.height.db_path()
    }

    fn region(&self) -> &Region {
        self.height.region()
    }

    fn header(&self) -> &Header {
        self.height.header()
    }

    fn mut_header(&mut self) -> &mut Header {
        self.height.mut_header()
    }

    fn saved_stamped_changes(&self) -> u16 {
        self.height.saved_stamped_changes()
    }

    fn write(&mut self) -> vecdb::Result<bool> {
        self.write_with(AnyStoredVec::write)
    }

    /// Reads and writes the rows of the days held back.
    fn write_held(&mut self) -> vecdb::Result<bool> {
        let filled = fill(
            &mut self.columns,
            &self.height,
            &self.day_starts.load(),
            1..=HELD_DAYS,
        );
        if filled {
            self.write_columns()?;
        }
        Ok(filled)
    }

    fn db(&self) -> Database {
        self.height.db()
    }

    fn real_stored_len(&self) -> usize {
        self.height.real_stored_len()
    }

    fn stored_len(&self) -> usize {
        self.height.stored_len()
    }

    fn any_save_changes(&self, stamp: Stamp) -> vecdb::Result<()> {
        self.height.any_save_changes(stamp)
    }

    fn any_write_checkpoint(&mut self, stamp: Stamp) -> vecdb::Result<()> {
        self.write_with(|height| height.any_write_checkpoint(stamp))
    }

    fn any_remove_changes_above(&self, stamp: Stamp) -> vecdb::Result<()> {
        self.height.any_remove_changes_above(stamp)
    }

    fn serialize_changes(&self) -> vecdb::Result<Vec<u8>> {
        self.height.serialize_changes()
    }

    fn remove(self) -> vecdb::Result<()> {
        for column in self.columns {
            column.rows.remove()?;
        }
        self.height.remove()
    }

    fn any_truncate_if_needed_at(&mut self, index: usize) -> vecdb::Result<()> {
        self.height.any_truncate_if_needed_at(index)
    }

    fn any_reset(&mut self) -> vecdb::Result<()> {
        self.height.any_reset()
    }
}

impl<T: PcoVecValue> WritableVec<Height, T> for StoredSeries<T> {
    #[inline]
    fn push(&mut self, value: T) {
        self.height.push(value);
    }

    #[inline]
    fn pushed(&self) -> &[T] {
        self.height.pushed()
    }

    fn truncate_if_needed_at(&mut self, index: usize) -> vecdb::Result<()> {
        self.height.truncate_if_needed_at(index)
    }

    fn reset(&mut self) -> vecdb::Result<()> {
        self.height.reset()
    }

    fn reset_unsaved(&mut self) {
        self.height.reset_unsaved();
    }

    fn is_dirty(&self) -> bool {
        self.height.is_dirty()
    }

    fn rollback(&mut self) -> vecdb::Result<()> {
        self.height.rollback()
    }

    fn find_rollback_files(&self) -> vecdb::Result<BTreeMap<Stamp, PathBuf>> {
        self.height.find_rollback_files()
    }

    fn save_rollback_state(&mut self) {
        self.height.save_rollback_state();
    }
}

/// The [`ReadableVec`] methods a series passes straight to its per-block vector.
macro_rules! per_block_reads {
    () => {
        #[inline]
        fn read_cached_into_at(&self, from: usize, to: usize, out: &mut Vec<T>) -> bool {
            self.height.read_cached_into_at(from, to, out)
        }

        #[inline]
        fn cursor_chunk_size(&self) -> usize {
            self.height.cursor_chunk_size()
        }

        #[inline]
        fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<T>) {
            self.height.read_into_at(from, to, buf);
        }

        fn for_each_chunk_at(&self, from: usize, to: usize, f: &mut dyn FnMut(usize, &[T])) {
            self.height.for_each_chunk_at(from, to, f);
        }

        fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(T)) {
            self.height.for_each_range_dyn_at(from, to, f);
        }

        #[inline]
        fn try_fold_range_at<B, E, F: FnMut(B, T) -> std::result::Result<B, E>>(
            &self,
            from: usize,
            to: usize,
            init: B,
            f: F,
        ) -> std::result::Result<B, E> {
            self.height.try_fold_range_at(from, to, init, f)
        }

        /// One block is one page either way.
        #[inline]
        fn collect_one_at(&self, index: usize) -> Option<T> {
            self.height.collect_one_at(index)
        }
    };
}

/// The writer reads its own rows from the per-block vector alone.
impl<T: PcoVecValue> ReadableVec<Height, T> for StoredSeries<T> {
    per_block_reads!();

    #[inline]
    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<T>) {
        self.height.read_sorted_into_at(indices, out);
    }
}

impl<T: PcoVecValue> ReadableCloneableVec<Height, T> for StoredSeries<T> {
    fn read_only_boxed_clone(&self) -> ReadableBoxedVec<Height, T> {
        StoredVec::read_only_clone(self).into_read_only_boxed()
    }
}

impl<T: PcoVecValue> StoredVec for StoredSeries<T> {
    type ReadOnly = SeriesReader<T>;

    fn read_only_clone(&self) -> SeriesReader<T> {
        SeriesReader {
            height: StoredVec::read_only_clone(&self.height),
            day_starts: self.day_starts.clone(),
            columns: self
                .columns
                .iter()
                .map(|column| Column {
                    edge: column.edge.clone(),
                    rows: StoredVec::read_only_clone(&column.rows),
                })
                .collect(),
        }
    }
}

type DayReader<T> = <DayRows<T> as StoredVec>::ReadOnly;

/// Reads a [`StoredSeries`]: every read returns the per-block vector's values, and a sorted read
/// takes a block before a column's edge at a closed day from that column.
#[derive(Clone)]
pub struct SeriesReader<T: PcoVecValue> {
    height: <HeightVec<T> as StoredVec>::ReadOnly,
    day_starts: RangeMapVec<Day1, Height>,
    columns: Arc<[Column<DayReader<T>>]>,
}

impl<T: PcoVecValue> AnyVec for SeriesReader<T> {
    fn version(&self) -> Version {
        self.height.version()
    }

    fn name(&self) -> &str {
        self.height.name()
    }

    fn len(&self) -> usize {
        self.height.len()
    }

    fn is_mutable(&self) -> bool {
        self.height.is_mutable()
    }

    fn region_names(&self) -> Vec<String> {
        region_names(&self.height, &self.columns)
    }

    vecdb::any_vec_type_methods!(Height, T);
}

impl<T: PcoVecValue> TypedVec for SeriesReader<T> {
    type I = Height;
    type T = T;
}

impl<T: PcoVecValue> ReadableVec<Height, T> for SeriesReader<T> {
    per_block_reads!();

    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<T>) {
        let Some(&first) = indices.first() else {
            return;
        };
        // A row is read only for a day both the series and the column show closed: the open day,
        // a day whose rows are not written yet and a reader bounded below the writer take the
        // block itself.
        let day_starts = self.day_starts.load();
        let visible = closed_days(&day_starts, self.height.visible_len());
        let mut columns = self
            .columns
            .iter()
            .map(|column| {
                let starts = column.edge.load(&day_starts);
                let rows = visible.min(column.rows.visible_len()).min(starts.len());
                let at = starts.after(rows, first);
                (starts, rows, at)
            })
            .collect::<Vec<_>>();
        // Where each block is read: 0 the per-block vector, 1 + k column k.
        let mut reads = vec![Vec::new(); 1 + columns.len()];
        let sources = indices
            .iter()
            .map(|&block| {
                // A column whose edge at a day is right after `block` holds its value there. Every
                // such row holds the same value: the first column that has one serves it.
                for (k, (starts, rows, at)) in columns.iter_mut().enumerate() {
                    while *at < *rows && starts.get(*at) <= block {
                        *at += 1;
                    }
                    if *at < *rows && starts.get(*at) == block + 1 {
                        reads[1 + k].push(*at);
                        return 1 + k;
                    }
                }
                reads[0].push(block);
                0
            })
            .collect::<Vec<_>>();
        if reads[0].len() == indices.len() {
            return self.height.read_sorted_into_at(indices, out);
        }

        let mut values = reads
            .iter()
            .enumerate()
            .map(|(source, at)| match source {
                0 => self.height.read_sorted_at(at).into_iter(),
                k => self.columns[k - 1].rows.read_sorted_at(at).into_iter(),
            })
            .collect::<Vec<_>>();
        out.reserve(indices.len());
        // The per-block vector stops at its visible length, and so does the output.
        out.extend(
            sources
                .into_iter()
                .map_while(|source| values[source].next()),
        );
    }
}

bitview_traversable::leaf!(stored [T] StoredSeries<T> where
    T: PcoVecValue + Formattable + Serialize + JsonSchema,
);

bitview_traversable::leaf!([T] SeriesReader<T> where
    T: PcoVecValue + Formattable + Serialize + JsonSchema,
);
