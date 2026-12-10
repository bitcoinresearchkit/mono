use brk_types::{BlockHash, Height};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The last block of a chain the node knows (bitcoind's `getchaintips`): the best chain's tip,
/// or a fork's.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct ChainTip {
    pub height: Height,
    pub hash: BlockHash,
    /// Length of the branch off the best chain, in blocks: 0 for the best chain's tip
    #[schemars(example = 1)]
    pub branchlen: u32,
    pub status: ChainTipStatus,
}

/// How far the node got with a chain (bitcoind's `getchaintips` statuses).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
pub enum ChainTipStatus {
    /// The branch holds at least one invalid block
    Invalid,
    /// Not all of the branch's blocks are available, but the headers are valid
    HeadersOnly,
    /// All of the branch's blocks are available, but they were never fully validated
    ValidHeaders,
    /// The branch is fully validated but not part of the best chain
    ValidFork,
    /// The best chain's tip
    Active,
    /// None of the above: bitcoind's fallback, which it never expects to give
    Unknown,
}
