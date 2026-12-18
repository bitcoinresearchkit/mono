mod band;
mod block_decay_percentiles;
mod component;
mod component_price;
mod components;
mod compute;
mod dependencies;
mod extreme;
mod extremes;
mod import;
mod inner;
mod lazy_component;
mod pendulum;
mod power_law;

pub use dependencies::Dependencies;

use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_traversable::Traversable;
use brk_types::Version;
use vecdb::{Database, Rw, StorageMode};

use band::Band;
use block_decay_percentiles::{BlockDecayPercentiles, START_HEIGHT};
use component::Component;
use components::Components;
use extremes::Extremes;
use inner::RarityMeterInner;
use pendulum::Pendulum;
use power_law::PowerLaw;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("rarity_meter"), Version::new(19));
pub const ID: PluginId = STORAGE.id();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE, aliases = pendulum::aliases)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,

    /// Rarity Meter reference price. A UTXO's creation price is Bitcoin's spot
    /// price when that output was created. Realized price is
    /// `sum(creation price x unspent sats) / sum(unspent sats)`; capitalized
    /// price instead weights by creation-date value and is
    /// `sum(creation price squared x unspent sats) / sum(creation price x
    /// unspent sats)`.
    #[traversable(lead = "Rarity Meter, one reference price at a time.")]
    components: Components<M>,
    extremes: Extremes<M>,
    /// Full Rarity Meter: the local and cycle meters' 16 reference models together,
    /// showing how unusual spot price is for any of them.
    #[traversable(lead = "Rarity Meter: how rare the price is, by any of its 16 reference prices.")]
    full: RarityMeterInner<M>,
    /// Local Rarity Meter, young-coin positioning: the short-term holders' and
    /// under-six-month cohorts' realized and capitalized prices and the short-term
    /// holders' BTC- and USD-weighted median creation prices.
    #[traversable(lead = "Local Rarity Meter: how rare the price is against what young coins cost.")]
    local: RarityMeterInner<M>,
    /// Cycle Rarity Meter, long-cycle valuation: the all-chain realized and
    /// capitalized prices, the all-chain and mobile supply's BTC- and USD-weighted median
    /// creation prices, the vaulted price, True Market Mean, and the awake and mobile
    /// realized prices.
    #[traversable(lead = "Cycle Rarity Meter: how rare the price is against what the whole supply cost, over the cycle.")]
    cycle: RarityMeterInner<M>,
    /// Pendulum (bitview.space/pendulum): the price against what young and old coins cost.
    #[traversable(lead = "Pendulum: where the price sits against what young and old coins cost.")]
    pendulum: Pendulum<M>,
    // Growth (bitview.space/growth) draws these, over the floor line Bottoms ranks first.
    #[traversable(flatten)]
    power_law: PowerLaw<M>,
}
