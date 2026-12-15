use bitview_plugin::ImportContext;
use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_vecs::{CumulativeRolling, PerBlockCumulativeRolling};
use brk_error::Result;
use vecdb::{LazyVec, ReadableCloneableVec};

use super::{
    BlockRolling, CoinbaseLocktime, DifficultyVecs, Fullness, HalvingVecs, IntervalVecs, STORAGE,
    Vecs, VersionSignals, count, extra_nonce,
};

impl Vecs {
    pub fn import(
        context: ImportContext<'_>,
        indexer: &Indexer,
        mappings: &MappingsVecs,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 1_000_000)?;
        let version = STORAGE.schema_version();
        let window_starts = mappings.lookback.window_starts();
        let blocks = &indexer.vecs().blocks;

        let weight = BlockRolling::import(
            &db,
            "block_weight",
            version,
            &blocks.weight,
            mappings,
            &window_starts,
        )?;
        let fullness = Fullness::new(
            version,
            &*blocks.weight,
            weight.avg(),
            weight.distribution(),
            mappings,
        );
        let this = Self {
            count: count::block_count(version, indexer, mappings, &window_starts),
            interval: IntervalVecs::import(&db, version, mappings, &window_starts)?,
            size: BlockRolling::import(
                &db,
                "block_size",
                version,
                &blocks.size,
                mappings,
                &window_starts,
            )?,
            weight,
            sigop_cost: PerBlockCumulativeRolling::import(
                &db,
                "block_sigop_cost",
                version,
                mappings,
                &window_starts,
            )?,
            fullness,
            difficulty: DifficultyVecs::new(version, indexer, mappings),
            halving: HalvingVecs::new(version, mappings),
            empty_count: CumulativeRolling::import(
                &db,
                "empty_block_count",
                version,
                mappings,
                &window_starts,
            )?,
            work: PerBlockCumulativeRolling::import(
                &db,
                "block_work",
                version,
                mappings,
                &window_starts,
            )?,
            version_signals: VersionSignals::import(&db, version, mappings, &window_starts)?,
            coinbase_locktime: CoinbaseLocktime::import(&db, version, mappings, &window_starts)?,
            coinbase_extra_nonce: LazyVec::new(
                "coinbase_extra_nonce",
                version,
                blocks.coinbase_tag.read_only_boxed_clone(),
                |_, tag| extra_nonce::read(tag.as_bytes()),
            ),
            db,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
