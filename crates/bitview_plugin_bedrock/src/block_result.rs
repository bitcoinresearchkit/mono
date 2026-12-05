use bitview_cohort::{AgeAggregateId, AgeRange};
use bitview_primitives::BoundedRatio;
use bitview_urpd::UrpdCells;
use brk_types::Cents;

use super::{
    CumulativeBucket, Levels, LossPercentileId, MODE_COUNT, MeasureId, Measures, Modes,
    Percentiles, PriceBands, Thresholds,
};

const LEVEL_PERCENTILES: Levels<f64> = Levels {
    p10: 0.1,
    p20: 0.2,
    p30: 0.3,
    p40: 0.4,
    median: 0.5,
    p60: 0.6,
    p70: 0.7,
    p80: 0.8,
    p90: 0.9,
};

/// One block's prices per version.
pub(crate) type BlockResult = Modes<Measures<PriceBands<Cents>>>;

impl BlockResult {
    pub(crate) fn undefined() -> Self {
        Self::from_versions_fn(|_, _| PriceBands::from_fn(|_| Cents::NAN))
    }

    /// `weights` are the awake and mobile modes' age-range weights. One walk accumulates every
    /// version's measure; each version then searches its own, under its `thresholds`.
    pub(crate) fn evaluate(
        &mut self,
        thresholds: &Thresholds,
        cells: &UrpdCells,
        weights: &[Option<&AgeRange<f64>>; MODE_COUNT - 1],
        scratch: &mut Vec<CumulativeBucket>,
    ) {
        scratch.clear();
        let mut totals = Measures::<[f64; MODE_COUNT]>::default();
        for bucket in cells.project(weights, [AgeAggregateId::All.age_range_ids()]) {
            let price = f64::from(bucket.price);
            // The weighted modes first, in `weights`' order, then the unweighted one.
            let [[awake, mobile]] = bucket.weighted;
            let [unweighted] = bucket.raw;
            for (mode, sats) in [awake, mobile, unweighted].into_iter().enumerate() {
                let sats = u64::from(sats) as f64;
                totals.supply[mode] += sats;
                totals.capital[mode] += sats * price;
            }
            scratch.push(CumulativeBucket {
                price: bucket.price,
                amounts: totals,
            });
        }
        for (mode, (prices, thresholds)) in self.iter_mut().zip(thresholds.iter()).enumerate() {
            for (&measure, (prices, thresholds)) in MeasureId::ALL
                .iter()
                .zip(prices.iter_mut().zip(thresholds.iter()))
            {
                Self::evaluate_version(prices, thresholds, scratch, |bucket| {
                    bucket.amounts.select(measure)[mode]
                });
            }
        }
    }

    /// `amount` is a bucket's cumulative amount of the version's measure.
    fn evaluate_version(
        prices: &mut PriceBands<Cents>,
        thresholds: &Percentiles<BoundedRatio>,
        buckets: &[CumulativeBucket],
        amount: impl Fn(&CumulativeBucket) -> f64,
    ) {
        if !thresholds.is_defined() {
            return;
        }
        let Some(last) = buckets.last() else {
            return;
        };
        let denominator = amount(last);
        let zero_cost = buckets
            .first()
            .filter(|b| b.price.inner() == 0)
            .map_or(0.0, &amount);
        if denominator == zero_cost {
            return;
        }

        // The last bucket holds the whole denominator, so no share exceeds a threshold there and
        // every search below ends inside its slice.
        let mut p95_floor = 0;
        prices.floor = Percentiles::from_fn(|percentile| {
            let threshold = f64::from(*thresholds.select(percentile));
            let floor = buckets.partition_point(|bucket| {
                let held = amount(bucket);
                // The bounded threshold as published, and this division order: both decide
                // rounding at the boundary.
                held == 0.0 || (denominator - held) / denominator > threshold
            });
            if percentile == LossPercentileId::P95 {
                p95_floor = floor;
            }
            Cents::from(buckets[floor].price)
        });
        // Exclude only buckets preceding the floor; the floor itself belongs to the tail.
        let before = p95_floor
            .checked_sub(1)
            .map_or(0.0, |i| amount(&buckets[i]));
        let total = denominator - before;
        let tail = &buckets[p95_floor..];
        prices.cost_basis_above_p95_floor = Levels::from_fn(|percentile| {
            let target = total * *LEVEL_PERCENTILES.select(percentile);
            let index = tail.partition_point(|bucket| amount(bucket) - before < target);
            Cents::from(tail[index].price)
        });
    }
}
