mod block;
mod checkpoint;
mod compute;
mod dependencies;
mod gini;
mod import;
mod metrics;
mod state;

pub use dependencies::Dependencies;

use bitview_cohort::{AmountRangeId, SpendableTypeId};
use bitview_distribution::{RealizedCaps, replay::LiveState};
use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_traversable::Traversable;
use bitview_vecs::CachedSeries;
use brk_types::{OutputType, Sats, Version};
use vecdb::{Database, Rw, StorageMode};

use gini::AmountGini;
use metrics::CohortMetrics;
use state::UTXOStates;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("utxos"), Version::new(52));
pub const ID: PluginId = STORAGE.id();
const SAVED_CHECKPOINTS: u16 = 10;
const CAP_COUNT: usize = AmountRangeId::ALL.len() + SpendableTypeId::ALL.len();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE, aliases = metrics::post_quantum_aliases)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    live: M::WriteOnly<Option<LiveState<UTXOStates>>>,
    caps: M::WriteOnly<RealizedCaps<CAP_COUNT>>,
    #[traversable(flatten)]
    cohorts: CohortMetrics<M>,
    #[traversable(flatten)]
    amount_gini: AmountGini<M>,
}

impl<M: StorageMode> Vecs<M> {
    /// The supply of one spendable output type, in sats.
    pub fn type_supply(&self, output_type: OutputType) -> &CachedSeries<Sats, M> {
        &self.cohorts.types.get(output_type).supply.total.stored
    }
}
