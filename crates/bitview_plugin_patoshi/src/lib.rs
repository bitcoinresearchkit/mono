//! The blocks of the Patoshi mining pattern, and the bitcoin their coinbases hold unspent and have
//! moved: an estimate, read from the chain (`detect`).

mod compute;
mod detect;
mod dependencies;
mod import;

use compute::Coinbases;
pub use dependencies::Dependencies;

use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::Boolean;
use bitview_traversable::Traversable;
use bitview_vecs::LazyPerBlock;
use brk_types::{Height, Version};
use vecdb::{Database, PcoVec, Rw, StorageMode, UnaryTransform};

/// Mainnet only, as the pattern is a mainnet miner's: on another chain the plugin computes
/// nothing and its series serve no rows. Its version moves with any change to `detect`.
const STORAGE: PluginStorage =
    PluginStorage::new(PluginId::new("patoshi"), Version::new(3)).mainnet_only();
pub const ID: PluginId = STORAGE.id();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    coinbases: M::WriteOnly<Option<Coinbases>>,

    /// Whether the block shows Sergio Demian Lerner's "Patoshi" mining pattern (bitslog.com, 2013),
    /// as Bitview reads it from the chain (`detect`): the coinbase counter (`coinbase_extra_nonce`)
    /// climbs in steep lanes, the header nonce keeps its low byte within 0-9 or 19-58 and spreads
    /// its top byte where other miners' stay low. Lerner and others attribute the pattern to
    /// Satoshi Nakamoto; that is their claim, as the chain shows a way of mining, not who mined. An
    /// estimate, decided with hindsight up to block 70,000, since a miner's pattern only shows
    /// across many blocks: a block's value reads the blocks after it, so it isn't point in time. No
    /// row exists until the chain holds block 70,000, and none changes after it is served unless a
    /// release changes the method. It leaves out any block whose counter less height equals that of
    /// a block within 30 heights whose nonce low byte is outside the pattern's (another miner's
    /// counter line, which rises by 1 a block). A null test built from their own blocks puts the
    /// other miners' blocks it marks at about 2.5 on average over 192 runs. The coins that moved
    /// agree, though counts this small can't rule out a few more: a miner spends only its own
    /// coinbases, so a marked block spent in a transaction that also spends another miner's
    /// coinbase is likely theirs; the test's rate predicts 2.1 such blocks, and there are 2, left
    /// marked since the method is set against the null, never against spends. That leaves out about
    /// 930 of the pattern's blocks to keep out about 240 of theirs, so the pattern's totals read
    /// about 4% low. It marks 21,373 blocks: 95.5% of Jameson Lopp's published list and 96.8% of
    /// GPoet's attribution, and 98.1% and 91.3% of what it marks is on them.
    #[traversable(lead = "Patoshi blocks: blocks with Sergio Lerner's coinbase extra-nonce pattern ('Patoshi'), as Bitview reads it from the chain, decided with hindsight up to block 70,000; an estimate.")]
    is_patoshi: M::Stored<PcoVec<Height, Boolean>>,
    /// The bitcoin the coinbase outputs of the blocks `is_patoshi` marks hold unspent at the end
    /// of each block: an output counts from the block that mined it until the block that spends
    /// it, so each value reads the chain only up to its block; which blocks are marked is fixed,
    /// decided with hindsight up to block 70,000.
    /// Every one of those outputs pays to a public key (pay-to-public-key), so all of this
    /// supply is exposed: part of `exposed_supply`.
    #[traversable(lead = "Patoshi supply: the bitcoin the blocks is_patoshi marks mined, unspent at each block; an estimate.")]
    supply: Supply<M>,
    /// Bitcoin spent in each block from the coinbase outputs of the blocks `is_patoshi` marks
    /// (a fixed set, decided with hindsight up to block 70,000).
    #[traversable(lead = "Patoshi outflow: the bitcoin spent in each block from what the blocks is_patoshi marks mined; an estimate.")]
    outflow: CumulativeValue<M>,
    /// `last_outflow_height` as stored, zero until the first outflow: no outflow can be at block
    /// 0, which spends nothing.
    #[traversable(hidden)]
    last_outflow_height_or_zero: M::Stored<PcoVec<Height, Height>>,
    /// The height of the latest block, at or before the represented one, that spent from the
    /// coinbase outputs of the blocks `is_patoshi` marks (`patoshi_outflow` above zero): until
    /// then, the last time any of that bitcoin moved. Null before the first such spend.
    #[traversable(lead = "Patoshi last outflow height: the last block, so far, that spent bitcoin the blocks is_patoshi marks mined; an estimate.")]
    last_outflow_height: LazyPerBlock<Option<Height>, Height>,
}

/// Reads the stored zero, never an outflow height, as none.
struct NoneAtZero;

impl UnaryTransform<Height, Option<Height>> for NoneAtZero {
    #[inline]
    fn apply(height: Height) -> Option<Height> {
        (!height.is_zero()).then_some(height)
    }
}
