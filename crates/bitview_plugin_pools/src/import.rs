use std::collections::BTreeMap;

use bitview_plugin::ImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::{Hashrate, POOL_ATTRIBUTION_VERSION};
use bitview_vecs::{
    CumulativeRolling, DayVec, LazyWindowStartVec, OpenDayBook, PerBlockCumulativeRolling,
    shapes::Windows,
};
use brk_error::Result;
use brk_types::Height;
use vecdb::{BytesVec, ImportableVec, ReadableCloneableVec, Version};

use crate::{Concentration, STORAGE, Vecs, pool::PoolVecs, pool_heights::PoolHeights, pools};

impl Vecs {
    /// `network` holds the network hash-rate estimates matching the pool windows (24 hours,
    /// then its 1-week, 1-month and 1-year averages).
    pub fn import(
        context: ImportContext<'_>,
        mappings: &MappingsVecs,
        window_starts: &Windows<&LazyWindowStartVec>,
        network: &Windows<&impl ReadableCloneableVec<Height, Hashrate>>,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 100_000)?;
        let pools = pools();

        let version =
            STORAGE.schema_version() + POOL_ATTRIBUTION_VERSION + Version::new(pools.len() as u32);

        let block_pool = BytesVec::import(&db, "block_pool", version)?;
        let heights = PoolHeights::build(&block_pool);
        let by_slug = pools
            .iter()
            .map(|pool| {
                let vecs = PoolVecs::new(
                    pool.slug,
                    &heights,
                    version,
                    mappings,
                    window_starts,
                    network,
                );
                (pool.slug, vecs)
            })
            .collect::<BTreeMap<_, _>>();
        let by_slug = crate::BySlug(by_slug);

        let this = Self {
            block_pool,
            heights,
            by_slug,
            pools,
            concentration: Concentration::import(&db, "", version, open_days)?,
            concentration_grouped: Concentration::import(
                &db,
                "_antpool_group_as_one",
                version,
                open_days,
            )?,
            top_pool: DayVec::import(&db, "top_pool", version, open_days)?,
            antpool_group: CumulativeRolling::import(
                &db,
                "pool_antpool_group_block_count",
                version,
                mappings,
                window_starts,
            )?,
            stratum_v2_tagged: PerBlockCumulativeRolling::import(
                &db,
                "stratum_v2_tagged_block_count",
                version,
                mappings,
                window_starts,
            )?,
            db,
        };

        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
