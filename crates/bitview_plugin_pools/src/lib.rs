mod compute;
mod concentration;
mod dependencies;
mod has;
mod import;
mod pool;
mod pool_heights;
mod template_groups;

pub use dependencies::Dependencies;
pub use has::HasPools;
pub use pool::PoolVecs;
pub use template_groups::MEMBERS;

use std::{collections::BTreeMap, ops::Deref};

use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::{Count, PoolSlug, Pools};
use bitview_traversable::{AnyExportableVec, AnyStoredVec, Traversable, TreeNode};
use bitview_vecs::{CumulativeRolling, DayVec, PerBlockCumulativeRolling};
use brk_types::Height;
use vecdb::{BytesVec, Database, Rw, StorageMode, Version};

use concentration::Concentration;
use pool_heights::PoolHeights;

pub const STORAGE: PluginStorage =
    PluginStorage::new(PluginId::new("pools"), Version::new(13)).mainnet_only();
pub const ID: PluginId = STORAGE.id();

pub fn pools() -> &'static Pools {
    if STORAGE.available() {
        bitview_primitives::mainnet_pools()
    } else {
        Pools::empty()
    }
}

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    pools: M::WriteOnly<&'static Pools>,

    /// Mining pool attributed to each block: the first pool in the known-pool list that matches
    /// either a payout address among the coinbase transaction's outputs or, by case-insensitive
    /// substring, the coinbase tag (mempool.space's order). Unmatched blocks are `unknown`.
    #[traversable(lead = "Which mining pool mined each block.")]
    pub block_pool: M::Stored<BytesVec<Height, PoolSlug>>,
    #[traversable(skip)]
    pub heights: PoolHeights,
    // Each known mining pool, plus `unknown` for unattributed blocks.
    #[traversable(flatten)]
    pub by_slug: BySlug,
    /// What the largest pools of each day found, ranked by that day's blocks.
    concentration: Concentration<M>,
    /// The same, with AntPool and the pools sharing its block templates counted as one:
    /// `pool_antpool_group_block_count_cumulative` says which, from which heights and on what evidence.
    /// That AntPool writes the templates is assumed. A pool only some of whose blocks match the group's
    /// jobs, as Luxor's and SECPOOL's do, stays a pool of its own: the chain doesn't show which.
    concentration_grouped: Concentration<M>,
    /// The pool that found the most blocks each day; on a tie, the one that reached that count
    /// first. `unknown` on a day no pool claims a block of.
    #[traversable(lead = "Which mining pool found the most blocks each day.")]
    top_pool: M::Stored<DayVec<PoolSlug>>,
    /// AntPool counts throughout; Binance Pool, Ultimus and Mining Squared from height 743,088 (the
    /// first block of 2022-07-01), CloverPool from 748,849, Poolin from 765,204, Braiins from 820,859
    /// to below 956,102, BitFuFu from 872,580 to below 894,246, RedRock from 910,338 and WhitePool from
    /// 956,117.
    ///
    /// Who shares templates isn't on-chain: it is read from the jobs pools send their miners, on record
    /// only since June 2024. Who was in the group before is assumed, also for the 1,829 blocks Binance
    /// Pool and CloverPool found from April to October 2023 that paid other addresses, and so is that
    /// AntPool writes the templates. A pool only some of whose blocks match the group's jobs, as Luxor's
    /// and SECPOOL's do, isn't counted: the chain doesn't show which.
    ///
    /// AntPool's own blocks come from several template builders, some of which also build the other
    /// pools' blocks. About half of those pools' blocks since April 2025 come from builders that
    /// AntPool's own blocks don't use. Which builder made a block is read from one byte of its coinbase:
    /// that is our interpretation.
    #[traversable(
        wrap = "groups/antpool",
        rename = "block_count",
        lead = "Blocks found by AntPool and the pools sharing its block templates."
    )]
    antpool_group: CumulativeRolling<Count, M>,
    /// Blocks whose coinbase tag holds `Sv2/` in any letter case, as MARA Pool's first did at height
    /// 975,369: what a pool says of its own blocks, taken as said and with no hand overrides, so a
    /// block mined over Stratum V2 without the tag isn't counted.
    #[traversable(
        wrap = "stratum_v2",
        rename = "tagged_block_count",
        lead = "Blocks their pool tagged as mined over Stratum V2."
    )]
    stratum_v2_tagged: PerBlockCumulativeRolling<Count, M>,
}

/// Each pool's series, by its slug: their descriptions led by the pool they're of (see `Pool::lead`).
#[derive(Clone)]
pub struct BySlug(BTreeMap<PoolSlug, PoolVecs>);

impl Deref for BySlug {
    type Target = BTreeMap<PoolSlug, PoolVecs>;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl Traversable for BySlug {
    fn to_tree_node(&self) -> TreeNode {
        self.0.to_tree_node()
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.0.iter_any_exportable()
    }

    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.0.iter_any_visible()
    }

    fn iter_any_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.0.iter_any_stored_mut()
    }

    fn collect_series_metadata<'a>(
        &'a self,
        path_fragments: &mut Vec<bitview_traversable::MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<bitview_traversable::MetadataFragment>>,
    ) {
        let pools = pools();
        for (slug, vecs) in &self.0 {
            let lead = bitview_traversable::MetadataFragment::Description(
                bitview_traversable::Fragment::Lead(pools.get(*slug).lead),
            );
            path_fragments.push(lead);
            vecs.collect_series_metadata(path_fragments, metadata);
            let popped = path_fragments.pop();
            debug_assert_eq!(popped, Some(lead));
        }
    }
}
