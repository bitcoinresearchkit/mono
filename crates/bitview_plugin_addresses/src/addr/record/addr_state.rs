use bitview_primitives::{ExtendedEmptyAddressIndex, FundedAddressIndex};
use brk_types::Sats;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use vecdb::{Bytes, Formattable};

use super::{DecodedAddrState, EmptyAddressData};

const PAYLOAD_BITS: u32 = 30;
const PAYLOAD_MASK: u32 = (1 << PAYLOAD_BITS) - 1;
const TAG_MASK: u32 = !PAYLOAD_MASK;
const EXTENDED_EMPTY_TAG: u32 = 1 << PAYLOAD_BITS;
const FUNDED_TAG: u32 = 2 << PAYLOAD_BITS;
const COUNT_HEAVY_INLINE_EMPTY_TAG: u32 = 3 << PAYLOAD_BITS;

const TRANSFER_HEAVY_TX_COUNT_BITS: u32 = 2;
const TRANSFER_HEAVY_FUNDED_TXO_COUNT_BITS: u32 = 1;
const TRANSFER_HEAVY_TRANSFER_BITS: u32 = 27;

const COUNT_HEAVY_TX_COUNT_BITS: u32 = 4;
const COUNT_HEAVY_FUNDED_TXO_COUNT_BITS: u32 = 3;
const COUNT_HEAVY_TRANSFER_BITS: u32 = 23;

/// Four-byte primary state stored for every address.
///
/// Empty addresses with small lifetime totals are stored inline. The upper two
/// bits select an inline layout or a sidecar, whose index occupies the lower 30
/// bits.
#[derive(
    Debug, Default, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
)]
#[derive(Bytes)]
#[serde(transparent)]
pub struct AddressState(u32);

impl AddressState {
    #[inline(always)]
    pub fn from_empty(data: &EmptyAddressData) -> Option<Self> {
        Self::pack_empty(
            data,
            0,
            TRANSFER_HEAVY_TX_COUNT_BITS,
            TRANSFER_HEAVY_FUNDED_TXO_COUNT_BITS,
            TRANSFER_HEAVY_TRANSFER_BITS,
        )
        .or_else(|| {
            Self::pack_empty(
                data,
                COUNT_HEAVY_INLINE_EMPTY_TAG,
                COUNT_HEAVY_TX_COUNT_BITS,
                COUNT_HEAVY_FUNDED_TXO_COUNT_BITS,
                COUNT_HEAVY_TRANSFER_BITS,
            )
        })
    }

    #[inline(always)]
    pub fn from_extended_empty(index: ExtendedEmptyAddressIndex) -> Self {
        Self::from_index(EXTENDED_EMPTY_TAG, index.into())
    }

    #[inline(always)]
    pub fn from_funded(index: FundedAddressIndex) -> Self {
        Self::from_index(FUNDED_TAG, index.into())
    }

    #[inline(always)]
    fn from_index(tag: u32, index: u32) -> Self {
        debug_assert!(
            index <= PAYLOAD_MASK,
            "address-state sidecar index is too large"
        );
        Self(tag | index)
    }

    #[inline(always)]
    fn pack_empty(
        data: &EmptyAddressData,
        tag: u32,
        tx_count_bits: u32,
        funded_txo_count_bits: u32,
        transfer_bits: u32,
    ) -> Option<Self> {
        let transferred = u64::from(data.transferred);
        if data.tx_count >= 1 << tx_count_bits
            || data.funded_txo_count >= 1 << funded_txo_count_bits
            || transferred >= 1 << transfer_bits
        {
            return None;
        }

        Some(Self(
            tag | (data.tx_count << (transfer_bits + funded_txo_count_bits))
                | (data.funded_txo_count << transfer_bits)
                | transferred as u32,
        ))
    }

    #[inline(always)]
    fn decode_empty(
        payload: u32,
        funded_txo_count_bits: u32,
        transfer_bits: u32,
    ) -> DecodedAddrState {
        DecodedAddrState::Empty(EmptyAddressData {
            tx_count: payload >> (transfer_bits + funded_txo_count_bits),
            funded_txo_count: (payload >> transfer_bits) & ((1 << funded_txo_count_bits) - 1),
            transferred: Sats::from(u64::from(payload & ((1 << transfer_bits) - 1))),
        })
    }

    #[inline(always)]
    pub(crate) fn raw(self) -> u32 {
        self.0
    }

    #[inline(always)]
    pub(crate) fn from_raw(raw: u32) -> Self {
        Self(raw)
    }

    #[inline(always)]
    pub fn decode(self) -> DecodedAddrState {
        let payload = self.0 & PAYLOAD_MASK;
        match self.0 & TAG_MASK {
            FUNDED_TAG => DecodedAddrState::Funded(FundedAddressIndex::from(payload as usize)),
            EXTENDED_EMPTY_TAG => {
                DecodedAddrState::ExtendedEmpty(ExtendedEmptyAddressIndex::from(payload as usize))
            }
            0 => Self::decode_empty(
                payload,
                TRANSFER_HEAVY_FUNDED_TXO_COUNT_BITS,
                TRANSFER_HEAVY_TRANSFER_BITS,
            ),
            COUNT_HEAVY_INLINE_EMPTY_TAG => Self::decode_empty(
                payload,
                COUNT_HEAVY_FUNDED_TXO_COUNT_BITS,
                COUNT_HEAVY_TRANSFER_BITS,
            ),
            _ => unreachable!(),
        }
    }
}

impl Formattable for AddressState {
    #[inline(always)]
    fn write_to(&self, buf: &mut Vec<u8>) {
        self.0.write_to(buf);
    }
}
