use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, LazyPerBlock, Price, import_cached};
use brk_error::Result;
use brk_types::{Cents, Version};
use vecdb::{Database, Rw, StorageMode, WritableVec};

/// A cohort's mean creation price; `name` gives each series name from its metric
/// (`cost_basis_by_coin_avg` -> `age_1d_to_1w_cost_basis_by_coin_avg`).
#[derive(Traversable)]
pub struct CohortCostBasis<M: StorageMode = Rw> {
    /// Creation prices (spot when each output was created) of the cohort's unspent outputs,
    /// weighted by satoshis.
    by_coin: ByCoin,
    #[traversable(hidden)]
    stored: CachedSeries<Cents, M>,
}

#[derive(Clone, Traversable)]
struct ByCoin {
    /// The price is undefined (null) while the cohort holds no supply.
    #[traversable(
        lead = "Realized price: the average price at which the coins now held last moved (realized cap divided by supply)."
    )]
    avg: Price<LazyPerBlock<Cents>>,
    /// The price is undefined (null) while the cohort holds no supply.
    #[traversable(
        lead = "Realized price: the average price at which the coins now held last moved (realized cap divided by supply)."
    )]
    realized_price: Price<LazyPerBlock<Cents>>,
}

impl CohortCostBasis {
    pub fn import(
        db: &Database,
        name: impl Fn(&str) -> String,
        version: Version,
        mappings: &MappingsVecs,
    ) -> Result<Self> {
        let stored = import_cached(db, &name("cost_basis_by_coin_avg_cents"), version, mappings)?;
        let price =
            |metric: &str| Price::from_height_source(&name(metric), version, &stored, mappings);
        Ok(Self {
            by_coin: ByCoin {
                avg: price("cost_basis_by_coin_avg"),
                realized_price: price("realized_price"),
            },
            stored,
        })
    }

    #[inline(always)]
    pub fn push(&mut self, avg: Cents) {
        self.stored.push(avg);
    }
}
