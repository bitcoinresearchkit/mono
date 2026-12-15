//! The blocks of the Patoshi mining pattern, and the bitcoin their rewards still hold and have
//! moved: an estimate, from a published list each release carries ([`blocks`]).

mod blocks;
mod compute;
mod dependencies;
mod import;

pub use dependencies::Dependencies;

use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::Boolean;
use bitview_traversable::Traversable;
use brk_types::{Height, Timestamp, Version};
use vecdb::{Database, IndexVec, ReadableBoxedVec, Rw, StorageMode};

use blocks::Coin;

/// Mainnet only: the list names mainnet blocks.
pub const STORAGE: PluginStorage =
    PluginStorage::new(PluginId::new("patoshi"), Version::new(1)).mainnet_only();
pub const ID: PluginId = STORAGE.id();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    /// Every listed block's coinbase outputs, read once the chain holds them all.
    #[traversable(skip)]
    coins: M::WriteOnly<Option<Box<[Coin]>>>,

    /// Whether Jameson Lopp's published list of Patoshi blocks names the block
    /// (github.com/jlopp/bitcoin-utils, `findPatoshiMiningStreaks.php`, 2022, MIT): 21,953 blocks
    /// from 3 to 49,973, each release carrying the list unchanged. The pattern is Sergio Demian Lerner's (bitslog.com, 2013): one
    /// miner's coinbase extra nonce (`coinbase_extra_nonce`) climbs in steep lines, and the low
    /// byte of its header nonce stays in five ranges, as it does in every listed block. Those
    /// studies credit the pattern to Satoshi Nakamoto; the chain shows a way of mining, not who
    /// mined. The list is an estimate read from the whole pattern, so a block's value isn't point
    /// in time.
    #[traversable(lead = "Patoshi blocks: early blocks one miner's coinbase pattern marks, an estimate credited to Satoshi Nakamoto.")]
    is_patoshi: IndexVec<Height, Boolean, ReadableBoxedVec<Height, Timestamp>>,
    /// The bitcoin the coinbase outputs of the blocks `is_patoshi` lists hold unspent at the end
    /// of the block: an output counts from the block that mined it until the block that spends
    /// it, so each value reads the chain only up to its block; which blocks are listed is fixed.
    #[traversable(lead = "Patoshi supply: the bitcoin mined in Patoshi blocks and never moved, an estimate.")]
    supply: Supply<M>,
    /// Bitcoin spent in each block from the coinbase outputs of the blocks `is_patoshi` lists.
    #[traversable(lead = "Patoshi outflow: bitcoin mined in Patoshi blocks and moved, an estimate.")]
    outflow: CumulativeValue<M>,
}
