use std::{hash::Hasher, sync::Arc};

use bitview_types::{BlockInfoV1, BlockOrphan};
use brk_mempool::audit::Summary;
use brk_types::{BlockHash, Height, TagHasher};
use vecdb::VecIndex;

use super::{ResolvedBlocks, StaleBlocks, info::overlay_block_v1};
use crate::{Error, Query, ReadPin, Result};

/// Recent extended block rows kept in RAM per publication, matching mempool's 32-block hot window
/// so tip requests (`/api/v1/blocks`, `/api/v1/blocks/{height}`, `/api/v1/block/{hash}`) never
/// re-decode ~32 PCO columns or re-parse headers and coinbases.
const RECENT_V1_BLOCKS: usize = 32;

/// Blocks resolved for extended rows, held by the blocks' pin.
pub struct ResolvedBlocksV1 {
    blocks: ResolvedBlocks,
    stale: Arc<StaleBlocks>,
    audits: Vec<Option<Summary>>,
    /// [`Query::audits_final`] of the blocks.
    audits_final: bool,
}

/// Identifies extended rows by what their bodies use beyond the anchor's chain: the stale blocks
/// they list and their audit summaries. Block prices are deterministic per block for a build
/// (`BUILD_TAG` hashes every file under `crates/`, including the baked price tape and oracle
/// config, and the anchor covers reorgs), so prices are read only when building a `200` body.
pub(crate) fn blocks_v1_identity<'a>(
    anchor: Option<BlockHash>,
    orphans: impl Iterator<Item = &'a BlockOrphan>,
    audits: &[Option<Summary>],
) -> u64 {
    let mut hasher = TagHasher::default();
    hasher.write_u8(u8::from(anchor.is_some()));
    if let Some(hash) = anchor {
        hasher.write(&*hash);
    }
    for summary in audits {
        hasher.write_u8(u8::from(summary.is_some()));
        if let Some(summary) = summary {
            hasher.write_u16(summary.match_rate);
            hasher.write_u64(u64::from(summary.expected_fees));
            hasher.write_u64(u64::from(summary.expected_weight));
            hasher.write_u64(summary.similarity.to_bits());
        }
    }
    // (Each field named: a new one doesn't compile until it's in the hash.)
    for BlockOrphan {
        height,
        hash,
        branchlen,
        status,
        prevhash,
    } in orphans
    {
        hasher.write_u32(u32::from(*height));
        hasher.write(&**hash);
        hasher.write_u32(*branchlen);
        hasher.write_u8(*status as u8);
        hasher.write(&**prevhash);
    }
    hasher.finish()
}

impl ResolvedBlocksV1 {
    fn new(
        blocks: ResolvedBlocks,
        stale: Arc<StaleBlocks>,
        audits: Vec<Option<Summary>>,
        audits_final: bool,
    ) -> Result<Self> {
        let (begin, end) = blocks.range();
        if audits.len() != end - begin {
            return Err(Error::Internal("Incomplete block audits"));
        }
        Ok(Self {
            blocks,
            stale,
            audits,
            audits_final,
        })
    }

    pub fn anchor(&self) -> Option<BlockHash> {
        self.blocks.anchor()
    }

    pub fn last_height(&self) -> Option<Height> {
        self.blocks.last_height()
    }

    pub fn is_settled(&self) -> bool {
        self.blocks.is_settled() && self.stale.is_published() && self.audits_final
    }

    /// Identifies the rows: their chain's anchor, stale blocks and audits.
    pub fn identity(&self) -> u64 {
        let (begin, end) = self.blocks.range();
        let orphans = (begin..end).flat_map(|height| self.stale.at(Height::from(height)));
        blocks_v1_identity(self.anchor(), orphans, &self.audits)
    }

    pub fn build(self, query: &Query) -> Result<Vec<BlockInfoV1>> {
        let (begin, end) = self.blocks.range();
        let pin = self.blocks.read_pin(query);
        let tip_end = pin.lengths().height.to_usize();
        let recent_start = tip_end.saturating_sub(RECENT_V1_BLOCKS);
        if begin < end && begin >= recent_start && end <= tip_end {
            let cached = query.recent_blocks_v1(pin, self.blocks)?;
            let slice_start = tip_end - end;
            let slice_end = tip_end - begin;
            let mut rows = cached[slice_start..slice_end].to_vec();
            for (row, &audit) in rows.iter_mut().zip(self.audits.iter().rev()) {
                overlay_block_v1(row, &self.stale, audit);
            }
            return Ok(rows);
        }
        let heights: Vec<usize> = (begin..end).collect();
        let build =
            query.capture_blocks_v1_heights(heights, &pin, Some((self.stale, self.audits)))?;
        drop(pin);
        drop(self.blocks);
        build()
    }
}

impl Query {
    fn recent_blocks_v1(&self, pin: ReadPin, blocks: ResolvedBlocks) -> Result<Arc<[BlockInfoV1]>> {
        let revision = pin.revision();
        let end = pin.lengths().height.to_usize();
        let mut pin = Some(pin);
        let mut blocks = Some(blocks);
        self.0.recent_blocks_v1.get_or_try_init(revision, || {
            let pin = pin.take().expect("recent_blocks_v1 builder runs once");
            let blocks = blocks.take().expect("recent_blocks_v1 builder runs once");
            let start = end.saturating_sub(RECENT_V1_BLOCKS);
            let heights: Vec<usize> = (start..end).collect();
            let build = self.capture_blocks_v1_heights(heights, &pin, None)?;
            drop(pin);
            drop(blocks);
            Ok(build()?.into())
        })
    }

    /// Resolve a window of extended blocks on a worker without reading column bodies.
    pub fn resolve_blocks_v1(
        &self,
        start_height: Option<Height>,
        count: u32,
    ) -> Result<ResolvedBlocksV1> {
        let blocks = self.blocks_window(start_height, count)?;
        self.resolve_v1_metadata(blocks)
    }

    /// Resolve the exact canonical hash on a worker.
    pub fn resolve_block_v1(&self, hash: &BlockHash) -> Result<ResolvedBlocksV1> {
        let blocks = self.resolve_block_snapshot(hash)?;
        self.resolve_v1_metadata(blocks)
    }

    fn resolve_v1_metadata(&self, blocks: ResolvedBlocks) -> Result<ResolvedBlocksV1> {
        let (begin, end) = blocks.range();
        let audits = self.audit_range(begin, end, &blocks.read_pin(self))?;
        let audits_final = self.audits_final((begin..end).map(Height::from), &audits);
        ResolvedBlocksV1::new(blocks, self.stale_blocks(), audits, audits_final)
    }
}

impl ResolvedBlocks {
    /// Capture sparse descending V1 rows in one cross-column batch, then build them without read
    /// guards.
    pub(crate) fn build_v1_heights(
        self,
        query: &Query,
        heights: &[Height],
        stale: Arc<StaleBlocks>,
        audits: &[Option<Summary>],
    ) -> Result<Vec<BlockInfoV1>> {
        let pin = self.read_pin(query);
        debug_assert_eq!(heights.len(), audits.len());
        debug_assert!(heights.iter().all(|height| *height < pin.lengths().height));
        debug_assert!(heights.windows(2).all(|pair| pair[0] > pair[1]));
        let ascending_heights: Vec<usize> = heights.iter().rev().map(|h| h.to_usize()).collect();
        let ascending_audits: Vec<Option<Summary>> = audits.iter().rev().copied().collect();
        let build = query.capture_blocks_v1_heights(
            ascending_heights,
            &pin,
            Some((stale, ascending_audits)),
        )?;
        drop(pin);
        drop(self);
        build()
    }
}
