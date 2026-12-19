use crate::{
    State,
    snapshot::{self, HEADER, MAX_RECORD, PAGE, PAGE_BYTES, PAGED, Snapshot},
    util::{atomic_write, invalid},
};
use brk_exit::Exit;
use std::{
    fs::{self, File, OpenOptions},
    io::{Error, ErrorKind, Result, Write},
    mem,
    os::unix::fs::FileExt,
    path::{Path, PathBuf},
};
/// The index of snapshots packed at `snapshot::PACKED_LEVEL`.
const MAGIC: &[u8; 8] = b"STAPAGE5";
const INDEX_HEADER: usize = 9;
const ROW: usize = 12;
const TIP: &str = "tip";
const PREV: &str = "prev";
const NEXT: &str = "tip.next";
/// Tip page files are `tips.<generation>`.
const PAGES: &str = "tips.";
/// A tip's page file grows to this many times its live pages before the next tip starts a fresh one.
const GARBAGE: u64 = 4;

/// A published tip: its directory and the page file it points into, opened together.
struct Tip {
    header: [u8; HEADER],
    dir: File,
    pages: File,
    len: usize,
}
impl Tip {
    fn open(path: &Path, name: &str, writable: bool) -> Result<Option<Self>> {
        let dir = match File::open(path.join(name)) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            dir => dir?,
        };
        let mut header = [0; HEADER];
        dir.read_exact_at(&mut header, 0)?;
        if &header[..8] != PAGED {
            return Err(invalid("unsupported snapshot tip layout; rebuild the state"));
        }
        // A writer removes page files no tip refers to: a reader racing it reads without that tip.
        let pages = OpenOptions::new()
            .read(true)
            .write(writable)
            .open(pages_path(path, snapshot::generation(&header)));
        let pages = match pages {
            Err(error) if error.kind() == ErrorKind::NotFound => None,
            pages => Some(pages?),
        };
        let Some(pages) = pages else {
            if writable {
                fs::remove_file(path.join(name))?;
            }
            return Ok(None);
        };
        let len = snapshot::len(&header)?;
        Ok(Some(Self {
            header,
            dir,
            pages,
            len,
        }))
    }
    fn generation(&self) -> u64 {
        snapshot::generation(&self.header)
    }
    fn hash(&self) -> [u8; 32] {
        snapshot::hash(&self.header)
    }
    fn versions(&self) -> (u64, u64) {
        snapshot::versions(&self.header)
    }
}
fn pages_path(path: &Path, generation: u64) -> PathBuf {
    path.join(format!("{PAGES}{generation}"))
}

/// Full snapshots, published so readers never see one change. Retained snapshots are appended to
/// `data` and listed by `pages` (replaced by rename); only a rewind truncates them. The newest
/// snapshot is the `tip` and the one it replaced is `prev`, so a reader still at the previous
/// publication restores from a snapshot too. A tip is a page directory (replaced by rename) into
/// a page file of immutable slots: a tip appends only the pages it changed, and starts a fresh
/// page file once the old one is mostly garbage. Readers keep the files they opened.
pub(crate) struct Snapshots {
    path: PathBuf,
    data: File,
    writable: bool,
    entries: Vec<(usize, u64, u64)>,
    end: u64,
    tip: Option<Tip>,
    prev: Option<Tip>,
    /// The writer's next free slot in the tip's page file.
    slots: u64,
    /// The newest page file generation.
    generation: u64,
    poisoned: bool,
}
impl Snapshots {
    pub fn open(path: &Path, writable: bool) -> Result<Self> {
        if writable {
            fs::create_dir_all(path)?;
        }
        let data = OpenOptions::new()
            .create(writable)
            .truncate(false)
            .read(true)
            .write(writable)
            .open(path.join("data"))?;
        if writable {
            data.try_lock().map_err(Error::other)?;
        }
        let pages_path = path.join("pages");
        let mut bytes = fs::read(&pages_path).or_else(|error| match error.kind() {
            ErrorKind::NotFound if writable => Ok(Vec::new()),
            _ => Err(error),
        })?;
        // Snapshots packed at PCO level 3 are dropped like a new store's: the length check below
        // truncates `data`, and the next advance lays them out again at the current level.
        let level_3 = bytes.starts_with(b"STAPAGE4");
        if writable && (bytes.is_empty() || level_3) {
            if !level_3 && data.metadata()?.len() != 0 {
                return Err(invalid("missing snapshot page index"));
            }
            bytes = [MAGIC.as_slice(), &[0]].concat();
            atomic_write(&pages_path, &bytes)?;
        }
        if bytes.len() < INDEX_HEADER
            || bytes.len() as u64 > MAX_RECORD
            || !(bytes.len() - INDEX_HEADER).is_multiple_of(ROW)
        {
            return Err(invalid("invalid snapshot page index length"));
        }
        if &bytes[..8] != MAGIC {
            return Err(invalid("unsupported snapshot page index"));
        }
        // Whether any snapshot is retained; older layouts also kept the tip in `data`, so fail.
        if bytes[8] != u8::from(bytes.len() > INDEX_HEADER) {
            return Err(invalid("unsupported snapshot page index layout; rebuild the state"));
        }
        let mut entries: Vec<(usize, u64, u64)> =
            Vec::with_capacity((bytes.len() - INDEX_HEADER) / ROW);
        let mut end = 0;
        for row in bytes[INDEX_HEADER..].as_chunks::<ROW>().0 {
            let h = u32::from_le_bytes(row[..4].try_into().unwrap()) as usize;
            let next = u64::from_le_bytes(row[4..].try_into().unwrap());
            if h > 100_000_000
                || entries.last().is_some_and(|&(prev, _, _)| prev >= h)
                || next < end
                || !(72..=MAX_RECORD).contains(&(next - end))
            {
                return Err(invalid("invalid snapshot page entry"));
            }
            entries.push((h, end, next - end));
            end = next;
        }
        // A reader may see snapshots appended after its index, or a rewind's truncation of
        // entries its index still lists (rewinds shorten the index first); a writer drops both.
        let len = data.metadata()?.len();
        if end > len {
            if writable {
                return Err(invalid("snapshot page index exceeds data"));
            }
            while entries.last().is_some_and(|&(_, at, n)| at + n > len) {
                entries.pop();
            }
            end = entries.last().map_or(0, |&(_, at, n)| at + n);
        }
        let tip = Tip::open(path, TIP, writable)?;
        let prev = Tip::open(path, PREV, writable)?;
        let this = Self {
            path: path.to_owned(),
            data,
            writable,
            entries,
            end,
            slots: match &tip {
                Some(tip) => tip.pages.metadata()?.len().div_ceil(PAGE_BYTES),
                None => 0,
            },
            generation: tip
                .iter()
                .chain(&prev)
                .map(Tip::generation)
                .max()
                .unwrap_or(0),
            tip,
            prev,
            poisoned: false,
        };
        if writable {
            if len != end {
                this.data.set_len(end)?;
                atomic_write(&pages_path, &this.index())?;
            }
            remove_if_exists(&path.join(NEXT))?;
            this.remove_unused_pages()?;
        }
        Ok(this)
    }
    fn index(&self) -> Vec<u8> {
        let mut index = Vec::with_capacity(INDEX_HEADER + self.entries.len() * ROW);
        index.extend_from_slice(MAGIC);
        index.push(u8::from(!self.entries.is_empty()));
        for &(h, at, n) in &self.entries {
            index.extend_from_slice(&(h as u32).to_le_bytes());
            index.extend_from_slice(&(at + n).to_le_bytes());
        }
        index
    }
    fn healthy(&self) -> Result<()> {
        if self.poisoned {
            Err(invalid(
                "snapshot update did not finish; reopen before reuse",
            ))
        } else {
            Ok(())
        }
    }
    /// Runs one write; a failure leaves the files mid-update, so later use must reopen.
    fn write(&mut self, f: impl FnOnce(&mut Self) -> Result<()>) -> Result<()> {
        debug_assert!(self.writable);
        debug_assert!(Exit::is_locked(), "snapshot write outside the exit lock");
        self.healthy()?;
        let result = f(self);
        self.poisoned = result.is_err();
        result
    }
    fn read(&self, entry: (usize, u64, u64), versions: (u64, u64)) -> Result<Option<Snapshot>> {
        self.healthy()?;
        let (h, at, n) = entry;
        let snapshot = Snapshot::open_packed(&self.data, at, n as usize, versions)?;
        if snapshot.as_ref().is_some_and(|s| s.len != h) {
            return Err(invalid("snapshot page height mismatch"));
        }
        Ok(snapshot)
    }
    /// The newest snapshot: a tip, or the last retained snapshot.
    pub fn latest(&self, versions: (u64, u64)) -> Result<Option<Snapshot>> {
        let tip = self.tips(versions)?.into_iter().next();
        let retained = self
            .entries
            .last()
            .map_or(Ok(None), |&e| self.read(e, versions))?;
        Ok(match (tip, retained) {
            (Some(tip), Some(retained)) if retained.len > tip.len => Some(retained),
            (tip, retained) => tip.or(retained),
        })
    }
    /// The tip snapshots of these versions, newest first.
    pub fn tips(&self, versions: (u64, u64)) -> Result<Vec<Snapshot>> {
        self.healthy()?;
        let mut tips = Vec::with_capacity(2);
        for tip in self.tip.iter().chain(&self.prev) {
            tips.extend(Snapshot::open_paged(
                tip.header, &tip.dir, &tip.pages, versions,
            )?);
        }
        tips.sort_unstable_by_key(|tip| std::cmp::Reverse(tip.len));
        Ok(tips)
    }
    /// The retained snapshots past `after` through `end`, newest first, chosen by indexed height
    /// before any is opened.
    pub fn between(
        &self,
        after: usize,
        end: usize,
        versions: (u64, u64),
    ) -> impl DoubleEndedIterator<Item = Result<Option<Snapshot>>> + '_ {
        debug_assert!(after <= end);
        let to = self.entries.partition_point(|&(h, _, _)| h <= end);
        let from = self.entries.partition_point(|&(h, _, _)| h <= after);
        self.entries[from..to]
            .iter()
            .rev()
            .map(move |&e| self.read(e, versions))
    }
    /// Where the retained snapshots through `len` stop being one at each multiple of `interval`:
    /// `len` when none is missing, else the last of the run from the first.
    pub fn laid_out_through(&self, interval: usize, len: usize) -> usize {
        let through = self.entries.partition_point(|&(h, _, _)| h <= len);
        let laid = (self.entries[..through].iter())
            .zip(1..)
            .take_while(|&(&(h, _, _), k)| h == k * interval)
            .count();
        if laid == len / interval { len } else { laid * interval }
    }
    #[cfg(test)]
    pub(crate) fn heights(&self) -> Vec<usize> {
        self.entries.iter().map(|&(h, _, _)| h).collect()
    }
    /// Drops every snapshot past `start`: after a rewind they describe a replaced chain.
    pub fn truncate(&mut self, start: usize) -> Result<()> {
        self.write(|this| {
            let count = this.entries.partition_point(|&(h, _, _)| h <= start);
            if count < this.entries.len() {
                this.entries.truncate(count);
                this.end = this.entries.last().map_or(0, |&(_, at, n)| at + n);
                // Readers open the index before the data: shorten it before the data.
                atomic_write(&this.path.join("pages"), &this.index())?;
                this.data.set_len(this.end)?;
            }
            for (name, tip) in [(TIP, &mut this.tip), (PREV, &mut this.prev)] {
                if tip.as_ref().is_some_and(|tip| tip.len > start) {
                    fs::remove_file(this.path.join(name))?;
                    *tip = None;
                }
            }
            Ok(())
        })
    }
    /// Appends `state` as a retained snapshot, unless one at its height already is.
    pub fn retain(&mut self, state: &State, versions: (u64, u64)) -> Result<()> {
        self.write(|this| {
            match this.entries.last() {
                Some(&(h, _, _)) if h == state.len() => return Ok(()),
                last => debug_assert!(last.is_none_or(|&(h, _, _)| h < state.len())),
            }
            let n = snapshot::write_packed(&this.data, this.end, state, versions)?;
            this.entries.push((state.len(), this.end, n));
            this.end += n;
            atomic_write(&this.path.join("pages"), &this.index())
        })
    }
    /// Publishes `state` as the tip. `changed` flags the pages that differ from the state at
    /// `from` (its length and hash): when that is the tip, only those pages are appended.
    pub fn publish(
        &mut self,
        state: &State,
        versions: (u64, u64),
        from: (usize, [u8; 32]),
        changed: &[bool],
    ) -> Result<()> {
        debug_assert_eq!(changed.len(), state.len().div_ceil(PAGE));
        self.write(|this| {
            let count = changed.len() as u64;
            let appended = changed.iter().filter(|&&c| c).count() as u64;
            let base = this.tip.as_ref().filter(|tip| {
                (tip.len, tip.hash(), tip.versions()) == (from.0, from.1, versions)
                    && this.slots + appended <= GARBAGE * count
            });
            let (generation, file, slots) = if let Some(tip) = base {
                let mut slots = snapshot::read_slots(&tip.dir, tip.len)?;
                slots.resize(changed.len(), 0);
                // Changed pages land in consecutive fresh slots: one write.
                let mut buffer = Vec::with_capacity(appended as usize * PAGE);
                let mut next = this.slots;
                for (page, slot) in slots.iter_mut().enumerate().filter(|(p, _)| changed[*p]) {
                    *slot = next as u32;
                    next += 1;
                    let start = page * PAGE;
                    let end = state.len().min(start + PAGE);
                    buffer.extend(state.amounts_in(start..end));
                }
                snapshot::write_amounts(&tip.pages, this.slots * PAGE_BYTES, &buffer)?;
                this.slots = next;
                (tip.generation(), tip.pages.try_clone()?, slots)
            } else {
                this.generation += 1;
                let file = OpenOptions::new()
                    .create_new(true)
                    .read(true)
                    .write(true)
                    .open(pages_path(&this.path, this.generation))?;
                // Write in bounded chunks so compaction never allocates a full AoS copy of `state`.
                const CHUNK: usize = PAGE * 64;
                let mut buffer = Vec::with_capacity(state.len().min(CHUNK));
                for start in (0..state.len()).step_by(CHUNK) {
                    let end = state.len().min(start + CHUNK);
                    buffer.clear();
                    buffer.extend(state.amounts_in(start..end));
                    snapshot::write_amounts(&file, (start / PAGE) as u64 * PAGE_BYTES, &buffer)?;
                }
                this.slots = count;
                (this.generation, file, (0..count as u32).collect())
            };
            let fresh = base.is_none();
            let header = snapshot::header(PAGED, state, versions, generation);
            let mut bytes = Vec::with_capacity(HEADER + slots.len() * 4);
            bytes.extend_from_slice(&header);
            slots
                .iter()
                .for_each(|slot| bytes.extend_from_slice(&slot.to_le_bytes()));
            let next = this.path.join(NEXT);
            let mut dir = OpenOptions::new()
                .create(true)
                .truncate(true)
                .read(true)
                .write(true)
                .open(&next)?;
            dir.write_all(&bytes)?;
            // The `prev` this replaces may have been the last to point into its page file.
            let mut displaced = None;
            if this.tip.is_some() {
                fs::rename(this.path.join(TIP), this.path.join(PREV))?;
                displaced = mem::replace(&mut this.prev, this.tip.take()).map(|p| p.generation());
            }
            fs::rename(next, this.path.join(TIP))?;
            this.tip = Some(Tip {
                header,
                dir,
                pages: file,
                len: state.len(),
            });
            if fresh || displaced.is_some_and(|g| !this.uses(g)) {
                this.remove_unused_pages()?;
            }
            Ok(())
        })
    }
    /// Whether the tip or `prev` points into page file `generation`.
    fn uses(&self, generation: u64) -> bool {
        [&self.tip, &self.prev]
            .into_iter()
            .flatten()
            .any(|tip| tip.generation() == generation)
    }
    /// Removes the page files neither the tip nor `prev` points into.
    fn remove_unused_pages(&self) -> Result<()> {
        for entry in fs::read_dir(&self.path)? {
            let entry = entry?;
            let generation = entry
                .file_name()
                .to_str()
                .and_then(|name| name.strip_prefix(PAGES)?.parse::<u64>().ok());
            if generation.is_some_and(|g| !self.uses(g)) {
                fs::remove_file(entry.path())?;
            }
        }
        Ok(())
    }
}
fn remove_if_exists(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}
