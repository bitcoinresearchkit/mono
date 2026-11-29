use std::{
    any::Any,
    collections::BTreeMap,
    path::PathBuf,
    sync::{Arc, Mutex, PoisonError},
};

use bitview_primitives::Day1;
use brk_error::Result;
use brk_types::Version;
use schemars::JsonSchema;
use serde::Serialize;
use vecdb::{
    AnyStoredVec, AnyVec, Database, Formattable, Header, ImportableVec, PcoVec, PcoVecValue,
    ReadSnapshot, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Region,
    Stamp, StoredVec, TypedVec, WritableVec, read_scope,
};

type Closed<T> = PcoVec<Day1, T>;

/// One [`DayVec`]'s open day as its last compute left it: `(day, value)`.
type Staged<T> = Mutex<Option<(usize, T)>>;

/// The open day of every [`DayVec`] of one composition, each staged by its compute and published
/// with the lengths ([`OpenDayBook::snapshot`]): a reader takes the open day of the publication
/// it pinned, whatever was computed since.
#[derive(Default)]
pub struct OpenDayBook(Mutex<Vec<Arc<dyn Stage>>>);

/// A staged open day, its value type erased: the day series hold different types.
trait Stage: Send + Sync {
    fn open_day(&self) -> Option<Box<dyn Any + Send + Sync>>;
}

impl<T: PcoVecValue> Stage for Staged<T> {
    fn open_day(&self) -> Option<Box<dyn Any + Send + Sync>> {
        let open = *self.lock().unwrap_or_else(PoisonError::into_inner);
        open.map(|open| Box::new(open) as _)
    }
}

/// Each [`DayVec`]'s open day at one publication, by slot: a `(day, value)`, typed as its
/// [`Stage`].
struct OpenDays(Box<[Option<Box<dyn Any + Send + Sync>>]>);

impl OpenDayBook {
    fn register<T: PcoVecValue>(&self) -> (usize, Arc<Staged<T>>) {
        let staged = Arc::new(Staged::<T>::default());
        let mut stages = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        stages.push(staged.clone());
        (stages.len() - 1, staged)
    }

    /// The open days staged now, for the publication of what was computed.
    pub fn snapshot(&self) -> ReadSnapshot {
        let stages = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        Arc::new(OpenDays(stages.iter().map(|stage| stage.open_day()).collect()))
    }
}

/// A day-level series whose last day is open: read at each day's close (its last block, UTC),
/// the open day at the published tip.
///
/// Disk holds the closed days, written once and never rewritten by an update: a reader pinned to
/// an earlier publication reads them while later updates append. The open day changes with every
/// block, so it is never written: its compute stages it ([`Self::push_day`]), the commit
/// publishes it with the lengths, and each reader takes its own publication's
/// ([`DayVecReader`]).
pub struct DayVec<T: PcoVecValue> {
    closed: Closed<T>,
    open: Arc<Staged<T>>,
    slot: usize,
}

impl<T: PcoVecValue> DayVec<T> {
    pub fn import(db: &Database, name: &str, version: Version, book: &OpenDayBook) -> Result<Self> {
        let (slot, open) = book.register();
        Ok(Self {
            closed: PcoVec::import(db, name, version)?,
            open,
            slot,
        })
    }

    /// Pushes the next day's `value`: a closed day, or the `open` one, the tip's, staged for
    /// the next publication. The open day comes last, after every closed day pushed.
    pub fn push_day(&mut self, value: T, open: bool) {
        if open {
            *self.staged() = Some((self.closed.len(), value));
        } else {
            self.closed.push(value);
        }
    }

    fn staged(&self) -> std::sync::MutexGuard<'_, Option<(usize, T)>> {
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Drops the open day where the closed days end at or before it.
    fn drop_open_from(&self, day: usize) {
        let mut staged = self.staged();
        if staged.is_some_and(|(open, _)| open >= day) {
            *staged = None;
        }
    }
}

impl<T: PcoVecValue> AnyVec for DayVec<T> {
    fn version(&self) -> Version {
        self.closed.version()
    }

    fn name(&self) -> &str {
        self.closed.name()
    }

    fn len(&self) -> usize {
        self.closed.len()
    }

    fn is_mutable(&self) -> bool {
        self.closed.is_mutable()
    }

    fn region_names(&self) -> Vec<String> {
        self.closed.region_names()
    }

    vecdb::any_vec_type_methods!(Day1, T);
}

impl<T: PcoVecValue> TypedVec for DayVec<T> {
    type I = Day1;
    type T = T;
}

impl<T: PcoVecValue> AnyStoredVec for DayVec<T> {
    fn db_path(&self) -> PathBuf {
        self.closed.db_path()
    }

    fn region(&self) -> &Region {
        self.closed.region()
    }

    fn header(&self) -> &Header {
        self.closed.header()
    }

    fn mut_header(&mut self) -> &mut Header {
        self.closed.mut_header()
    }

    fn saved_stamped_changes(&self) -> u16 {
        self.closed.saved_stamped_changes()
    }

    fn write(&mut self) -> vecdb::Result<bool> {
        self.closed.write()
    }

    fn db(&self) -> Database {
        self.closed.db()
    }

    fn real_stored_len(&self) -> usize {
        self.closed.real_stored_len()
    }

    fn stored_len(&self) -> usize {
        self.closed.stored_len()
    }

    fn any_save_changes(&self, stamp: Stamp) -> vecdb::Result<()> {
        self.closed.any_save_changes(stamp)
    }

    fn any_write_checkpoint(&mut self, stamp: Stamp) -> vecdb::Result<()> {
        self.closed.any_write_checkpoint(stamp)
    }

    fn any_remove_changes_above(&self, stamp: Stamp) -> vecdb::Result<()> {
        self.closed.any_remove_changes_above(stamp)
    }

    fn serialize_changes(&self) -> vecdb::Result<Vec<u8>> {
        self.closed.serialize_changes()
    }

    fn remove(self) -> vecdb::Result<()> {
        self.closed.remove()
    }

    fn any_truncate_if_needed_at(&mut self, index: usize) -> vecdb::Result<()> {
        self.truncate_if_needed_at(index)
    }

    fn any_reset(&mut self) -> vecdb::Result<()> {
        self.reset()
    }
}

impl<T: PcoVecValue> WritableVec<Day1, T> for DayVec<T> {
    /// A closed day.
    #[inline]
    fn push(&mut self, value: T) {
        self.closed.push(value);
    }

    #[inline]
    fn pushed(&self) -> &[T] {
        self.closed.pushed()
    }

    fn truncate_if_needed_at(&mut self, index: usize) -> vecdb::Result<()> {
        self.drop_open_from(index);
        self.closed.truncate_if_needed_at(index)
    }

    fn reset(&mut self) -> vecdb::Result<()> {
        self.drop_open_from(0);
        self.closed.reset()
    }

    fn reset_unsaved(&mut self) {
        self.closed.reset_unsaved();
    }

    fn is_dirty(&self) -> bool {
        self.closed.is_dirty()
    }

    fn rollback(&mut self) -> vecdb::Result<()> {
        self.closed.rollback()
    }

    fn find_rollback_files(&self) -> vecdb::Result<BTreeMap<Stamp, PathBuf>> {
        self.closed.find_rollback_files()
    }

    fn save_rollback_state(&mut self) {
        self.closed.save_rollback_state();
    }
}

/// The writer reads the closed days alone.
impl<T: PcoVecValue> ReadableVec<Day1, T> for DayVec<T> {
    #[inline]
    fn cursor_chunk_size(&self) -> usize {
        self.closed.cursor_chunk_size()
    }

    #[inline]
    fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<T>) {
        self.closed.read_into_at(from, to, buf);
    }

    fn for_each_chunk_at(&self, from: usize, to: usize, f: &mut dyn FnMut(usize, &[T])) {
        self.closed.for_each_chunk_at(from, to, f);
    }

    fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(T)) {
        self.closed.for_each_range_dyn_at(from, to, f);
    }

    #[inline]
    fn try_fold_range_at<B, E, F: FnMut(B, T) -> std::result::Result<B, E>>(
        &self,
        from: usize,
        to: usize,
        init: B,
        f: F,
    ) -> std::result::Result<B, E> {
        self.closed.try_fold_range_at(from, to, init, f)
    }

    #[inline]
    fn collect_one_at(&self, index: usize) -> Option<T> {
        self.closed.collect_one_at(index)
    }

    #[inline]
    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<T>) {
        self.closed.read_sorted_into_at(indices, out);
    }
}

impl<T: PcoVecValue> ReadableCloneableVec<Day1, T> for DayVec<T> {
    fn read_only_boxed_clone(&self) -> ReadableBoxedVec<Day1, T> {
        StoredVec::read_only_clone(self).into_read_only_boxed()
    }
}

impl<T: PcoVecValue> StoredVec for DayVec<T> {
    type ReadOnly = DayVecReader<T>;

    fn read_only_clone(&self) -> DayVecReader<T> {
        DayVecReader {
            closed: StoredVec::read_only_clone(&self.closed),
            slot: self.slot,
        }
    }
}

/// Reads a [`DayVec`] as the publication this thread's [`vecdb::ReadScope`] pins: its closed
/// days, then its open day. Outside a scope, the closed days alone.
#[derive(Clone)]
pub struct DayVecReader<T: PcoVecValue> {
    closed: <Closed<T> as StoredVec>::ReadOnly,
    slot: usize,
}

impl<T: PcoVecValue> DayVecReader<T> {
    /// What this read sees: the closed days below the first value, then the open day's value
    /// where its publication has one. A lowered publication (a rollback rewriting the days past
    /// its tip's) has none and shows the days before its tip's.
    fn view(&self) -> (usize, Option<T>) {
        let closed = self.closed.len();
        // Copied out of the scope's borrow before any read.
        let (bound, open) = read_scope(self.index_type_name(), |bound, snapshot| {
            (bound, snapshot.map(|snapshot| self.open_day(snapshot, bound)))
        });
        match (bound, open) {
            (None, _) => (closed, None),
            (Some(0), _) => (0, None),
            (Some(bound), Some(Some((day, value)))) if day < bound => {
                debug_assert!(day <= closed, "{}: open day {day} past the closed days", self.name());
                (day.min(closed), Some(value))
            }
            (Some(bound), _) => (closed.min(bound - 1), None),
        }
    }

    /// This vector's open day in a publication whose day bound is `bound`: one for each available
    /// series (a bound above 0), its tip's day.
    fn open_day(&self, snapshot: &ReadSnapshot, bound: Option<usize>) -> Option<(usize, T)> {
        let open = snapshot
            .downcast_ref::<OpenDays>()
            .and_then(|days| days.0.get(self.slot)?.as_ref())
            .and_then(|open| open.downcast_ref::<(usize, T)>())
            .copied();
        debug_assert!(
            bound.is_none_or(|bound| bound == 0 || open.is_some_and(|(day, _)| day + 1 == bound)),
            "{}: the publication's open day {:?} isn't its tip's day {bound:?}",
            self.name(),
            open.map(|(day, _)| day),
        );
        open
    }
}

impl<T: PcoVecValue> AnyVec for DayVecReader<T> {
    fn version(&self) -> Version {
        self.closed.version()
    }

    fn name(&self) -> &str {
        self.closed.name()
    }

    fn len(&self) -> usize {
        let (closed, open) = self.view();
        closed + usize::from(open.is_some())
    }

    /// Closed days never change, and no settled range reaches the open day.
    fn is_mutable(&self) -> bool {
        self.closed.is_mutable()
    }

    fn region_names(&self) -> Vec<String> {
        self.closed.region_names()
    }

    vecdb::any_vec_type_methods!(Day1, T);
}

impl<T: PcoVecValue> TypedVec for DayVecReader<T> {
    type I = Day1;
    type T = T;
}

/// Each read takes `[from, to)` of the closed days, then the open day where it reaches it.
/// `read_cached_into_at` keeps its default: a cache of the closed vector doesn't know a pin's open
/// day.
impl<T: PcoVecValue> ReadableVec<Day1, T> for DayVecReader<T> {
    #[inline]
    fn cursor_chunk_size(&self) -> usize {
        self.closed.cursor_chunk_size()
    }

    fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<T>) {
        let (closed, open) = self.view();
        self.closed.read_into_at(from, to.min(closed), buf);
        if let Some(open) = open
            && from <= closed
            && to > closed
        {
            buf.push(open);
        }
    }

    fn for_each_chunk_at(&self, from: usize, to: usize, f: &mut dyn FnMut(usize, &[T])) {
        let (closed, open) = self.view();
        self.closed.for_each_chunk_at(from, to.min(closed), f);
        if let Some(open) = open
            && from <= closed
            && to > closed
        {
            f(closed, &[open]);
        }
    }

    fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(T)) {
        let (closed, open) = self.view();
        self.closed.for_each_range_dyn_at(from, to.min(closed), f);
        if let Some(open) = open
            && from <= closed
            && to > closed
        {
            f(open);
        }
    }

    #[inline]
    fn try_fold_range_at<B, E, F: FnMut(B, T) -> std::result::Result<B, E>>(
        &self,
        from: usize,
        to: usize,
        init: B,
        mut f: F,
    ) -> std::result::Result<B, E> {
        let (closed, open) = self.view();
        let acc = self.closed.try_fold_range_at(from, to.min(closed), init, &mut f)?;
        match open {
            Some(open) if from <= closed && to > closed => f(acc, open),
            _ => Ok(acc),
        }
    }

    fn collect_one_at(&self, index: usize) -> Option<T> {
        let (closed, open) = self.view();
        if index < closed {
            self.closed.collect_one_at(index)
        } else {
            open.filter(|_| index == closed)
        }
    }

    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<T>) {
        let (closed, open) = self.view();
        let below = indices.partition_point(|&index| index < closed);
        self.closed.read_sorted_into_at(&indices[..below], out);
        // The output stops at the first index past the rows.
        if let Some(open) = open {
            out.extend(indices[below..].iter().map_while(|&index| (index == closed).then_some(open)));
        }
    }
}

bitview_traversable::leaf!(stored [T] DayVec<T> where
    T: PcoVecValue + Formattable + Serialize + JsonSchema,
);

bitview_traversable::leaf!([T] DayVecReader<T> where
    T: PcoVecValue + Formattable + Serialize + JsonSchema,
);
