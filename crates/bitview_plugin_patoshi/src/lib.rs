//! The blocks of the Patoshi mining pattern, and the bitcoin their coinbases hold unspent and have
//! moved: an estimate, from a published list each release carries (`blocks.txt`; its source and
//! licence in `blocks.LICENSE`).

mod blocks;
mod compute;
mod dependencies;
mod import;

use compute::Coinbases;
pub use dependencies::Dependencies;

use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::Boolean;
use bitview_traversable::Traversable;
use brk_types::{Height, Timestamp, Version};
use vecdb::{Database, IndexVec, ReadableBoxedVec, Rw, StorageMode};

/// Mainnet only, as the list names mainnet blocks: on another chain the plugin computes nothing
/// and its series, the lazy `is_patoshi` too, serve no rows.
const STORAGE: PluginStorage =
    PluginStorage::new(PluginId::new("patoshi"), Version::new(1)).mainnet_only();
pub const ID: PluginId = STORAGE.id();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    coinbases: M::WriteOnly<Option<Coinbases>>,

    /// Whether the block is on Jameson Lopp's published list (github.com/jlopp/bitcoin-utils,
    /// carried unchanged) of the blocks that show Sergio Demian Lerner's coinbase extra-nonce
    /// pattern, "Patoshi" (bitslog.com, 2013): the extra nonce (`coinbase_extra_nonce`) climbs in
    /// steep lines, and Lerner's rule has the low byte of the header nonce within 0-9 or 19-58;
    /// checked against the node's headers, that rule drops none of the listed blocks. Lerner and
    /// Lopp attribute the pattern to Satoshi Nakamoto; that is their claim, as the chain shows a
    /// way of mining, not who mined. The list is an estimate read from the whole pattern, so a
    /// block's value isn't point in time. It agrees with GPoet's published attribution on 89.6% of
    /// the blocks either names (2,054 only on the list, 266 only in GPoet's). Eleven listed blocks
    /// have coinbase outputs spent since 2017, five of them outside GPoet's attribution (30150,
    /// 30169, 30178, 30250 and 34813).
    #[traversable(lead = "Patoshi blocks: blocks on Jameson Lopp's published list of Sergio Lerner's coinbase extra-nonce pattern ('Patoshi'); an estimate.")]
    is_patoshi: IndexVec<Height, Boolean, ReadableBoxedVec<Height, Timestamp>>,
    /// The bitcoin the coinbase outputs of the blocks `is_patoshi` lists hold unspent at the end
    /// of each block: an output counts from the block that mined it until the block that spends
    /// it, so each value reads the chain only up to its block; which blocks are listed is fixed.
    #[traversable(lead = "Patoshi supply: the bitcoin the blocks is_patoshi lists mined, unspent at each block; an estimate.")]
    supply: Supply<M>,
    /// Bitcoin spent in each block from the coinbase outputs of the blocks `is_patoshi` lists.
    #[traversable(lead = "Patoshi outflow: the bitcoin spent in each block from what the blocks is_patoshi lists mined; an estimate.")]
    outflow: CumulativeValue<M>,
}
