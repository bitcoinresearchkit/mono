use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom, Write},
    path::Path,
    time::Instant,
};

use bitview_primitives::{
    AddrTypeId, ByAddrType, ExtendedEmptyAddressIndex, FundedAddressIndex, TypeIndex,
};
use brk_error::Result;
use brk_types::{OutputType, Sats, TxIndex};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use tempfile::tempfile_in;
use tracing::info;
use vecdb::{OverflowVecValue, set_page_cache};

use crate::{
    addr::{
        AddrReceiveStatus, AddrStateVecs, AddressState, DecodedAddrState, EmptyAddressData,
        FundedAddressData, FundedAddressDataCompact, SHARDS, shard_of,
    },
    block::{Received, TxIndexes},
};

use super::lookup::{AddrStore, ExposedLookup, NONE_YET};

/// Addresses per reduction stripe (`8,388,608` -> 128 MiB accumulator, 32 MiB primary vec).
const STRIPE_BITS: u32 = 23;
const STRIPE_LEN: usize = 1 << STRIPE_BITS;
const STRIPE_MASK: usize = STRIPE_LEN - 1;

/// Write each stripe once its accumulator reaches 256 KiB, writing the largest 16 KiB-aligned
/// prefix so `F_NOCACHE` writes stay page-aligned on APFS without read-modify-write.
const SPOOL_FLUSH_THRESHOLD: usize = 256 * 1024;
const SPOOL_ALIGN_BYTES: usize = 16 * 1024;
const SPOOL_READ_CHUNK_BYTES: usize = 2 * 1024 * 1024;
const PENDING_EMPTY_CAP: usize = 64 * 1024;
const WIDE_RECORD_BIT: u32 = 1 << 31;

const EMPTY_KEY: u32 = u32::MAX;
const INDEX_MASK: u32 = (1 << 30) - 1;
const EVER_EMPTY_BIT: u32 = 1 << 30;
const MULTI_TXO_BIT: u32 = 1 << 31;
const _: () = assert!(SHARDS == 8);

/// Reduce largest address types first so P2WPKH's funded tables are freed as early as possible.
const REDUCE_ORDER: [AddrTypeId; 8] = [
    AddrTypeId::P2WPKH,
    AddrTypeId::P2PKH,
    AddrTypeId::P2SH,
    AddrTypeId::P2TR,
    AddrTypeId::P2WSH,
    AddrTypeId::P2PK65,
    AddrTypeId::P2PK33,
    AddrTypeId::P2A,
];

#[inline(always)]
fn zero_compact() -> FundedAddressDataCompact {
    FundedAddressDataCompact::new(0, 0, 0, 0, 0, 0, 0).expect("zero compact record fits")
}

fn spool_io_err(id: AddrTypeId, stripe: usize, op: &str, err: io::Error) -> io::Error {
    io::Error::new(
        err.kind(),
        format!(
            "bulk address spool {:?} stripe {stripe} {op}: {err}",
            id.output_type()
        ),
    )
}

#[inline]
fn encode_empty_record(type_index: TypeIndex, empty: &EmptyAddressData, out: &mut Vec<u8>) {
    let local = (usize::from(type_index) & STRIPE_MASK) as u32;
    if let Some(inline) = AddressState::from_empty(empty) {
        let mut rec = [0u8; 8];
        rec[..4].copy_from_slice(&local.to_le_bytes());
        rec[4..8].copy_from_slice(&inline.raw().to_le_bytes());
        out.extend_from_slice(&rec);
    } else {
        let mut rec = [0u8; 20];
        rec[..4].copy_from_slice(&(local | WIDE_RECORD_BIT).to_le_bytes());
        rec[4..8].copy_from_slice(&empty.tx_count.to_le_bytes());
        rec[8..12].copy_from_slice(&empty.funded_txo_count.to_le_bytes());
        rec[12..20].copy_from_slice(&u64::from(empty.transferred).to_le_bytes());
        out.extend_from_slice(&rec);
    }
}

/// Compact SoA open-addressed hash table holding currently funded addresses for one
/// `(shard, output_type)` lane during from-zero catch-up.
///
/// Key bits `0..30` hold `TypeIndex`, bit `30` holds `was_ever_empty`, bit `31` holds
/// `was_multi_txo`. Values store current-cycle deltas in 32 bytes (with a tiny overflow sidecar
/// for whale addresses). Starting capacities are staggered across the 8 shards within `[48..72)`
/// (one full 1.5× growth band) so the 8 shards of a type never rehash in the same batch.
struct FundedTable {
    keys: Vec<u32>,
    vals: Vec<FundedAddressDataCompact>,
    overflow: Vec<FundedAddressData>,
    overflow_free: Vec<usize>,
    len: usize,
    init_cap: usize,
}

impl FundedTable {
    fn new(shard_idx: usize) -> Self {
        Self {
            keys: Vec::new(),
            vals: Vec::new(),
            overflow: Vec::new(),
            overflow_free: Vec::new(),
            len: 0,
            init_cap: 48 + shard_idx * 3,
        }
    }

    #[inline(always)]
    fn slot_of(index: u32, cap: usize) -> usize {
        // Every key in a lane shares `index % SHARDS`, so shift those fixed bits out first.
        let h = (index >> 3).wrapping_mul(0x9E37_79B9);
        ((u64::from(h) * cap as u64) >> 32) as usize
    }

    fn len(&self) -> usize {
        self.len
    }

    #[inline(always)]
    fn find_slot(&self, index: u32) -> Option<usize> {
        let cap = self.keys.len();
        if cap == 0 {
            return None;
        }
        let mut slot = Self::slot_of(index, cap);
        loop {
            let key = self.keys[slot];
            if key == EMPTY_KEY {
                return None;
            }
            if (key & INDEX_MASK) == index {
                return Some(slot);
            }
            slot += 1;
            if slot == cap {
                slot = 0;
            }
        }
    }

    #[inline]
    fn ensure_capacity(&mut self) {
        let cap = self.keys.len();
        if cap != 0 && (self.len + 1) * 4 < cap * 3 {
            return;
        }
        let new_cap = if cap == 0 {
            self.init_cap
        } else {
            cap + (cap >> 1)
        };
        let mut new_keys = vec![EMPTY_KEY; new_cap];
        // Safe zero-init avoids `unsafe` `MaybeUninit` for `FundedAddressDataCompact`; after a
        // 1.5x grow at 75% load, half the value slots are copied immediately and half stay zeroed.
        let mut new_vals = vec![zero_compact(); new_cap];
        for (&key, &val) in self.keys.iter().zip(&self.vals) {
            if key == EMPTY_KEY {
                continue;
            }
            let mut slot = Self::slot_of(key & INDEX_MASK, new_cap);
            while new_keys[slot] != EMPTY_KEY {
                slot += 1;
                if slot == new_cap {
                    slot = 0;
                }
            }
            new_keys[slot] = key;
            new_vals[slot] = val;
        }
        self.keys = new_keys;
        self.vals = new_vals;
    }

    #[inline]
    fn alloc_overflow(&mut self, data: FundedAddressData) -> usize {
        if let Some(index) = self.overflow_free.pop() {
            self.overflow[index] = data;
            index
        } else {
            let index = self.overflow.len();
            self.overflow.push(data);
            index
        }
    }

    #[inline]
    fn encode_fresh(&mut self, data: &FundedAddressData) -> FundedAddressDataCompact {
        if let Some(compact) = data.to_compact() {
            compact
        } else {
            let index = self.alloc_overflow(*data);
            FundedAddressDataCompact::from_overflow_index(index)
        }
    }

    #[inline]
    fn encode_replace(
        &mut self,
        old: FundedAddressDataCompact,
        data: &FundedAddressData,
    ) -> FundedAddressDataCompact {
        match (old.overflow_index(), data.to_compact()) {
            (Some(ov), None) => {
                self.overflow[ov] = *data;
                old
            }
            (Some(ov), Some(compact)) => {
                self.overflow_free.push(ov);
                compact
            }
            (None, Some(compact)) => compact,
            (None, None) => {
                let ov = self.alloc_overflow(*data);
                FundedAddressDataCompact::from_overflow_index(ov)
            }
        }
    }

    #[inline]
    fn decode_slot(&self, slot: usize) -> FundedAddressData {
        let compact = self.vals[slot];
        match compact.overflow_index() {
            Some(ov) => self.overflow[ov],
            None => FundedAddressData::from_compact(compact),
        }
    }

    /// Returns the equal bias (`0..=2`) temporarily added to both `funded_txo_count` and
    /// `spent_txo_count` while handing a cycle-only `FundedAddressData` to per-block metrics.
    ///
    /// Why a bias capped at 2 is exact for every per-block cohort/exposure/reuse metric:
    /// - `FundedAddressData` in `BulkAddrCache` stores **current funded-cycle** values only
    ///   (`tx_count`, `received`, `sent`, `funded_txo_count`, `spent_txo_count`); lifetime totals
    ///   from earlier empty cycles live in the stripe spools until the final reduction.
    /// - Every per-block predicate reads ONLY `balance()`, `utxo_count()`, `is_funded()`,
    ///   `is_reused()` (`funded_txo_count > 1`), `has_spent()` (`spent_txo_count > 0`), and
    ///   `is_respent()` (`spent_txo_count > 1`) — never `tx_count`, `received`, `sent`, or any
    ///   count threshold above `1`.
    /// - Adding the same `bias` to both `funded_txo_count` and `spent_txo_count` leaves
    ///   `utxo_count = funded - spent` and `balance = received - sent` unchanged, while:
    ///   - `bias = 0` (never emptied): exact counts from 0;
    ///   - `bias = 1` (emptied once with 1 TXO): `has_spent() == true` (`>= 1`), `is_reused()`
    ///     becomes true on the next receive (`1 + 1 > 1`), `is_respent()` becomes true on the
    ///     next spend (`1 + 1 > 1`);
    ///   - `bias = 2` (previously had `> 1` TXO and emptied): `is_reused()`, `has_spent()`, and
    ///     `is_respent()` are all permanently `true` (`>= 2 > 1`).
    ///
    /// Any future metric reading raw lifetime `tx_count`, `received`, `sent`, or counts `>= 3`
    /// during block replay would diverge on from-zero sync; `scripts/regtest-gate.mjs` guards this
    /// invariant end to end by comparing from-zero bulk against two-leg incremental sync.
    #[inline]
    fn bias_of(key: u32) -> u32 {
        if key & MULTI_TXO_BIT != 0 {
            2
        } else if key & EVER_EMPTY_BIT != 0 {
            1
        } else {
            0
        }
    }

    #[inline]
    fn insert_new(&mut self, index: u32, ever_empty: bool, multi_txo: bool, tx_count: u32) {
        debug_assert!(index <= INDEX_MASK, "address index exceeds 30 bits");
        self.ensure_capacity();
        let cap = self.keys.len();
        let mut slot = Self::slot_of(index, cap);
        while self.keys[slot] != EMPTY_KEY {
            debug_assert_ne!(self.keys[slot] & INDEX_MASK, index);
            slot += 1;
            if slot == cap {
                slot = 0;
            }
        }
        let flags = (u32::from(ever_empty) << 30) | (u32::from(multi_txo) << 31);
        let mut data = FundedAddressData::default();
        data.tx_count = tx_count;
        let compact = self.encode_fresh(&data);
        self.keys[slot] = index | flags;
        self.vals[slot] = compact;
        self.len += 1;
    }

    #[inline]
    fn remove_slot(&mut self, slot: usize) {
        if let Some(ov) = self.vals[slot].overflow_index() {
            self.overflow_free.push(ov);
        }
        let cap = self.keys.len();
        let mut hole = slot;
        let mut cur = hole + 1;
        if cur == cap {
            cur = 0;
        }
        loop {
            let key = self.keys[cur];
            if key == EMPTY_KEY {
                self.keys[hole] = EMPTY_KEY;
                break;
            }
            let ideal = Self::slot_of(key & INDEX_MASK, cap);
            let dist_cur = if cur >= ideal {
                cur - ideal
            } else {
                cap - ideal + cur
            };
            let dist_hole = if hole >= ideal {
                hole - ideal
            } else {
                cap - ideal + hole
            };
            if dist_hole < dist_cur {
                self.keys[hole] = key;
                self.vals[hole] = self.vals[cur];
                hole = cur;
            }
            cur += 1;
            if cur == cap {
                cur = 0;
            }
        }
        self.len -= 1;
    }

    fn clear_storage(&mut self) {
        self.keys = Vec::new();
        self.vals = Vec::new();
        self.overflow = Vec::new();
        self.overflow_free = Vec::new();
        self.len = 0;
    }
}

/// Per-lane 1-bit-per-address tracker recording whether an emptied address ever had `> 1` TXO.
#[derive(Default)]
struct MultiTxoBits {
    words: Vec<u64>,
}

impl MultiTxoBits {
    fn new(total_addrs: usize) -> Self {
        let lane_addrs = total_addrs.div_ceil(SHARDS);
        Self {
            words: vec![0u64; lane_addrs.div_ceil(64)],
        }
    }

    #[inline(always)]
    fn get(&self, type_index: TypeIndex) -> bool {
        let bit = usize::from(type_index) / SHARDS;
        (self.words[bit >> 6] >> (bit & 63)) & 1 != 0
    }

    #[inline(always)]
    fn set(&mut self, type_index: TypeIndex) {
        let bit = usize::from(type_index) / SHARDS;
        self.words[bit >> 6] |= 1u64 << (bit & 63);
    }
}

/// Lifetime empty-cycle totals accumulated for one address during stripe reduction.
#[derive(Default, Clone, Copy)]
struct EmptyAcc {
    tx_count: u32,
    funded_txo_count: u32,
    transferred: u64,
}

impl EmptyAcc {
    const ZERO: Self = Self {
        tx_count: 0,
        funded_txo_count: 0,
        transferred: 0,
    };
}

struct StripeWriter {
    file: File,
    buf: Vec<u8>,
}

impl StripeWriter {
    fn new(dir: &Path) -> io::Result<Self> {
        let file = tempfile_in(dir)?;
        set_page_cache(&file, false);
        Ok(Self {
            file,
            buf: Vec::new(),
        })
    }

    fn flush_aligned(&mut self) -> io::Result<()> {
        let aligned = self.buf.len() & !(SPOOL_ALIGN_BYTES - 1);
        if aligned > 0 {
            self.file.write_all(&self.buf[..aligned])?;
            let rem = self.buf.len() - aligned;
            self.buf.copy_within(aligned.., 0);
            self.buf.truncate(rem);
            self.buf.shrink_to(SPOOL_FLUSH_THRESHOLD);
        }
        Ok(())
    }
}

/// One unlinked temporary file per reduction stripe (~191 FDs on mainnet; `RLIMIT_NOFILE` is
/// raised to 15,000 at startup). Written in parallel in >=256 KiB page-aligned `F_NOCACHE` chunks
/// so APFS avoids polluting the page cache or doing partial-page read-backs; re-enables page
/// caching before streaming each stripe in 2 MiB slice-parsed chunks, then drops the unlinked
/// descriptor immediately.
struct StripeSpools {
    writers: Vec<Option<StripeWriter>>,
}

impl StripeSpools {
    fn new(dir: &Path, total_stripes: usize) -> Result<Self> {
        let mut writers = Vec::with_capacity(total_stripes);
        for stripe in 0..total_stripes {
            let file = StripeWriter::new(dir).map_err(|err| {
                io::Error::new(
                    err.kind(),
                    format!("create bulk address spool {stripe} in {}: {err}", dir.display()),
                )
            })?;
            writers.push(Some(file));
        }
        Ok(Self { writers })
    }

    /// Flushes any remaining tail bytes to disk, streams every record in `stripe_id` into `acc`
    /// using 2 MiB slice reads, and drops the unlinked tempfile immediately.
    fn consume_stripe(
        &mut self,
        id: AddrTypeId,
        local_stripe: usize,
        stripe_id: usize,
        acc: &mut [EmptyAcc],
        read_buf: &mut [u8],
    ) -> io::Result<()> {
        let mut writer = self.writers[stripe_id]
            .take()
            .expect("stripe spool already consumed");
        if !writer.buf.is_empty() {
            writer
                .file
                .write_all(&writer.buf)
                .map_err(|e| spool_io_err(id, local_stripe, "tail write", e))?;
            writer.buf = Vec::new();
        }
        let len = writer
            .file
            .stream_position()
            .map_err(|e| spool_io_err(id, local_stripe, "stat", e))?;
        if len == 0 {
            return Ok(());
        }
        set_page_cache(&writer.file, true);
        writer
            .file
            .seek(SeekFrom::Start(0))
            .map_err(|e| spool_io_err(id, local_stripe, "seek", e))?;

        let mut carry = 0usize;
        loop {
            let n = writer
                .file
                .read(&mut read_buf[carry..])
                .map_err(|e| spool_io_err(id, local_stripe, "read", e))?;
            if n == 0 {
                if carry != 0 {
                    return Err(io::Error::new(
                        io::ErrorKind::InvalidData,
                        format!(
                            "bulk address spool {:?} stripe {local_stripe} truncated ({carry} trailing bytes)",
                            id.output_type()
                        ),
                    ));
                }
                break;
            }
            let filled = carry + n;
            let consumed = fold_encoded_records(&read_buf[..filled], acc);
            carry = filled - consumed;
            if carry > 0 {
                read_buf.copy_within(consumed..filled, 0);
            }
        }
        Ok(())
    }
}

/// Parses every complete 8- or 20-byte record in `bytes` directly into `acc`, returning the number
/// of bytes consumed (any trailing partial record `< 20` bytes is left for the next chunk).
#[inline]
fn fold_encoded_records(bytes: &[u8], acc: &mut [EmptyAcc]) -> usize {
    let mut pos = 0usize;
    let len = bytes.len();
    while pos + 4 <= len {
        let w0 = u32::from_le_bytes(bytes[pos..pos + 4].try_into().unwrap());
        let local = (w0 & !WIDE_RECORD_BIT) as usize;
        if w0 & WIDE_RECORD_BIT == 0 {
            if pos + 8 > len {
                break;
            }
            let w1 = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().unwrap());
            let DecodedAddrState::Empty(empty) = AddressState::from_raw(w1).decode() else {
                unreachable!("inline spool record must decode to Empty");
            };
            let entry = &mut acc[local];
            entry.tx_count += empty.tx_count;
            entry.funded_txo_count += empty.funded_txo_count;
            entry.transferred += u64::from(empty.transferred);
            pos += 8;
        } else {
            if pos + 20 > len {
                break;
            }
            let entry = &mut acc[local];
            entry.tx_count += u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().unwrap());
            entry.funded_txo_count +=
                u32::from_le_bytes(bytes[pos + 8..pos + 12].try_into().unwrap());
            entry.transferred += u64::from_le_bytes(bytes[pos + 12..pos + 20].try_into().unwrap());
            pos += 20;
        }
    }
    pos
}

/// From-zero bulk address state held entirely in RAM (funded addresses + 1-bit multi-TXO flags)
/// with per-lane encoded byte buffers flushed in parallel to per-stripe unlinked tempfiles.
pub(crate) struct BulkAddrCache {
    funded: [ByAddrType<FundedTable>; SHARDS],
    multi_txo: [ByAddrType<MultiTxoBits>; SHARDS],
    exposed_by: [ByAddrType<FxHashMap<TypeIndex, TxIndex>>; SHARDS],
    /// Pre-encoded 8- or 20-byte empty records grouped per `(shard, addr_type, local_stripe)`.
    pending_empty: [ByAddrType<Vec<Vec<u8>>>; SHARDS],
    spools: StripeSpools,
    totals: ByAddrType<usize>,
    stripe_bases: ByAddrType<usize>,
    stripe_counts: ByAddrType<usize>,
    genesis_addr: Option<OutputType>,
    genesis_funded: bool,
}

impl BulkAddrCache {
    /// Maximum address count per type representable in the 30-bit key field without colliding
    /// with `EMPTY_KEY` (`u32::MAX`, i.e. `INDEX_MASK | EVER_EMPTY_BIT | MULTI_TXO_BIT`).
    /// Indices `0..INDEX_MASK` (`2^30 - 1` addresses) are valid; past this, callers fall back.
    pub(crate) const MAX_TYPE_COUNT: usize = INDEX_MASK as usize;

    /// Returns the first `(output_type, count)` exceeding [`Self::MAX_TYPE_COUNT`], if any.
    pub(crate) fn exceeding_limit(totals: &ByAddrType<usize>) -> Option<(OutputType, usize)> {
        totals
            .iter()
            .find_map(|(addr_type, &count)| (count > Self::MAX_TYPE_COUNT).then_some((addr_type, count)))
    }

    pub(crate) fn new(
        spool_dir: &Path,
        totals: ByAddrType<usize>,
        genesis_addr: Option<OutputType>,
    ) -> Result<Self> {
        debug_assert!(
            Self::exceeding_limit(&totals).is_none(),
            "caller must check BulkAddrCache::exceeding_limit before BulkAddrCache::new"
        );
        let mut stripe_bases = ByAddrType::<usize>::default();
        let mut stripe_counts = ByAddrType::<usize>::default();
        let mut total_stripes = 0usize;
        for (addr_type, &count) in totals.iter() {
            let n = count.div_ceil(STRIPE_LEN);
            *stripe_bases.get_mut_unwrap(addr_type) = total_stripes;
            *stripe_counts.get_mut_unwrap(addr_type) = n;
            total_stripes += n;
        }
        let spools = StripeSpools::new(spool_dir, total_stripes)?;
        let funded = std::array::from_fn(|shard_idx| {
            ByAddrType::from_fn(|_| FundedTable::new(shard_idx))
        });
        let multi_txo = std::array::from_fn(|_| {
            ByAddrType::from_fn(|id| MultiTxoBits::new(*id.select(&totals)))
        });
        let exposed_by = std::array::from_fn(|_| ByAddrType::default());
        let pending_empty = std::array::from_fn(|_| {
            ByAddrType::from_fn(|id| vec![Vec::new(); *id.select(&stripe_counts)])
        });
        Ok(Self {
            funded,
            multi_txo,
            exposed_by,
            pending_empty,
            spools,
            totals,
            stripe_bases,
            stripe_counts,
            genesis_addr,
            genesis_funded: false,
        })
    }

    pub(crate) fn clear_exposed(&mut self) {
        for exposed_by in self.exposed_by.iter_mut().flat_map(ByAddrType::values_mut) {
            exposed_by.clear();
        }
    }

    /// Returns one `BulkShardLookup` per `(shard, output_type)` lane in the same order as
    /// `AddrCache::shards_mut`.
    pub(crate) fn shard_lookups(&mut self) -> Vec<(OutputType, BulkShardLookup<'_>)> {
        let mut genesis = Some(&mut self.genesis_funded);
        let mut lookups = Vec::with_capacity(SHARDS * 8);
        for (shard_idx, (((funded, multi_txo), exposed_by), pending_empty)) in self
            .funded
            .iter_mut()
            .zip(self.multi_txo.iter_mut())
            .zip(self.exposed_by.iter_mut())
            .zip(self.pending_empty.iter_mut())
            .enumerate()
        {
            for ((((output_type, funded), multi_txo), exposed_by), pending_empty) in funded
                .iter_mut()
                .zip(multi_txo.values_mut())
                .zip(exposed_by.values_mut())
                .zip(pending_empty.values_mut())
            {
                let genesis_funded = if shard_idx == 0 && self.genesis_addr == Some(output_type) {
                    genesis.take()
                } else {
                    None
                };
                lookups.push((
                    output_type,
                    BulkShardLookup {
                        funded,
                        multi_txo,
                        exposed_by,
                        pending_empty,
                        first_addr_index: TypeIndex::new(0),
                        genesis_funded,
                    },
                ));
            }
        }
        lookups
    }

    /// Appends all pre-encoded empty records from every lane into each stripe's accumulator in
    /// parallel, flushing >=256 KiB page-aligned prefixes directly to the unlinked stripe files.
    pub(crate) fn flush_pending_spools(&mut self) -> io::Result<()> {
        let pending = &self.pending_empty;
        for &id in AddrTypeId::ALL {
            let count = *id.select(&self.stripe_counts);
            if count == 0 {
                continue;
            }
            let base = *id.select(&self.stripe_bases);
            self.spools.writers[base..base + count]
                .par_iter_mut()
                .enumerate()
                .try_for_each(|(local_stripe, slot)| -> io::Result<()> {
                    let writer = slot.as_mut().expect("stripe spool still open");
                    for shard in pending {
                        let bytes = &id.select(shard)[local_stripe];
                        if !bytes.is_empty() {
                            writer.buf.extend_from_slice(bytes);
                        }
                    }
                    if writer.buf.len() >= SPOOL_FLUSH_THRESHOLD {
                        writer
                            .flush_aligned()
                            .map_err(|e| spool_io_err(id, local_stripe, "aligned write", e))?;
                    }
                    Ok(())
                })?;
        }
        for shard in &mut self.pending_empty {
            for stripes in shard.values_mut() {
                for buf in stripes {
                    buf.clear();
                    buf.shrink_to(PENDING_EMPTY_CAP);
                }
            }
        }
        Ok(())
    }

    fn total_funded(&self) -> usize {
        self.funded
            .iter()
            .flat_map(ByAddrType::values)
            .map(FundedTable::len)
            .sum()
    }

    /// Reduces every stripe directly from the 8 shard tables (without a `by_stripe` copy),
    /// freeing each address type's tables as soon as its stripes are written.
    pub(crate) fn flush_into(mut self, state: &mut AddrStateVecs) -> Result<()> {
        let started = Instant::now();
        self.flush_pending_spools()?;

        for bits in self.multi_txo.iter_mut().flat_map(ByAddrType::values_mut) {
            bits.words = Vec::new();
        }
        for exposed in self.exposed_by.iter_mut().flat_map(ByAddrType::values_mut) {
            *exposed = FxHashMap::default();
        }
        for stripes in self
            .pending_empty
            .iter_mut()
            .flat_map(ByAddrType::values_mut)
        {
            *stripes = Vec::new();
        }

        let total_funded = self.total_funded();
        state.reserve_bulk(&self.totals, total_funded)?;

        let mut acc = Vec::<EmptyAcc>::new();
        let mut primaries = Vec::<AddressState>::new();
        let mut read_buf = vec![0u8; SPOOL_READ_CHUNK_BYTES];

        for id in REDUCE_ORDER {
            let total = *id.select(&self.totals);
            if total == 0 {
                continue;
            }
            let num_stripes = total.div_ceil(STRIPE_LEN);
            let stripe_base = *id.select(&self.stripe_bases);

            for stripe in 0..num_stripes {
                let stripe_len = (total - stripe * STRIPE_LEN).min(STRIPE_LEN);
                acc.clear();
                acc.resize(stripe_len, EmptyAcc::ZERO);
                self.spools.consume_stripe(
                    id,
                    stripe,
                    stripe_base + stripe,
                    &mut acc,
                    &mut read_buf,
                )?;

                // Tag each funded entry's `(shard, slot + 1)` directly in `primaries[local]` so
                // the ascending walk emits `funded` in exact ascending `type_index` order with
                // zero `by_stripe` copy or sort.
                primaries.clear();
                primaries.resize(stripe_len, AddressState::from_raw(0));
                for (shard_idx, shard) in self.funded.iter().enumerate() {
                    let table = id.select(shard);
                    debug_assert!(
                        table.keys.len() < (1 << 29),
                        "funded shard exceeds 29-bit slot tag (<=2^27 keys per lane, cap < 2*len)"
                    );
                    let shard_tag = (shard_idx as u32) << 29;
                    for (slot, &key) in table.keys.iter().enumerate() {
                        if key == EMPTY_KEY {
                            continue;
                        }
                        let index = (key & INDEX_MASK) as usize;
                        if (index >> STRIPE_BITS) == stripe {
                            primaries[index & STRIPE_MASK] =
                                AddressState::from_raw(shard_tag | ((slot as u32) + 1));
                        }
                    }
                }

                for (idx, entry) in acc.iter().enumerate() {
                    let tag = primaries[idx].raw();
                    if tag != 0 {
                        let shard_idx = (tag >> 29) as usize;
                        let slot = ((tag & ((1 << 29) - 1)) - 1) as usize;
                        let mut data = id.select(&self.funded[shard_idx]).decode_slot(slot);
                        data.add_prior_empty(
                            entry.tx_count,
                            entry.funded_txo_count,
                            Sats::from(entry.transferred),
                        );
                        let funded_idx: FundedAddressIndex = state.push_bulk_funded(data);
                        primaries[idx] = AddressState::from_funded(funded_idx);
                    } else {
                        debug_assert!(
                            entry.tx_count > 0,
                            "address {idx} in {:?} stripe {stripe} has tx_count == 0",
                            id.output_type()
                        );
                        let empty = EmptyAddressData {
                            tx_count: entry.tx_count,
                            funded_txo_count: entry.funded_txo_count,
                            transferred: Sats::from(entry.transferred),
                        };
                        primaries[idx] = match AddressState::from_empty(&empty) {
                            Some(inline) => inline,
                            None => {
                                let ext_idx: ExtendedEmptyAddressIndex =
                                    state.push_bulk_extended_empty(empty);
                                AddressState::from_extended_empty(ext_idx)
                            }
                        };
                    }
                }

                state.write_bulk_stripe(id, &primaries)?;
            }

            for shard in &mut self.funded {
                id.select_mut(shard).clear_storage();
            }
        }

        info!("Wrote bulk address state in {:.2?}", started.elapsed());
        Ok(())
    }
}

impl ExposedLookup for BulkAddrCache {
    #[inline]
    fn exposing_tx(&self, output_type: OutputType, type_index: TypeIndex) -> Option<TxIndex> {
        self.exposed_by[shard_of(type_index)]
            .get_unwrap(output_type)
            .get(&type_index)
            .copied()
    }
}

/// Per-lane address store backed by `FundedTable` + `MultiTxoBits` + pre-encoded stripe byte vecs.
pub(crate) struct BulkShardLookup<'a> {
    funded: &'a mut FundedTable,
    multi_txo: &'a mut MultiTxoBits,
    exposed_by: &'a mut FxHashMap<TypeIndex, TxIndex>,
    pending_empty: &'a mut [Vec<u8>],
    first_addr_index: TypeIndex,
    /// `Some(&mut funded)` for the lane holding genesis address index 0 (`shard 0`, genesis
    /// output type). Required because `ever_empty` infers "an index below this block's
    /// `first_addr_index` was previously funded and emptied", whereas the unspendable genesis
    /// coinbase creates address 0 at block 0 without funding it until a later block pays it.
    genesis_funded: Option<&'a mut bool>,
}

impl BulkShardLookup<'_> {
    #[inline(always)]
    fn is_unfunded_genesis(&self, type_index: TypeIndex) -> bool {
        type_index == TypeIndex::new(0)
            && self.genesis_funded.as_deref().is_some_and(|&funded| !funded)
    }

    #[inline]
    fn push_empty(&mut self, type_index: TypeIndex, empty: &EmptyAddressData) {
        let stripe = usize::from(type_index) >> STRIPE_BITS;
        encode_empty_record(type_index, empty, &mut self.pending_empty[stripe]);
    }
}

impl AddrStore for BulkShardLookup<'_> {
    #[inline(always)]
    fn set_block_first_index(&mut self, first_addr_index: TypeIndex) {
        self.first_addr_index = first_addr_index;
    }

    #[inline]
    fn still_hidden(&mut self, type_index: TypeIndex) {
        self.exposed_by.insert(type_index, NONE_YET);
    }

    #[inline]
    fn exposed_by(&mut self, type_index: TypeIndex, tx_index: TxIndex) {
        self.exposed_by.insert(type_index, tx_index);
    }

    #[inline]
    fn contains(&self, type_index: TypeIndex) -> bool {
        self.funded.find_slot(u32::from(type_index)).is_some()
    }

    fn update_tx_counts(
        &mut self,
        outputs: &FxHashMap<TypeIndex, Received>,
        mut inputs: FxHashMap<TypeIndex, TxIndexes>,
    ) {
        for (&type_index, received) in outputs {
            let tx_count = match inputs.remove(&type_index) {
                Some(sent) => received.tx_indexes.union_len(&sent),
                None => received.tx_indexes.len(),
            };
            let first_addr_index = self.first_addr_index;
            let unfunded_genesis = self.is_unfunded_genesis(type_index);
            let multi_txo_bits = &self.multi_txo;
            let index = u32::from(type_index);
            if let Some(slot) = self.funded.find_slot(index) {
                let old = self.funded.vals[slot];
                let mut data = self.funded.decode_slot(slot);
                data.tx_count += tx_count;
                self.funded.vals[slot] = self.funded.encode_replace(old, &data);
            } else {
                let ever_empty = type_index < first_addr_index && !unfunded_genesis;
                let multi_txo = ever_empty && multi_txo_bits.get(type_index);
                self.funded.insert_new(index, ever_empty, multi_txo, tx_count);
            }
        }
        for (type_index, tx_indexes) in inputs {
            // A spend-only address must already be funded in the table.
            let index = u32::from(type_index);
            let slot = self
                .funded
                .find_slot(index)
                .expect("spent address must be funded");
            let old = self.funded.vals[slot];
            let mut data = self.funded.decode_slot(slot);
            data.tx_count += tx_indexes.len();
            self.funded.vals[slot] = self.funded.encode_replace(old, &data);
        }
    }

    fn finish_genesis(&mut self) {
        if self.genesis_funded.is_none() {
            return;
        }
        if let Some(slot) = self.funded.find_slot(0) {
            let data = self.funded.decode_slot(slot);
            debug_assert_eq!(data.funded_txo_count, 0);
            debug_assert_eq!(data.spent_txo_count, 0);
            let empty = EmptyAddressData {
                tx_count: data.tx_count,
                funded_txo_count: 0,
                transferred: Sats::ZERO,
            };
            self.funded.remove_slot(slot);
            self.push_empty(TypeIndex::new(0), &empty);
        }
    }

    fn with_receive<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData, AddrReceiveStatus) -> R,
    ) -> R {
        let index = u32::from(type_index);
        let slot = self
            .funded
            .find_slot(index)
            .expect("Addr must exist for receive");
        let key = self.funded.keys[slot];
        let old = self.funded.vals[slot];
        let bias = FundedTable::bias_of(key);
        let mut data = self.funded.decode_slot(slot);
        data.funded_txo_count += bias;
        data.spent_txo_count += bias;

        let status = if data.funded_txo_count == 0 {
            AddrReceiveStatus::New
        } else if data.is_funded() {
            AddrReceiveStatus::Tracked
        } else {
            AddrReceiveStatus::WasEmpty
        };

        let result = f(&mut data, status);

        if type_index == TypeIndex::new(0)
            && let Some(genesis_funded) = self.genesis_funded.as_deref_mut()
        {
            *genesis_funded = true;
        }
        debug_assert!(data.is_funded(), "received address must be funded");
        data.funded_txo_count -= bias;
        data.spent_txo_count -= bias;
        self.funded.vals[slot] = self.funded.encode_replace(old, &data);
        result
    }

    fn with_send<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData) -> R,
    ) -> R {
        let index = u32::from(type_index);
        let slot = self
            .funded
            .find_slot(index)
            .expect("Addr must exist for send");
        let key = self.funded.keys[slot];
        let old = self.funded.vals[slot];
        let bias = FundedTable::bias_of(key);
        let mut data = self.funded.decode_slot(slot);
        data.funded_txo_count += bias;
        data.spent_txo_count += bias;

        let result = f(&mut data);

        let now_multi_txo = data.funded_txo_count > 1;
        data.funded_txo_count -= bias;
        data.spent_txo_count -= bias;
        if data.is_funded() {
            self.funded.vals[slot] = self.funded.encode_replace(old, &data);
        } else {
            // Ordering invariant: `process_shard` applies every receive in a block before any
            // spend, and aggregates all spends of an address per block, so an address that becomes
            // empty here cannot be touched again in this block. Removing it now keeps only live
            // funded addresses in RAM.
            if now_multi_txo {
                self.multi_txo.set(type_index);
            }
            let empty = EmptyAddressData::from(&data);
            self.funded.remove_slot(slot);
            self.push_empty(type_index, &empty);
        }
        result
    }
}
