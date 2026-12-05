use std::{ffi::OsString, fs, io, path::Path};

use bitcoin::hashes::Hash;

use brk_error::{Error, Result};
use brk_exit::Exit;
use brk_store::{ByteStore, open_database};
use brk_types::{BlockHash, Height, Version};
use rustc_hash::FxHashSet;
use tracing::warn;

use super::{Audit, Difference, Summary};

/// The daemon's sole audit writer, outside chain checkpoint and rollback ownership.
pub struct AuditStore {
    records: ByteStore<33>,
    exit: Exit,
    /// The import folder's entries that could not be removed: warned about once, then left alone
    /// until a restart.
    stuck: FxHashSet<OsString>,
    /// Whether the last import failed, so a failure that lasts is warned about once.
    failing: bool,
}

#[derive(Clone)]
pub struct AuditReader(ByteStore<33>);

/// A block's record: its summary, then its summary and difference as stored.
type Pair = (Summary, Vec<u8>, Vec<u8>);

/// The most files one import takes: a backlog (a wiped server's year, about 50,000) drains over
/// idle ticks in writes of a few tens of milliseconds each, rather than in one long one.
const IMPORT_BATCH: usize = 256;

fn key(kind: u8, hash: BlockHash) -> [u8; 33] {
    let mut key = [kind; 33];
    key[1..].copy_from_slice(&*hash);
    key
}

impl AuditStore {
    pub fn open(path: &Path, exit: &Exit) -> Result<Self> {
        exit.park_if_shutting_down();
        let _guard = exit.lock();
        let records = ByteStore::import(&open_database(path)?, path, "audits", Version::ONE)?;
        Ok(Self { records, exit: exit.clone(), stuck: FxHashSet::default(), failing: false })
    }

    pub fn reader(&self) -> AuditReader { AuditReader(self.records.clone()) }

    /// Whether the audit was new: a block's first committed record stays.
    pub fn commit(&mut self, audit: &Audit) -> Result<bool> {
        let pair = (audit.summary, audit.summary.encode(), audit.difference.encode());
        Ok(!self.commit_pairs(vec![pair])?.is_empty())
    }

    /// Commits up to `IMPORT_BATCH` of the records waiting in `dir`, then removes their files.
    /// Each file is named by its block's hash and holds that block's record
    /// ([`AuditReader::record`]'s bytes); it is taken if it decodes, `on_chain` holds for the
    /// height it names, and no record of that block is held, so a block's first record stays. A
    /// name starting with `.` is a file still being written, left for a later call. Returns the
    /// summaries committed; a failure is warned about here, once while it lasts.
    pub fn import(&mut self, dir: &Path, on_chain: impl Fn(Height, BlockHash) -> bool) -> Vec<Summary> {
        let imported = self.try_import(dir, on_chain);
        if let Err(error) = &imported && !self.failing {
            warn!(%error, dir = %dir.display(), "Block audits not imported");
        }
        self.failing = imported.is_err();
        imported.unwrap_or_default()
    }

    fn try_import(&mut self, dir: &Path, on_chain: impl Fn(Height, BlockHash) -> bool) -> Result<Vec<Summary>> {
        let entries = match fs::read_dir(dir) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            entries => entries?,
        };
        let (mut pairs, mut files) = (Vec::new(), Vec::new());
        for entry in entries {
            let entry = entry?;
            let name = entry.file_name();
            if name.as_encoded_bytes().starts_with(b".") || self.stuck.contains(&name) {
                continue;
            }
            let path = entry.path();
            match read_pair(&path, &name.to_string_lossy(), &on_chain) {
                Ok(pair) => pairs.push(pair),
                Err(error) => warn!(%error, path = %path.display(), "Block audit import refused"),
            }
            files.push((path, name));
            if files.len() == IMPORT_BATCH {
                break;
            }
        }
        let committed = self.commit_pairs(pairs)?;
        for (path, name) in files {
            if let Err(error) = fs::remove_file(&path) {
                warn!(%error, path = %path.display(), "Block audit import not removed: left alone until a restart");
                self.stuck.insert(name);
            }
        }
        Ok(committed)
    }

    /// Commits, in one write, each pair whose block holds no record: the first one stays. A pair
    /// is written whole, so its summary says whether it is held. Returns the summaries committed.
    fn commit_pairs(&mut self, pairs: Vec<Pair>) -> Result<Vec<Summary>> {
        if pairs.is_empty() {
            return Ok(Vec::new());
        }
        self.exit.park_if_shutting_down();
        let _guard = self.exit.lock();
        let mut new = Vec::with_capacity(pairs.len());
        for pair in pairs {
            if self.records.get(&key(0, pair.0.hash))?.is_none() {
                new.push(pair);
            }
        }
        if new.is_empty() {
            return Ok(Vec::new());
        }
        // The store takes keys in order: every summary, then every difference, each by hash.
        new.sort_unstable_by_key(|(summary, ..)| *summary.hash);
        let (committed, (summaries, differences)): (Vec<_>, (Vec<_>, Vec<_>)) = new.into_iter()
            .map(|(summary, encoded, difference)| (summary, ((key(0, summary.hash), encoded), (key(1, summary.hash), difference))))
            .unzip();
        self.records.ingest(summaries.into_iter().chain(differences))?;
        Ok(committed)
    }
}

/// The record in file `path`, named `name`: one of this chain's blocks, named by its hash as
/// written in hex (lowercase, so each block has one name).
fn read_pair(path: &Path, name: &str, on_chain: impl Fn(Height, BlockHash) -> bool) -> Result<Pair> {
    let hash = BlockHash::try_from(name).ok().filter(|hash| hash.to_string() == name)
        .ok_or(Error::InvalidData("not named by a block hash"))?;
    let record = fs::read(path)?;
    let (summary, difference) = split_record(&record)?;
    let decoded = Summary::decode(hash, summary)?;
    Difference::decode(difference)?;
    if !on_chain(decoded.height, hash) {
        return Err(Error::InvalidData("not this chain's block at the height it names"));
    }
    Ok((decoded, summary.to_vec(), difference.to_vec()))
}

/// A record's summary and difference ([`AuditReader::record`]'s framing).
fn split_record(record: &[u8]) -> Result<(&[u8], &[u8])> {
    fn part(bytes: &[u8]) -> Option<(&[u8], &[u8])> {
        let (length, rest) = bytes.split_first_chunk::<4>()?;
        rest.split_at_checked(u32::from_be_bytes(*length) as usize)
    }
    let invalid = || Error::InvalidData("malformed audit record");
    let (summary, rest) = part(record).ok_or_else(invalid)?;
    let (difference, rest) = part(rest).ok_or_else(invalid)?;
    if !rest.is_empty() {
        return Err(invalid());
    }
    Ok((summary, difference))
}

impl AuditReader {
    /// Block `hash`'s pair as committed, each record after its length as a big-endian `u32`:
    /// what [`AuditStore::import`] takes.
    pub fn record(&self, hash: BlockHash) -> Result<Option<Vec<u8>>> {
        let (Some(summary), Some(difference)) = (self.0.get(&key(0, hash))?, self.0.get(&key(1, hash))?) else {
            return Ok(None);
        };
        let mut record = Vec::with_capacity(8 + summary.len() + difference.len());
        for part in [&summary, &difference] {
            record.extend((part.len() as u32).to_be_bytes());
            record.extend_from_slice(&part[..]);
        }
        Ok(Some(record))
    }

    pub fn summary(&self, hash: BlockHash) -> Result<Option<Summary>> {
        self.0.get(&key(0, hash))?.map(|value| Summary::decode(hash, &value)).transpose()
    }

    pub fn difference(&self, hash: BlockHash) -> Result<Option<Difference>> {
        self.0.get(&key(1, hash))?.map(|value| Difference::decode(&value)).transpose()
    }

    /// Startup reads just summaries; permanent hash reads do not depend on this scan.
    pub fn summaries(&self) -> impl Iterator<Item = Result<Summary>> + use<> {
        self.0.prefix(&[0]).map(|row| {
            let (key, value) = row?;
            Summary::decode(bitcoin::BlockHash::from_byte_array(key[1..].try_into().unwrap()).into(), &value)
        })
    }
}
