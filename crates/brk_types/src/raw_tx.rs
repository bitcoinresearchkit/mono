//! Zero-copy parser for raw Bitcoin consensus transaction bytes (`.blk` wire slices) and
//! inline-buffered prevout scripts, avoiding intermediate `bitcoin::Transaction`, `ScriptBuf`,
//! and `Witness` heap allocations when streaming transaction JSON.

use bitcoin::{
    Script, ScriptBuf,
    opcodes::all::{
        OP_CHECKSIG, OP_DUP, OP_EQUAL, OP_EQUALVERIFY, OP_HASH160, OP_PUSHBYTES_0,
        OP_PUSHBYTES_2, OP_PUSHBYTES_20, OP_PUSHBYTES_32, OP_PUSHNUM_1,
    },
    taproot::{LeafVersion, TAPROOT_ANNEX_PREFIX, TAPROOT_CONTROL_BASE_SIZE, TAPROOT_LEAF_MASK},
};

use crate::{AddressBytes, Sats, Txid};

/// A prevout's locking script: all standard address scripts (up to 67 bytes for P2PK65) sit
/// inline with zero heap allocation; rare longer scripts (bare multisig, OP_RETURN, unknown)
/// fall back to a heap slice.
#[derive(Debug, Clone)]
pub struct PrevoutScript(PrevoutScriptInner);

#[derive(Debug, Clone)]
enum PrevoutScriptInner {
    Inline { buf: [u8; 67], len: u8 },
    Heap(Box<[u8]>),
}

impl PrevoutScript {
    pub const EMPTY: Self = Self(PrevoutScriptInner::Inline {
        buf: [0u8; 67],
        len: 0,
    });

    fn inline(buf: [u8; 67], len: u8) -> Self {
        Self(PrevoutScriptInner::Inline { buf, len })
    }

    pub fn as_bytes(&self) -> &[u8] {
        match &self.0 {
            PrevoutScriptInner::Inline { buf, len } => &buf[..usize::from(*len)],
            PrevoutScriptInner::Heap(bytes) => bytes,
        }
    }

    pub fn as_script(&self) -> &Script {
        Script::from_bytes(self.as_bytes())
    }

    pub fn into_script_buf(self) -> ScriptBuf {
        match self.0 {
            PrevoutScriptInner::Inline { buf, len } => {
                ScriptBuf::from_bytes(buf[..usize::from(len)].to_vec())
            }
            PrevoutScriptInner::Heap(bytes) => ScriptBuf::from_bytes(bytes.into_vec()),
        }
    }

    pub fn from_slice(bytes: &[u8]) -> Self {
        if bytes.len() <= 67 {
            let mut buf = [0u8; 67];
            buf[..bytes.len()].copy_from_slice(bytes);
            Self::inline(buf, bytes.len() as u8)
        } else {
            Self(PrevoutScriptInner::Heap(bytes.into()))
        }
    }

    fn template(prefix: &[u8], payload: &[u8], suffix: &[u8]) -> Self {
        let len = prefix.len() + payload.len() + suffix.len();
        debug_assert!(len <= 67);
        let mut buf = [0u8; 67];
        let payload_end = prefix.len() + payload.len();
        buf[..prefix.len()].copy_from_slice(prefix);
        buf[prefix.len()..payload_end].copy_from_slice(payload);
        buf[payload_end..len].copy_from_slice(suffix);
        Self::inline(buf, len as u8)
    }

    /// Rebuilds an indexed address's locking script inline (zero heap allocation).
    pub fn from_addr_bytes(addr: &AddressBytes) -> Self {
        let (prefix, suffix): (&[u8], &[u8]) = match addr {
            AddressBytes::P2PK65(_) => (&[65], &[OP_CHECKSIG.to_u8()]),
            AddressBytes::P2PK33(_) => (&[33], &[OP_CHECKSIG.to_u8()]),
            AddressBytes::P2PKH(_) => (
                &[OP_DUP.to_u8(), OP_HASH160.to_u8(), OP_PUSHBYTES_20.to_u8()],
                &[OP_EQUALVERIFY.to_u8(), OP_CHECKSIG.to_u8()],
            ),
            AddressBytes::P2SH(_) => (
                &[OP_HASH160.to_u8(), OP_PUSHBYTES_20.to_u8()],
                &[OP_EQUAL.to_u8()],
            ),
            AddressBytes::P2WPKH(_) => (&[OP_PUSHBYTES_0.to_u8(), OP_PUSHBYTES_20.to_u8()], &[]),
            AddressBytes::P2WSH(_) => (&[OP_PUSHBYTES_0.to_u8(), OP_PUSHBYTES_32.to_u8()], &[]),
            AddressBytes::P2TR(_) => (&[OP_PUSHNUM_1.to_u8(), OP_PUSHBYTES_32.to_u8()], &[]),
            AddressBytes::P2A(_) => (&[OP_PUSHNUM_1.to_u8(), OP_PUSHBYTES_2.to_u8()], &[]),
        };
        Self::template(prefix, addr.as_slice(), suffix)
    }
}

/// A resolved previous output for streaming transaction JSON without allocating `ScriptBuf`.
#[derive(Debug, Clone)]
pub struct RawPrevout {
    pub script: PrevoutScript,
    pub value: Sats,
}

/// A validated zero-copy view over raw Bitcoin consensus transaction bytes.
#[derive(Debug, Clone, Copy)]
pub struct RawTx<'a> {
    raw: &'a [u8],
    version: u32,
    lock_time: u32,
    is_segwit: bool,
    is_coinbase: bool,
    vin_count: usize,
    vout_count: usize,
    vin_start: usize,
    vout_start: usize,
    io_end: usize,
    total_output_value: u64,
}

impl<'a> RawTx<'a> {
    /// Parses and validates `raw` in a single forward pass with zero heap allocations.
    pub fn parse(raw: &'a [u8]) -> Option<Self> {
        let mut cur = 0usize;
        let version = u32::from_le_bytes(take_array::<4>(raw, &mut cur)?);

        let first_count = read_varint(raw, &mut cur)?;
        let (is_segwit, vin_count) = if first_count == 0 {
            let flag = *raw.get(cur)?;
            cur += 1;
            if flag != 1 {
                return None;
            }
            (true, read_varint(raw, &mut cur)?)
        } else {
            (false, first_count)
        };

        let vin_start = cur;
        let mut is_coinbase = false;
        for idx in 0..vin_count {
            let prev_txid = take_array_ref::<32>(raw, &mut cur)?;
            let prev_vout = u32::from_le_bytes(take_array::<4>(raw, &mut cur)?);
            if idx == 0 && vin_count == 1 && prev_txid == &[0u8; 32] && prev_vout == u32::MAX {
                is_coinbase = true;
            }
            let script_len = read_varint(raw, &mut cur)?;
            let _ = take_slice(raw, &mut cur, script_len)?;
            let _ = take_slice(raw, &mut cur, 4)?;
        }

        let vout_count = read_varint(raw, &mut cur)?;
        let vout_start = cur;
        let mut total_output_value = 0u64;
        for _ in 0..vout_count {
            let value = u64::from_le_bytes(take_array::<8>(raw, &mut cur)?);
            total_output_value = total_output_value.checked_add(value)?;
            let script_len = read_varint(raw, &mut cur)?;
            let _ = take_slice(raw, &mut cur, script_len)?;
        }
        let io_end = cur;

        if is_segwit {
            let mut any_witness = false;
            for _ in 0..vin_count {
                let item_count = read_varint(raw, &mut cur)?;
                any_witness |= item_count > 0;
                for _ in 0..item_count {
                    let item_len = read_varint(raw, &mut cur)?;
                    let _ = take_slice(raw, &mut cur, item_len)?;
                }
            }
            if !any_witness {
                return None;
            }
        }

        let lock_time = u32::from_le_bytes(take_array::<4>(raw, &mut cur)?);
        if cur != raw.len() {
            return None;
        }

        Some(Self {
            raw,
            version,
            lock_time,
            is_segwit,
            is_coinbase,
            vin_count,
            vout_count,
            vin_start,
            vout_start,
            io_end,
            total_output_value,
        })
    }

    pub const fn version(&self) -> u32 {
        self.version
    }

    pub const fn lock_time(&self) -> u32 {
        self.lock_time
    }

    pub const fn is_coinbase(&self) -> bool {
        self.is_coinbase
    }

    pub const fn vin_count(&self) -> usize {
        self.vin_count
    }

    pub const fn vout_count(&self) -> usize {
        self.vout_count
    }

    pub const fn total_size(&self) -> usize {
        self.raw.len()
    }

    pub const fn base_size(&self) -> usize {
        if self.is_segwit {
            // version (4) + inputs/outputs (io_end - 6) + lock_time (4)
            self.io_end + 2
        } else {
            self.raw.len()
        }
    }

    pub const fn weight(&self) -> u64 {
        (self.base_size() * 3 + self.raw.len()) as u64
    }

    pub const fn total_output_value(&self) -> u64 {
        self.total_output_value
    }

    /// Computes the txid directly from the validated raw spans via hardware SHA-256.
    pub fn txid(&self) -> Txid {
        crate::hashes::txid_of_raw(self.raw, self.is_segwit.then_some(self.io_end))
    }

    pub fn vins(&self) -> RawVinIter<'a> {
        RawVinIter {
            raw: self.raw,
            cur: self.vin_start,
            remaining: self.vin_count,
        }
    }

    pub fn witnesses(&self) -> RawWitnessIter<'a> {
        RawWitnessIter {
            raw: self.raw,
            cur: self.io_end,
            remaining: self.vin_count,
            is_segwit: self.is_segwit,
        }
    }

    pub fn vouts(&self) -> RawVoutIter<'a> {
        RawVoutIter {
            raw: self.raw,
            cur: self.vout_start,
            remaining: self.vout_count,
        }
    }
}

/// Borrowed transaction input view into raw `.blk` bytes.
#[derive(Debug, Clone, Copy)]
pub struct RawVin<'a> {
    pub txid: &'a [u8; 32],
    pub vout: u32,
    pub script_sig: &'a [u8],
    pub sequence: u32,
}

pub struct RawVinIter<'a> {
    raw: &'a [u8],
    cur: usize,
    remaining: usize,
}

impl<'a> Iterator for RawVinIter<'a> {
    type Item = RawVin<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        if self.remaining == 0 {
            return None;
        }
        self.remaining -= 1;
        let txid = take_array_ref::<32>(self.raw, &mut self.cur).expect("validated vin txid");
        let vout = u32::from_le_bytes(
            take_array::<4>(self.raw, &mut self.cur).expect("validated vin vout"),
        );
        let script_len = read_varint(self.raw, &mut self.cur).expect("validated script_sig len");
        let script_sig =
            take_slice(self.raw, &mut self.cur, script_len).expect("validated script_sig");
        let sequence = u32::from_le_bytes(
            take_array::<4>(self.raw, &mut self.cur).expect("validated vin sequence"),
        );
        Some(RawVin {
            txid,
            vout,
            script_sig,
            sequence,
        })
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.remaining, Some(self.remaining))
    }
}

impl ExactSizeIterator for RawVinIter<'_> {}

/// Borrowed transaction output view into raw `.blk` bytes.
#[derive(Debug, Clone, Copy)]
pub struct RawVout<'a> {
    pub value: u64,
    pub script_pubkey: &'a [u8],
}

pub struct RawVoutIter<'a> {
    raw: &'a [u8],
    cur: usize,
    remaining: usize,
}

impl<'a> Iterator for RawVoutIter<'a> {
    type Item = RawVout<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        if self.remaining == 0 {
            return None;
        }
        self.remaining -= 1;
        let value = u64::from_le_bytes(
            take_array::<8>(self.raw, &mut self.cur).expect("validated vout value"),
        );
        let script_len =
            read_varint(self.raw, &mut self.cur).expect("validated script_pubkey len");
        let script_pubkey =
            take_slice(self.raw, &mut self.cur, script_len).expect("validated script_pubkey");
        Some(RawVout {
            value,
            script_pubkey,
        })
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.remaining, Some(self.remaining))
    }
}

impl ExactSizeIterator for RawVoutIter<'_> {}

/// Borrowed witness stack slice for one input.
#[derive(Debug, Clone, Copy)]
pub struct RawWitness<'a> {
    items: &'a [u8],
    len: usize,
}

impl<'a> RawWitness<'a> {
    pub const EMPTY: Self = Self {
        items: &[],
        len: 0,
    };

    pub const fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub const fn len(&self) -> usize {
        self.len
    }

    pub fn iter(&self) -> RawWitnessItems<'a> {
        RawWitnessItems {
            items: self.items,
            cur: 0,
            remaining: self.len,
        }
    }

    pub fn nth(&self, index: usize) -> Option<&'a [u8]> {
        self.iter().nth(index)
    }

    pub fn last(&self) -> Option<&'a [u8]> {
        self.iter().last()
    }

    /// BIP-141 P2WSH witness script (the last stack element), matching `Witness::witness_script`.
    pub fn witness_script(&self) -> Option<&'a Script> {
        self.last().map(Script::from_bytes)
    }

    /// BIP-341 Taproot script-path leaf script, matching `Witness::taproot_leaf_script`.
    pub fn taproot_leaf_script(&self) -> Option<&'a Script> {
        if self.len < 2 {
            return None;
        }
        let mut prev2: &'a [u8] = &[];
        let mut prev1: &'a [u8] = &[];
        let mut last: &'a [u8] = &[];
        for item in self.iter() {
            prev2 = prev1;
            prev1 = last;
            last = item;
        }
        let (leaf_script, control_block) = if last.first() == Some(&TAPROOT_ANNEX_PREFIX) {
            if self.len < 3 {
                return None;
            }
            (prev2, prev1)
        } else {
            (prev1, last)
        };
        if control_block.len() < TAPROOT_CONTROL_BASE_SIZE {
            return None;
        }
        LeafVersion::from_consensus(control_block[0] & TAPROOT_LEAF_MASK).ok()?;
        Some(Script::from_bytes(leaf_script))
    }
}

pub struct RawWitnessItems<'a> {
    items: &'a [u8],
    cur: usize,
    remaining: usize,
}

impl<'a> Iterator for RawWitnessItems<'a> {
    type Item = &'a [u8];

    fn next(&mut self) -> Option<Self::Item> {
        if self.remaining == 0 {
            return None;
        }
        self.remaining -= 1;
        let len = read_varint(self.items, &mut self.cur).expect("validated witness item len");
        Some(take_slice(self.items, &mut self.cur, len).expect("validated witness item"))
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.remaining, Some(self.remaining))
    }
}

impl ExactSizeIterator for RawWitnessItems<'_> {}

pub struct RawWitnessIter<'a> {
    raw: &'a [u8],
    cur: usize,
    remaining: usize,
    is_segwit: bool,
}

impl<'a> Iterator for RawWitnessIter<'a> {
    type Item = RawWitness<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        if self.remaining == 0 {
            return None;
        }
        self.remaining -= 1;
        if !self.is_segwit {
            return Some(RawWitness::EMPTY);
        }
        let len = read_varint(self.raw, &mut self.cur).expect("validated witness count");
        let start = self.cur;
        for _ in 0..len {
            let item_len =
                read_varint(self.raw, &mut self.cur).expect("validated witness item len");
            self.cur += item_len;
        }
        Some(RawWitness {
            items: &self.raw[start..self.cur],
            len,
        })
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.remaining, Some(self.remaining))
    }
}

impl ExactSizeIterator for RawWitnessIter<'_> {}

fn read_varint(bytes: &[u8], cur: &mut usize) -> Option<usize> {
    let first = *bytes.get(*cur)?;
    *cur += 1;
    match first {
        0..=0xfc => Some(usize::from(first)),
        0xfd => {
            let val = u16::from_le_bytes(take_array::<2>(bytes, cur)?);
            (val >= 0xfd).then_some(usize::from(val))
        }
        0xfe => {
            let val = u32::from_le_bytes(take_array::<4>(bytes, cur)?);
            (val >= 0x1_0000).then_some(val as usize)
        }
        0xff => {
            let val = u64::from_le_bytes(take_array::<8>(bytes, cur)?);
            if val < 0x1_0000_0000 {
                return None;
            }
            usize::try_from(val).ok()
        }
    }
}

fn take_slice<'a>(bytes: &'a [u8], cur: &mut usize, len: usize) -> Option<&'a [u8]> {
    let end = cur.checked_add(len)?;
    let slice = bytes.get(*cur..end)?;
    *cur = end;
    Some(slice)
}

fn take_array<const N: usize>(bytes: &[u8], cur: &mut usize) -> Option<[u8; N]> {
    take_slice(bytes, cur, N)?.try_into().ok()
}

fn take_array_ref<'a, const N: usize>(bytes: &'a [u8], cur: &mut usize) -> Option<&'a [u8; N]> {
    take_slice(bytes, cur, N)?.try_into().ok()
}
