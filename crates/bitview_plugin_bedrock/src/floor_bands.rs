use bitview_traversable::Traversable;
use brk_types::Cents;

use super::{LossPercentileId, MeasureId};

/// The floors that cut the bands, highest first: the five shallowest. Coins created under the
/// deeper layers are almost always none.
pub const BAND_FLOORS: [LossPercentileId; 5] = [
    LossPercentileId::P95,
    LossPercentileId::P98,
    LossPercentileId::P99,
    LossPercentileId::P99_5,
    LossPercentileId::P99_9,
];

/// The price ranges a version's floors cut below its 95th-percentile floor, highest first.
#[derive(Clone, Copy, Default, Traversable)]
pub struct FloorBands<T> {
    /// Below the 95th-percentile floor, at or above the 98th.
    #[traversable(lead = "Between the 95th- and 98th-percentile floors.")]
    pub between_p95_and_p98_floors: T,
    /// Below the 98th-percentile floor, at or above the 99th.
    #[traversable(lead = "Between the 98th- and 99th-percentile floors.")]
    pub between_p98_and_p99_floors: T,
    /// Below the 99th-percentile floor, at or above the 99.5th.
    #[traversable(lead = "Between the 99th- and 99.5th-percentile floors.")]
    pub between_p99_and_p99_5_floors: T,
    /// Below the 99.5th-percentile floor, at or above the 99.9th.
    #[traversable(lead = "Between the 99.5th- and 99.9th-percentile floors.")]
    pub between_p99_5_and_p99_9_floors: T,
    /// Below the 99.9th-percentile floor.
    #[traversable(lead = "Below the 99.9th-percentile floor.")]
    pub below_p99_9_floor: T,
}

collection!(FloorBandId for FloorBands {
    BetweenP95AndP98Floors => between_p95_and_p98_floors,
    BetweenP98AndP99Floors => between_p98_and_p99_floors,
    BetweenP99AndP99_5Floors => between_p99_and_p99_5_floors,
    BetweenP99_5AndP99_9Floors => between_p99_5_and_p99_9_floors,
    BelowP99_9Floor => below_p99_9_floor,
});

impl FloorBandId {
    /// The band `spot` sits in, from the block's [`BAND_FLOORS`]: under as many as the band's
    /// index plus one. None at or above every floor, or without floors (all are missing
    /// together).
    pub fn locate(floors: [Cents; BAND_FLOORS.len()], spot: Cents) -> Option<Self> {
        if spot.is_nan() || floors.iter().any(|floor| floor.is_nan()) {
            return None;
        }
        debug_assert!(floors.is_sorted_by(|higher, lower| higher >= lower));
        let under = floors.iter().filter(|&&floor| spot < floor).count();
        under.checked_sub(1).map(|band| Self::ALL[band])
    }

    /// The band's name in a version's ids, its measure before its floors:
    /// `between_p95_and_p98_supply_floors`.
    pub fn name_in(self, measure: MeasureId) -> String {
        let (bounds, floors) = self
            .name()
            .rsplit_once('_')
            .expect("a band's name ends in its floors");
        format!("{bounds}_{}_{floors}", measure.name())
    }
}
