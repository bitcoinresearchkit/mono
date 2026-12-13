use bitview_primitives::Date;
use brk_types::{Bitcoin, BlockHash, Height};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The exposed addresses after a block, by balance: those whose public key the chain shows (a
/// pay-to-key or Taproot address, or any address once it spent) and that hold more than zero.
#[derive(Debug, Clone, Deserialize, Serialize, JsonSchema)]
pub struct ExposedBalances {
    pub height: Height,
    pub hash: BlockHash,
    /// UTC date of the represented block's monotonic timestamp (the running maximum of block
    /// times).
    pub date: Date,
    /// Number of exposed addresses holding more than zero.
    pub count: u64,
    /// BTC they hold.
    pub supply: Bitcoin,
    /// The balance bins holding any of them, from the lowest balances.
    pub bins: ExposedBalanceBins,
}

/// Columnar balance bins from 1 satoshi to the 21M BTC cap, each 1/64 of a decade wide (3.7%):
/// bin edges are 10^(i/64) satoshis rounded, so every power of ten starts a bin.
#[derive(Debug, Clone, Default, Deserialize, Serialize, JsonSchema)]
pub struct ExposedBalanceBins {
    /// The bin's lowest balance, in BTC.
    pub min: Vec<Bitcoin>,
    /// The next bin's lowest balance, which this bin's balances stay under, in BTC.
    pub max: Vec<Bitcoin>,
    /// Number of exposed addresses in the bin.
    pub count: Vec<u64>,
    /// BTC they hold.
    pub supply: Vec<Bitcoin>,
}
