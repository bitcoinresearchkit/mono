use vecdb::{Bytes, Result};

const COUNT_BITS: u32 = 21;
const COUNT_MASK: u32 = (1 << COUNT_BITS) - 1;
const OVERFLOW_TAG: u64 = 1 << 63;
/// Lifetime received and sent stay under 2^53 sats (90M BTC) inline; their high 11 bits each
/// carry half of the last-signed height, 22 bits in all (block 4,194,303, about 2087).
const SATS_BITS: u32 = 53;
const SATS_MASK: u64 = (1 << SATS_BITS) - 1;
const HEIGHT_HALF_BITS: u32 = 64 - SATS_BITS;
const HEIGHT_HALF_MASK: u32 = (1 << HEIGHT_HALF_BITS) - 1;

/// Compact inline storage used by `OverflowVec<_, FundedAddressData>`.
#[doc(hidden)]
#[derive(Debug, Clone, Copy)]
#[repr(C)]
pub struct FundedAddressDataCompact {
    received: u64,
    sent: u64,
    pub(crate) realized_cap_raw: u64,
    counts: u64,
}

impl FundedAddressDataCompact {
    #[inline(always)]
    pub(crate) fn new(
        received: u64,
        sent: u64,
        realized_cap_raw: u128,
        tx_count: u32,
        funded_txo_count: u32,
        spent_txo_count: u32,
        last_signed: u32,
    ) -> Option<Self> {
        debug_assert!(
            last_signed >> (HEIGHT_HALF_BITS * 2) == 0,
            "a last-signed height past {} needs a wider record",
            (1_u32 << (HEIGHT_HALF_BITS * 2)) - 1
        );
        // `sent` never exceeds `received`, so one compare bounds both.
        if received > SATS_MASK
            || realized_cap_raw > u128::from(u64::MAX)
            || tx_count > COUNT_MASK
            || funded_txo_count > COUNT_MASK
            || spent_txo_count > COUNT_MASK
        {
            return None;
        }

        Some(Self {
            received: received | (u64::from(last_signed >> HEIGHT_HALF_BITS) << SATS_BITS),
            sent: sent | (u64::from(last_signed & HEIGHT_HALF_MASK) << SATS_BITS),
            realized_cap_raw: realized_cap_raw as u64,
            counts: u64::from(tx_count)
                | (u64::from(funded_txo_count) << COUNT_BITS)
                | (u64::from(spent_txo_count) << (COUNT_BITS * 2)),
        })
    }

    #[inline(always)]
    pub(crate) fn received(self) -> u64 {
        self.received & SATS_MASK
    }

    #[inline(always)]
    pub(crate) fn sent(self) -> u64 {
        self.sent & SATS_MASK
    }

    #[inline(always)]
    pub(crate) fn last_signed(self) -> u32 {
        (((self.received >> SATS_BITS) as u32) << HEIGHT_HALF_BITS) | (self.sent >> SATS_BITS) as u32
    }

    #[inline(always)]
    pub(crate) fn tx_count(self) -> u32 {
        (self.counts & u64::from(COUNT_MASK)) as u32
    }

    #[inline(always)]
    pub(crate) fn funded_txo_count(self) -> u32 {
        ((self.counts >> COUNT_BITS) & u64::from(COUNT_MASK)) as u32
    }

    #[inline(always)]
    pub(crate) fn spent_txo_count(self) -> u32 {
        ((self.counts >> (COUNT_BITS * 2)) & u64::from(COUNT_MASK)) as u32
    }

    #[inline(always)]
    pub(crate) fn overflow_index(self) -> Option<usize> {
        (self.counts & OVERFLOW_TAG != 0).then_some(self.received as usize)
    }

    #[inline(always)]
    pub(crate) fn from_overflow_index(index: usize) -> Self {
        Self {
            received: index as u64,
            sent: 0,
            realized_cap_raw: 0,
            counts: OVERFLOW_TAG,
        }
    }
}

// SAFETY: `repr(C)` over four `u64`s, no padding: on little-endian targets its little-endian
// bytes are its in-memory bytes, and every bit pattern is a valid value.
unsafe impl Bytes for FundedAddressDataCompact {
    type Array = [u8; 32];

    const IS_NATIVE_LAYOUT: bool = cfg!(target_endian = "little");

    fn to_bytes(&self) -> Self::Array {
        let mut bytes = [0; 32];
        bytes[0..8].copy_from_slice(&self.received.to_le_bytes());
        bytes[8..16].copy_from_slice(&self.sent.to_le_bytes());
        bytes[16..24].copy_from_slice(&self.realized_cap_raw.to_le_bytes());
        bytes[24..32].copy_from_slice(&self.counts.to_le_bytes());
        bytes
    }

    fn from_bytes(bytes: &[u8]) -> Result<Self> {
        Self::validate_length(bytes)?;
        Ok(Self {
            received: u64::from_bytes(&bytes[0..8])?,
            sent: u64::from_bytes(&bytes[8..16])?,
            realized_cap_raw: u64::from_bytes(&bytes[16..24])?,
            counts: u64::from_bytes(&bytes[24..32])?,
        })
    }
}
