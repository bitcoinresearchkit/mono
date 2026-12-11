use std::{cmp::Reverse, collections::BTreeMap, sync::Arc};

use bitview_types::{BlockOrphan, BlockOrphanStatus, ChainTip, ChainTipStatus};
use brk_types::Height;

use crate::{Error, Query, RepresentationId, Result};

/// Stale tips a page lists, as mempool.space pages them.
const STALE_TIPS_PAGE: usize = 25;

/// The node's chain tips and the stale blocks of its forks, by height. Only what the node saw
/// itself: servers can differ, a resynced one knows few, and a settled row's CDN copy keeps the
/// list it was first served with.
#[derive(Default)]
pub(crate) struct StaleBlocks(Option<Read>);

type Body = (Arc<[u8]>, RepresentationId);

/// One read of the node.
struct Read {
    /// Every tip as the node listed them, as JSON.
    tips: Body,
    /// The tips of the forks the node holds as valid, highest first.
    stale_tips: Vec<ChainTip>,
    /// The first page of `stale_tips`, as JSON.
    first_page: Body,
    by_height: BTreeMap<Height, Vec<BlockOrphan>>,
}

impl StaleBlocks {
    pub(crate) fn is_published(&self) -> bool {
        self.0.is_some()
    }

    pub(crate) fn at(&self, height: Height) -> &[BlockOrphan] {
        self.0
            .as_ref()
            .and_then(|read| read.by_height.get(&height))
            .map_or(&[], Vec::as_slice)
    }

    fn read(&self) -> Result<&Read> {
        self.0.as_ref().ok_or_else(|| Error::updating())
    }
}

impl Query {
    /// One read of the list, for a set of rows and their identity to share.
    pub(crate) fn stale_blocks(&self) -> Arc<StaleBlocks> {
        self.0.stale_blocks.load_full()
    }

    /// Every chain tip the node knows, as it listed them at its last read, as JSON.
    pub fn chain_tips_json(&self) -> Result<(Arc<[u8]>, RepresentationId)> {
        Ok(self.stale_blocks().read()?.tips.clone())
    }

    /// A page of the tips of the forks the node holds as valid, highest first, as JSON: those
    /// below `below` (all when none, serialized at the read), stretched to the last listed
    /// height's every tip so a page ends between heights.
    pub fn stale_tips_json(&self, below: Option<Height>) -> Result<(Arc<[u8]>, RepresentationId)> {
        let stale_blocks = self.stale_blocks();
        let read = stale_blocks.read()?;
        Ok(match below {
            None => read.first_page.clone(),
            Some(_) => RepresentationId::json(&stale_page(&read.stale_tips, below)),
        })
    }

    /// Reads the list anew from the node: its tips, and every block of each fork it holds as
    /// valid.
    pub fn refresh_stale_blocks(&self) -> Result<()> {
        let client = self.client();
        let tips: Vec<_> = client
            .get_chain_tips()?
            .into_iter()
            .map(|tip| ChainTip {
                height: Height::from(tip.height),
                hash: tip.hash.into(),
                branchlen: tip.branchlen,
                status: chain_tip_status(&tip.status),
            })
            .collect();
        let mut stale_tips: Vec<_> = tips
            .iter()
            .filter(|tip| orphan_status(tip.status).is_some())
            .cloned()
            .collect();
        stale_tips.sort_by_key(|tip| Reverse(tip.height));

        // In no order of the node's: a block two forks share takes the longest's details, and a
        // height's blocks keep one order.
        let mut forks: Vec<_> = stale_tips
            .iter()
            .filter_map(|tip| Some((tip, orphan_status(tip.status)?)))
            .collect();
        forks.sort_unstable_by_key(|(tip, _)| (Reverse(tip.branchlen), *tip.hash));
        let mut by_height = BTreeMap::<Height, Vec<BlockOrphan>>::new();
        for (tip, status) in forks {
            let mut hash = tip.hash;
            for depth in 0..tip.branchlen {
                let prevhash = client
                    .get_block_header_info(&hash)?
                    .previous_block_hash
                    .ok_or(Error::Internal("A stale block without a parent"))?
                    .into();
                let height = Height::from(u32::from(tip.height) - depth);
                let at_height = by_height.entry(height).or_default();
                // Two forks can share their first blocks.
                if at_height.iter().all(|block| block.hash != hash) {
                    at_height.push(BlockOrphan {
                        height,
                        hash,
                        branchlen: tip.branchlen,
                        status,
                        prevhash,
                    });
                }
                hash = prevhash;
            }
        }
        self.0.stale_blocks.store(Arc::new(StaleBlocks(Some(Read {
            tips: RepresentationId::json(&tips),
            first_page: RepresentationId::json(&stale_page(&stale_tips, None)),
            stale_tips,
            by_height,
        }))));
        Ok(())
    }
}

/// The page of `tips` (highest first) below `below` (all when none).
fn stale_page(tips: &[ChainTip], below: Option<Height>) -> &[ChainTip] {
    let start = below.map_or(0, |below| tips.partition_point(|tip| tip.height >= below));
    let mut end = tips.len().min(start + STALE_TIPS_PAGE);
    while end < tips.len() && tips[end].height == tips[end - 1].height {
        end += 1;
    }
    &tips[start..end]
}

/// A status bitcoind may add one day shows as `unknown`, not an error that takes the list down.
fn chain_tip_status(status: &str) -> ChainTipStatus {
    match status {
        "invalid" => ChainTipStatus::Invalid,
        "headers-only" => ChainTipStatus::HeadersOnly,
        "valid-headers" => ChainTipStatus::ValidHeaders,
        "valid-fork" => ChainTipStatus::ValidFork,
        "active" => ChainTipStatus::Active,
        _ => ChainTipStatus::Unknown,
    }
}

/// The tip's status when the node holds its fork as valid: its blocks are stale blocks.
fn orphan_status(status: ChainTipStatus) -> Option<BlockOrphanStatus> {
    match status {
        ChainTipStatus::ValidFork => Some(BlockOrphanStatus::ValidFork),
        ChainTipStatus::ValidHeaders => Some(BlockOrphanStatus::ValidHeaders),
        ChainTipStatus::Invalid
        | ChainTipStatus::HeadersOnly
        | ChainTipStatus::Active
        | ChainTipStatus::Unknown => None,
    }
}
