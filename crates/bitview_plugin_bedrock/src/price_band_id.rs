use super::{LevelId, LossPercentileId, MeasureId};

/// One of a mode's price bands: a floor per loss percentile, or a level of the cost basis above
/// the 95th-percentile floor.
#[derive(Clone, Copy)]
pub enum PriceBandId {
    Floor(LossPercentileId),
    AboveFloor(LevelId),
}

impl PriceBandId {
    /// The band's id in a version of a mode, after the mode's name: its measure before its
    /// floor.
    pub fn suffix(self, measure: MeasureId) -> String {
        let measure = measure.name();
        match self {
            Self::Floor(id) => format!("{measure}_floor_{}", id.name()),
            Self::AboveFloor(id) => {
                format!("cost_basis_above_p95_{measure}_floor_{}", id.name())
            }
        }
    }
}
