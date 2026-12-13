use bitview_cohort::AddressTypeId;
use bitview_primitives::Date;
use brk_types::{Bitcoin, BlockHash, Height};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Every funded address after a block, by address type, exposure, the calendar year it last
/// signed and balance.
#[derive(Debug, Clone, Deserialize, Serialize, JsonSchema)]
pub struct AddressBreakdown {
    pub height: Height,
    pub hash: BlockHash,
    /// UTC date of the represented block's monotonic timestamp (the running maximum of block
    /// times).
    pub date: Date,
    /// Number of funded addresses.
    pub count: u64,
    /// BTC they hold.
    pub supply: Bitcoin,
    /// The balance bins' edges in BTC: bin `i` holds balances from `edges[i]` up to, not
    /// including, `edges[i + 1]`. Bin 0 is the zero balance (addresses holding only zero-value
    /// outputs); the others cover 1 satoshi to the 21M BTC cap, 16 a decade: edges at 10^(k/16)
    /// satoshis rounded, each listed once, so every power of ten is one and the lowest bins are a
    /// satoshi or two wide. The last edge is the cap.
    pub edges: Vec<Bitcoin>,
    /// The groups holding any address, by type, hidden before exposed, then by year.
    pub groups: Vec<AddressBreakdownGroup>,
}

/// The funded addresses of one type, exposure and last-signed year, by balance bin.
#[derive(Debug, Clone, Deserialize, Serialize, JsonSchema)]
pub struct AddressBreakdownGroup {
    #[serde(rename = "type")]
    pub address_type: AddressTypeId,
    /// Whether their public key is exposed: shown on the chain, as a pay-to-key or Taproot
    /// address's always is and any other's is once it spent.
    pub exposed: bool,
    /// UTC calendar year, of the block's monotonic time, the address last signed: its last spend,
    /// or its first funding if it never spent. Funding an address more keeps its year; one
    /// emptied and funded again counts from that funding.
    pub last_signed_year: u16,
    /// Number of addresses in the group.
    pub count: u64,
    /// BTC they hold.
    pub supply: Bitcoin,
    /// The bins holding any of them, as columns from the lowest balances.
    pub bins: AddressBreakdownBins,
}

/// Columnar balance bins of a group.
#[derive(Debug, Clone, Default, Deserialize, Serialize, JsonSchema)]
pub struct AddressBreakdownBins {
    /// The bin's index into `edges`.
    pub bin: Vec<u16>,
    /// Number of addresses in the bin.
    pub count: Vec<u64>,
    /// BTC they hold.
    pub supply: Vec<Bitcoin>,
}
