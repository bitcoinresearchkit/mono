#[macro_use]
mod collection;

mod block_result;
mod calibration;
mod compute;
mod cumulative_bucket;
mod dependencies;
mod earlier;
mod entry_supply;
mod entry_vecs;
mod floor_bands;
mod import;
mod levels;
mod measures;
mod mode_vecs;
mod modes;
mod percentiles;
mod price_band_id;
mod price_bands;

pub use dependencies::Dependencies;

use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_traversable::Traversable;
use bitview_urpd::UrpdWalk;
use bitview_primitives::Day1;
use brk_types::{Height, Version};
use vecdb::{Database, ReadableBoxedVec, Rw, StorageMode};

use block_result::BlockResult;
use calibration::{Calibration, LossShares};
use cumulative_bucket::CumulativeBucket;
use earlier::EarlierIds;
use entry_supply::{EntrySupply, Holding};
use entry_vecs::EntryVecs;
use floor_bands::{BAND_FLOORS, FloorBandId, FloorBands};
use levels::{LevelId, Levels};
use measures::{MeasureId, Measures};
use mode_vecs::{MeasureVecs, ModeVecs};
use modes::{MODE_COUNT, ModeId, Modes, Thresholds};
use percentiles::{LossPercentileId, Percentiles, ProfitPercentiles};
use price_band_id::PriceBandId;
use price_bands::PriceBands;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("bedrock"), Version::new(19));
pub const ID: PluginId = STORAGE.id();

#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    #[traversable(skip)]
    day_of_height: ReadableBoxedVec<Height, Day1>,
    #[traversable(skip)]
    first_height: ReadableBoxedVec<Day1, Height>,
    calibration: M::WriteOnly<Option<Calibration>>,
    walk: M::WriteOnly<UrpdWalk<Vec<CumulativeBucket>>>,
    entry_supply: M::WriteOnly<EntrySupply>,

    #[traversable(flatten, priced)]
    #[traversable(lead = "Bedrock: price floors where holders' losses would reach their historic extremes.")]
    modes: Modes<ModeVecs<M>>,
}
