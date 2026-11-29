use bitview_cohort::AgeAggregate;
use bitview_distribution::AllChainSources;
use bitview_plugin::ImportContext;
use bitview_plugin_age::Vecs as Age;
use bitview_plugin_mappings::Vecs as Mappings;
use bitview_plugin_price::Vecs as Price;
use bitview_plugin_profitability::CostBasisVecs;
use bitview_vecs::{LazyIndexedVec, LazyWindowStartVec, OpenDayBook, shapes::Windows};
use brk_error::Result;
use brk_types::{Cents, Height, Sats};
use vecdb::{ReadableBoxedVec, ReadableCloneableVec};

use crate::{STORAGE, Vecs, columns::Columns, day_models::DayModels, section::Imports};

impl Vecs {
    #[allow(clippy::too_many_arguments)]
    pub fn import(
        context: ImportContext<'_>,
        mappings: &Mappings,
        windows: &Windows<&LazyWindowStartVec>,
        price: &Price,
        supply: &ReadableBoxedVec<Height, Sats>,
        age: &Age,
        cost_basis: &CostBasisVecs,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let under_1h = &age.ranges.under_1h;
        let db = STORAGE.open_database(context, 20_000_000)?;
        let version = STORAGE.schema_version();
        let spot = price.spot.cents.height.read_only_boxed_clone();
        let columns = AgeAggregate::try_from_fn(|id| Columns::import(&db, id, version, mappings))?;
        let cohorts = AgeAggregate::try_build(&Imports {
            db: &db,
            v: version,
            columns: &columns,
            mappings,
            windows,
            spot: &spot,
            cost_basis,
            under_1h_volume: under_1h.activity.transfer_volume.cents.cumulative_source(),
            under_1h_value_destroyed: under_1h.realized.value_destroyed.stored.cumulative_source(),
        })?;
        let all_market_cap = LazyIndexedVec::new(
            "aggregate_market_cap_source",
            version,
            supply,
            &spot,
            |_, sats: Sats, price| sats.value_at(price),
        )
        .read_only_boxed_clone();
        let day_models = DayModels::import(
            &db,
            version,
            mappings.height.day1.read_only_boxed_clone(),
            mappings.day1.first_height.read_only_boxed_clone(),
            open_days,
        )?;
        STORAGE.finalize_database(&db)?;
        Ok(Self {
            db,
            cohorts,
            columns,
            day_models,
            all_supply: supply.read_only_boxed_clone(),
            all_market_cap,
        })
    }
    pub fn all_chain_sources(&self) -> AllChainSources {
        AllChainSources::new(
            &self.all_supply,
            &self.all_market_cap,
            &self.cohorts.all.capital.total.cents.height,
        )
    }
    /// Each group's realized cap in cents, the whole its weighted coins' capital share divides.
    pub fn realized_caps(&self) -> AgeAggregate<ReadableBoxedVec<Height, Cents>> {
        AgeAggregate::from_fn(|id| id.select(&self.columns).cap.read_only_boxed_clone())
    }
    pub fn all_market_cap(&self) -> &ReadableBoxedVec<Height, Cents> {
        &self.all_market_cap
    }
}
