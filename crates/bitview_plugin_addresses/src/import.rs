use bitview_cohort::AddressType;
use bitview_distribution::{
    RealizedCaps, StampedArray,
    metrics::{CapitalViews, ShareTotals, SupplyViews},
};
use bitview_plugin::ImportContext as PluginImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use bitview_vecs::{LazyWindowStartVec, PerBlockCumulativeRolling, shapes::Windows};
use brk_error::Result;
use brk_types::{Height, Sats, Version};
use vecdb::ReadableCloneableVec;

use crate::{
    SAVED_CHECKPOINTS, STORAGE, Vecs,
    addr::{AddrStateVecs, AddressVecs, ImportContext},
    balance::Balances,
    exposure::Exposure,
};

impl Vecs {
    pub fn import(
        context: PluginImportContext<'_>,
        mappings: &MappingsVecs,
        windows: &Windows<&LazyWindowStartVec>,
        prices: &PriceVecs,
        totals: ShareTotals<'_>,
        exposed_supply: &impl ReadableCloneableVec<Height, Sats>,
    ) -> Result<Self> {
        STORAGE.import_with_recovery(context, || {
            Self::import_inner(context, mappings, windows, prices, totals, exposed_supply)
        })
    }

    fn import_inner(
        context: PluginImportContext<'_>,
        mappings: &MappingsVecs,
        windows: &Windows<&LazyWindowStartVec>,
        prices: &PriceVecs,
        totals: ShareTotals<'_>,
        exposed_supply: &impl ReadableCloneableVec<Height, Sats>,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 20_000_000)?;
        let caps = RealizedCaps::import_caps(&db, SAVED_CHECKPOINTS)?;
        let tables =
            StampedArray::import(&db, "balance_tables", Version::ONE, SAVED_CHECKPOINTS)?;
        let version = STORAGE.schema_version();
        let spot = prices.spot.cents.height.read_only_boxed_clone();
        let ctx = ImportContext {
            db: &db,
            version,
            mappings,
            windows,
            spot: &spot,
        };
        let all = Box::new(AddressVecs::import(&ctx, "")?);
        let types = Box::new(AddressType::try_from_fn(|id| {
            AddressVecs::import(&ctx, &format!("{}_", id.key()))
        })?);
        let exposure = Box::new(Exposure::import(
            &ctx,
            &all.exposed.supply.value.stored,
            exposed_supply,
            totals.supply,
        )?);
        let address_supply = all.supply.read_only_boxed_clone();
        let balances = Box::new(Balances::import(&ctx, &address_supply)?);
        let supply = SupplyViews::new(
            "address_supply",
            version,
            &all.supply,
            totals.supply,
            &spot,
            mappings,
            windows,
        );
        let capital = CapitalViews::new(
            |metric| format!("address_{metric}"),
            version,
            &balances.capital,
            totals.capital,
            mappings,
            windows,
        );
        let state = AddrStateVecs::import(&db, version)?;
        let direct_reuse = PerBlockCumulativeRolling::import(
            &db,
            "output_back_to_input_address_count",
            version,
            mappings,
            windows,
        )?;
        let this = Self {
            db,
            direct_reuse,
            live: None,
            unpublished_state: None,
            caps,
            tables,
            all,
            supply,
            capital,
            types,
            exposure,
            balances,
            state,
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
