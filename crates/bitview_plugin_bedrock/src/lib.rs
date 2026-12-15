#[macro_use]
mod collection;

mod block_result;
mod calibration;
mod compute;
mod cumulative_bucket;
mod dependencies;
mod earlier;
mod entry_layers;
mod entry_supply;
mod entry_vecs;
mod import;
mod levels;
mod measures;
mod mode_vecs;
mod modes;
mod percentiles;
mod price_band_id;
mod price_bands;

pub use dependencies::Dependencies;

use bitview_plugin::{Plugin, PluginId, PluginStorage, SeriesAlias};
use bitview_traversable::Traversable;
use bitview_urpd::UrpdWalk;
use bitview_primitives::Day1;
use brk_types::{Height, Timestamp, Version};
use vecdb::{Database, ReadableBoxedVec, Rw, StorageMode};

use block_result::{BlockResult, Evaluated};
use calibration::{Calibration, DayRank, LossShares, VERSION as CALIBRATION_VERSION};
use cumulative_bucket::CumulativeBucket;
use earlier::Earlier;
use entry_layers::{EntryLayerId, EntryLayers};
use entry_supply::{EntrySupply, Holding};
use entry_vecs::EntryVecs;
use levels::{LevelId, Levels};
use measures::{MeasureId, Measures};
use mode_vecs::{MeasureVecs, ModeVecs};
use modes::{Calibrated, Calibrations, MODE_COUNT, ModeId, Modes};
use percentiles::{LossPercentileId, Percentiles, ProfitPercentileId, ProfitPercentiles};
use price_band_id::PriceBandId;
use price_bands::PriceBands;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("bedrock"), Version::new(19));
pub const ID: PluginId = STORAGE.id();

/// The ids Bedrock's series answer to besides their own: v0.14.0's, and the entry layers' market
/// caps served since.
fn aliases() -> Vec<SeriesAlias> {
    let mut aliases = earlier::aliases();
    for &mode in ModeId::ALL {
        for &measure in MeasureId::ALL {
            aliases.extend(entry_vecs::market_cap_aliases(&mode.id(), measure));
        }
    }
    aliases
}

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE, aliases = aliases)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    #[traversable(skip)]
    day_of_height: ReadableBoxedVec<Height, Day1>,
    #[traversable(skip)]
    first_height: ReadableBoxedVec<Day1, Height>,
    #[traversable(skip)]
    timestamps: ReadableBoxedVec<Height, Timestamp>,
    calibration: M::WriteOnly<Option<Calibration>>,
    walk: M::WriteOnly<UrpdWalk<Vec<CumulativeBucket>>>,
    entry_supply: M::WriteOnly<EntrySupply>,

    #[traversable(flatten, priced)]
    #[traversable(lead = "Bedrock: price floors where holders' losses would reach their historic extremes.")]
    modes: Modes<ModeVecs<M>>,
}
