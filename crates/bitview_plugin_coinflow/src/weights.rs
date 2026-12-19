use bitview_cohort::AgeRangeId;
use bitview_compute::resolve_cohort_weight;
use bitview_primitives::BoundedRatio;
use brk_types::{Height, Sats};
use vecdb::{ReadableBoxedVec, ReadableVec, StorageMode};

use crate::Vecs;

impl<M: StorageMode> Vecs<M> {
    /// Per-block URPD weight from the age range's lifetime mobility.
    pub fn urpd_weight(&self, age: AgeRangeId, height: Height, supply: Sats) -> Option<f64> {
        let sources = self.age_ranges.urpd_weight_sources();
        resolve_cohort_weight(age.select(&sources).collect_one(height), supply).map(f64::from)
    }

    /// All-supply mobile in-loss share (its rounded sats in loss over its rounded supply), for models
    /// calibrating on it.
    pub fn all_mobile_supply_in_loss_share(&self) -> &ReadableBoxedVec<Height, BoundedRatio> {
        &self.aggregate.cohorts.all.mobile.supply_in_loss_share
    }

    /// All-supply mobile capital-in-loss share (of its capital in profit and in loss together), for
    /// models calibrating on it.
    pub fn all_mobile_capital_in_loss_share(&self) -> &ReadableBoxedVec<Height, BoundedRatio> {
        &self.aggregate.cohorts.all.mobile.capital_in_loss_share
    }
}
