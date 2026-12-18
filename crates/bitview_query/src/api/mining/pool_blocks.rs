use std::{hash::Hasher, sync::Arc};

use bitview_primitives::PoolSlug;
use bitview_types::BlockInfoV1;
use brk_types::{BlockHash, Dollars, Height, TagHasher};
use vecdb::ReadableVec;

use crate::{
    Error, OptionData, Query, ResolvedBlocks, Result,
    api::{StaleBlocks, block::blocks_v1_identity},
};

/// A pool-block page resolved against one exact published chain view.
pub struct ResolvedPoolBlocks {
    chain: ResolvedBlocks,
    heights: Vec<Height>,
    /// In the same descending order as the heights.
    prices: Vec<Dollars>,
    activity_anchor: Option<BlockHash>,
    stale: Arc<StaleBlocks>,
    settled: bool,
    audits: Vec<Option<brk_mempool::audit::Summary>>,
}

impl ResolvedPoolBlocks {
    /// An older page is settled once every dependency of its rows has been published, and each
    /// row's audit is final: one an import may still bring keeps it unsettled.
    pub fn is_settled(&self) -> bool {
        self.settled && self.stale.is_published()
    }

    /// Identifies the page: the extended rows' identity at the pool's last activity, and the
    /// selected heights, as a reclassification can change older rows at the same anchor.
    pub fn identity(&self) -> u64 {
        let orphans = self.heights.iter().flat_map(|height| self.stale.at(*height));
        let mut hasher = TagHasher::default();
        hasher.write_u64(blocks_v1_identity(self.activity_anchor, &self.prices, orphans, &self.audits));
        for height in &self.heights {
            hasher.write_u32(u32::from(*height));
        }
        hasher.finish()
    }
}

impl Query {
    /// Resolve the page's exact block heights and activity anchor once: the pool's latest
    /// `limit` blocks strictly below `before_height` (default through the tip), so a page
    /// requested before its predecessor's last height continues it, as mempool.space pages.
    pub fn resolve_pool_blocks(
        &self,
        slug: PoolSlug,
        before_height: Option<Height>,
        limit: usize,
    ) -> Result<ResolvedPoolBlocks> {
        let chain = self.blocks_window(None, 0)?;
        let tip = chain.last_height().ok_or_else(|| Error::updating())?;
        let through = before_height.map_or(Some(tip), Height::decremented);
        let settled = before_height.is_some() && through.is_none_or(|last| chain.settles(last));
        let heights = through.map_or_else(Vec::new, |through| {
            self.plugins()
                .pools
                .heights
                .latest_heights(slug, through.min(tip), limit)
        });
        let indices: Vec<usize> = heights.iter().rev().map(|height| usize::from(*height)).collect();
        if let Some(&latest) = heights.first() {
            self.indexer()
                .vecs()
                .blocks
                .blockhash
                .prefetch_all_at(&[usize::from(latest)]);
            self.plugins()
                .price
                .spot
                .cents
                .height
                .prefetch_all_at(&indices);
        }
        let activity_anchor = heights
            .first()
            .map(|height| {
                self.indexer()
                    .vecs()
                    .blocks
                    .blockhash
                    .collect_one(*height)
                    .data()
            })
            .transpose()?;
        let mut prices = Vec::with_capacity(heights.len());
        if !heights.is_empty() {
            self.plugins()
                .price
                .spot
                .cents
                .height
                .read_sorted_into_at(&indices, &mut prices);
            (prices.len() == heights.len()).then_some(()).data()?;
        }
        let prices = prices.into_iter().rev().map(Dollars::from).collect();
        let pin = chain.read_pin(self);
        let audits = self.audits_at_heights(&heights, &pin)?;
        drop(pin);
        let settled = settled && self.audits_final(heights.iter().copied(), &audits);

        Ok(ResolvedPoolBlocks {
            chain,
            heights,
            prices,
            activity_anchor,
            stale: self.stale_blocks(),
            settled,
            audits,
        })
    }

    /// Load a resolved page without repeating its pool-height lookup.
    pub fn pool_blocks_resolved(&self, resolved: ResolvedPoolBlocks) -> Result<Vec<BlockInfoV1>> {
        let ResolvedPoolBlocks {
            chain,
            heights,
            prices,
            stale,
            audits,
            ..
        } = resolved;
        chain.build_v1_heights(self, &heights, &prices, stale, &audits)
    }
}
