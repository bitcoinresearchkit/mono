//! The exposed supply (the exposed addresses' and bare multisig's), stored per block: the input
//! the addresses plugin's `exposed_supply` series are read from, so a request reads one stored
//! column where it used to add two.

use bitview_plugin::{
    ComputePlugin, ImportContext, Plugin, PluginId, PluginStorage, UpdateContext, compute_items,
};
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, import_cached};
use brk_error::Result;
use brk_types::{Height, Sats, Version};
use vecdb::{ComputeVec, Database, Rw, StorageMode};

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("exposed"), Version::new(1));
pub const ID: PluginId = STORAGE.id();

/// Every exposed coin's sats; the series built on it are the addresses plugin's.
#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    supply: CachedSeries<Sats, M>,
}

pub struct Dependencies<'a> {
    pub exposed_address_supply: &'a CachedSeries<Sats>,
    pub p2ms_supply: &'a CachedSeries<Sats>,
    pub from: Height,
}

impl<M: StorageMode> Vecs<M> {
    pub fn supply(&self) -> &CachedSeries<Sats, M> {
        &self.supply
    }
}

impl Vecs {
    pub fn import(context: ImportContext<'_>, mappings: &MappingsVecs) -> Result<Self> {
        let db = STORAGE.open_database(context, 100_000)?;
        let this = Self {
            supply: import_cached(
                &db,
                "exposed_supply_sats",
                STORAGE.schema_version(),
                mappings,
            )?,
            db,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let Dependencies {
            exposed_address_supply,
            p2ms_supply,
            from,
        } = dependencies;
        self.supply.compute_transform2(
            from,
            exposed_address_supply,
            p2ms_supply,
            |(_, addresses, multisig, _)| addresses + multisig,
            context.exit(),
        )?;
        Ok(())
    }
}
