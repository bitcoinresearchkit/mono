mod block_rolling;
mod compute;
mod count;
mod counts;
mod dependencies;
mod difficulty;
mod extra_nonce;
mod fullness;
mod halving;
mod has;
mod import;
mod interval;
mod version_signals;

pub use dependencies::Dependencies;
pub use difficulty::Vecs as DifficultyVecs;
pub use extra_nonce::read as read_extra_nonce;
pub use has::HasBlocks;

use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::{Bytes32, Count, Difficulty, Work};
use bitview_traversable::Traversable;
use bitview_vecs::{
    CumulativeRolling, LazyCumulativeRolling, LazyIndexedVec, PerBlockCumulativeRolling,
};
use brk_types::{CoinbaseTag, Height, SigOps, Version, Weight32};
use vecdb::{Database, Rw, StorageMode};

use block_rolling::BlockRolling;
use counts::CoinbaseLocktime;
use fullness::Fullness;
use halving::Vecs as HalvingVecs;
use interval::Vecs as IntervalVecs;
use version_signals::VersionSignals;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("blocks"), Version::new(10));
pub const ID: PluginId = STORAGE.id();

type ExtraNonce = LazyIndexedVec<
    Height,
    CoinbaseTag,
    Difficulty,
    Option<Count>,
    fn(Height, CoinbaseTag, Difficulty) -> Option<Count>,
>;

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,

    /// Number of indexed blocks: the cumulative count is height plus one because
    /// genesis is included, and rolling sums count the blocks in each supported
    /// trailing window.
    #[traversable(lead = "Blocks: how many were mined.")]
    count: LazyCumulativeRolling<Count>,
    interval: IntervalVecs<M>,
    /// Serialized block size in bytes, including witness data: its 80-byte header,
    /// transaction-count CompactSize, and every serialized transaction.
    #[traversable(lead = "Block size: the bytes each block takes, witness data included.")]
    pub size: BlockRolling<Bytes32, M>,
    /// BIP-141 block weight in weight units: non-witness bytes count as four
    /// weight units and witness bytes count as one.
    #[traversable(lead = "Block weight: each block measured against the limit of 4 million weight units.")]
    pub weight: BlockRolling<Weight32, M>,
    /// Block total of BIP-141 signature-operation cost, including coinbase:
    /// legacy scriptPubKey, scriptSig, and P2SH redeem-script sigops cost four
    /// units; P2WPKH and P2WSH sigops cost one. This is a static count, not the
    /// number of signatures executed. Tapscript sigops are excluded because
    /// BIP-342 uses a separate per-input budget. The post-SegWit block limit is
    /// 80,000 cost units.
    #[traversable(lead = "Signature operations: how much signature checking blocks ask of nodes.")]
    sigop_cost: PerBlockCumulativeRolling<SigOps, M>,
    fullness: Fullness,
    pub difficulty: DifficultyVecs,
    halving: HalvingVecs,
    /// Blocks holding only their coinbase transaction.
    #[traversable(lead = "Empty blocks: ones with nothing but the coinbase.")]
    pub empty_count: CumulativeRolling<Count, M>,
    /// Proof of work: each block's difficulty times 2^48 / 0xFFFF, the hashes expected to find
    /// it. Its running total is the chain work, a floating-point sum rather than Bitcoin Core's
    /// exact integer one.
    #[traversable(lead = "Proof of work: the hashes expected to find the blocks.")]
    work: PerBlockCumulativeRolling<Work, M>,
    #[traversable(flatten)]
    version_signals: VersionSignals<M>,
    pub coinbase_locktime: CoinbaseLocktime<M>,
    /// The extra nonce in the coinbase `scriptSig`, where the original client put it: after a
    /// 4-byte push of the block's own `nBits`, one push of 1 to 8 bytes read as a little-endian
    /// non-negative number (`scriptSig << nBits << ++bnExtraNonce`). Miners on that client
    /// counted it up each time the header nonce ran out, so its lines over many blocks show how
    /// a miner worked; the Patoshi pattern (`is_patoshi`) is read from them. Null where the
    /// coinbase isn't laid out that way: set at every block below 84,661; from 145,592 to
    /// 227,065 also null where a coinbase pushes its time (`nTime`) first, its counter after it
    /// unread; and null from 227,066 on, as miners came to push the height first. It matches
    /// four published extractions on every block they cover (Lerner's of 2013 and three since,
    /// up to block 70,000).
    #[traversable(lead = "Coinbase extra nonce: the counter the original client raised in the coinbase after the block's nBits; null in other layouts.")]
    coinbase_extra_nonce: ExtraNonce,
}
