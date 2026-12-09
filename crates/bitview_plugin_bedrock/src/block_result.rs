use bitview_cohort::{AgeAggregateId, AgeRange};
use bitview_primitives::{BoundedRatio, CentsCompact, NullableCount};
use bitview_urpd::{COST_BASIS_PRICE_DIGITS, UrpdCells};
use brk_types::Cents;

use super::{
    Calibrations, CumulativeBucket, Levels, MODE_COUNT, MeasureId, Measures,
    Modes, Percentiles, PriceBands,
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

/// One version's result at a block.
#[derive(Clone)]
pub(crate) struct Evaluated {
    pub prices: PriceBands<Cents>,
    /// How many of the 10%, 20% … 90% marks the share of the measure above the rock (rule 9's
    /// slices) whose cost basis is at or under spot is at or beyond, 0 to 9; undefined without
    /// the 95th-percentile threshold or anything above the rock.
    pub marks_at_spot: NullableCount,
}

/// One block's result per version.
pub(crate) type BlockResult = Modes<Measures<Evaluated>>;

impl BlockResult {
    pub(crate) fn undefined() -> Self {
        Self::from_versions_fn(|_, _| Evaluated {
            prices: PriceBands::from_fn(|_| Cents::NAN),
            marks_at_spot: NullableCount::NAN,
        })
    }

    /// `weights` are the awake and mobile modes' age-range weights. One walk accumulates every
    /// version's measure; each version then searches its own, under its thresholds, and places
    /// `spot` among it.
    pub(crate) fn evaluate(
        &mut self,
        calibrations: &Calibrations,
        spot: Cents,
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
        // A coin created at this block sits in the bucket of spot rounded as the URPD rounds it.
        let spot = CentsCompact::from(spot).round_to_significant(COST_BASIS_PRICE_DIGITS);
        let at_or_under_spot = scratch.partition_point(|bucket| bucket.price <= spot);
        for (mode, (results, calibrations)) in
            self.iter_mut().zip(calibrations.iter()).enumerate()
        {
            for (&measure, (result, calibrated)) in MeasureId::ALL
                .iter()
                .zip(results.iter_mut().zip(calibrations.iter()))
            {
                result.evaluate_version(
                    &calibrated.thresholds,
                    scratch,
                    at_or_under_spot,
                    |bucket| bucket.amounts.select(measure)[mode],
                );
            }
        }
    }
}

impl Evaluated {

    /// `amount` is a bucket's cumulative amount of the version's measure; the first
    /// `at_or_under_spot` buckets are at or under spot.
    fn evaluate_version(
        &mut self,
        thresholds: &Percentiles<BoundedRatio>,
        buckets: &[CumulativeBucket],
        at_or_under_spot: usize,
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
        // The bounded threshold as published, and this division order: both decide rounding at
        // the boundary.
        let loss_share = |bucket: &CumulativeBucket| (denominator - amount(bucket)) / denominator;

        // The floor's picture: the lowest price whose share in loss is no greater than the
        // threshold. The last bucket holds the whole denominator, so no share exceeds a threshold
        // there and every search ends inside its slice.
        self.prices.floor = Percentiles::from_fn(|percentile| {
            let threshold = f64::from(*thresholds.select(percentile));
            let floor = buckets.partition_point(|bucket| {
                amount(bucket) == 0.0 || loss_share(bucket) > threshold
            });
            Cents::from(buckets[floor].price)
        });

        // The rock: the buckets whose share in loss is at or beyond the 95th-percentile threshold.
        // The measure above it is what the levels and the slices split.
        let threshold = f64::from(thresholds.p95);
        let rock = buckets.partition_point(|bucket| {
            amount(bucket) == 0.0 || loss_share(bucket) >= threshold
        });
        let before = rock.checked_sub(1).map_or(0.0, |i| amount(&buckets[i]));
        let total = denominator - before;
        let above = &buckets[rock..];
        if above.is_empty() {
            return;
        }
        self.prices.cost_basis_above_p95_floor = Levels::from_fn(|percentile| {
            let target = total * *LEVEL_PERCENTILES.select(percentile);
            let index = above.partition_point(|bucket| amount(bucket) - before < target);
            Cents::from(above[index].price)
        });
        let under_spot = at_or_under_spot
            .checked_sub(1)
            .map_or(0.0, |i| amount(&buckets[i]));
        let share = (under_spot - before) / total;
        let marks = LEVEL_PERCENTILES.iter().filter(|&&mark| share >= mark).count();
        self.marks_at_spot = NullableCount::from(marks as f64);
    }
}
