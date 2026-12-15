//! The fields Bitview reads of Bitcoin Core's RPC answers, under Core's names. serde skips
//! every other field, so Core adding or reshaping those changes nothing here.

use bitcoin::BlockHash;
use serde::Deserialize;

/// `getblockcount`: the best chain's height.
#[derive(Deserialize)]
pub struct GetBlockCount(pub u64);

/// `getblockheader`, verbose.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct GetBlockHeaderVerbose {
    /// Zero or less when the block is off the best chain.
    pub confirmations: i64,
    pub height: i64,
    /// The header's time field.
    pub time: u32,
    /// `None` at genesis.
    #[serde(rename = "previousblockhash")]
    pub previous_block_hash: Option<BlockHash>,
}

/// One of `getchaintips`' tips.
#[derive(Debug, Clone, Deserialize)]
pub struct GetChainTip {
    pub height: u32,
    pub hash: BlockHash,
    /// The tip's blocks off the best chain.
    pub branchlen: u32,
    pub status: String,
}

/// `getmempoolinfo`.
#[derive(Deserialize)]
pub struct GetMempoolInfo {
    /// In BTC per kvB.
    #[serde(rename = "mempoolminfee")]
    pub mempool_min_fee: f64,
    /// Whether the node finished loading its saved mempool (false while it reloads after a
    /// restart: the listing then lacks what it hasn't read back yet).
    pub loaded: bool,
}

/// `getblockchaininfo`.
#[derive(Deserialize)]
pub struct GetBlockchainInfo {
    pub chain: String,
    pub blocks: i64,
    pub headers: i64,
    /// The node's estimate of its block and undo files' bytes.
    pub size_on_disk: u64,
    /// Core's own word on whether it is still in its initial block download: true while its best chain's work is below
    /// the minimum or its tip is older than `-maxtipage` (a day), and so through its headers presync, where `headers`
    /// and `blocks` are both 0. Once false it stays false until Core restarts.
    pub initialblockdownload: bool,
}

impl GetBlockchainInfo {
    /// What `wait_for_synced_node` waits for: every header the node knows validated, and out of its initial block
    /// download. A regtest node has no peers to download from, and Core keeps it in that download at genesis and
    /// whenever its tip is over a day old, so there only the headers count.
    pub(super) fn synced(&self) -> bool {
        self.headers == self.blocks && (!self.initialblockdownload || self.chain == "regtest")
    }
}
