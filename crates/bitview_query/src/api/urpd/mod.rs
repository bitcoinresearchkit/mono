use bitview_cohort::{AgeRange, AgeRangeId};
use bitview_plugin_indexer::SafeLengths;
use bitview_plugin_utxo_set::UrpdHistory;
use bitview_primitives::{Date, Day1};
use bitview_types::{UrpdAggregation, UrpdCohort, UrpdWeight};
use brk_types::{BlockHash, Height, Sats, Version};
use vecdb::{AnyVec, ReadableVec};

use crate::{Error, OptionData, Query, ReadPin, Result, check_bound};

mod entries;

use entries::UrpdHeader;

/// A URPD request resolved under one pin to the block it answers for: its identity, without
/// the distribution, which [`Query::urpd_resolved`] projects from its block's URPD cells under
/// the same pin, in the history opened here: no file is opened twice.
pub struct ResolvedUrpd {
    pin: SafeLengths,
    history: UrpdHistory,
    cohort: UrpdCohort,
    ages: &'static [AgeRangeId],
    height: Height,
    hash: BlockHash,
    aggregation: UrpdAggregation,
    weight: UrpdWeight,
    /// The summed versions of the sources the distribution reads.
    version: Version,
    settled: bool,
}

impl ResolvedUrpd {
    /// Identifies the response: the request, the block (its hash commits to the chain the
    /// distribution reconstructs) and the versions of the sources it reads.
    pub fn representation(&self) -> String {
        format!(
            "{}-{}-{}-{}-{}",
            self.version, self.cohort, self.aggregation, self.weight, self.hash
        )
    }

    /// Whether the URL pins the point below the reorg window: appends never change it.
    pub fn is_settled(&self) -> bool {
        self.settled
    }
}

impl Query {
    /// Every cohort once a UTXO set is published (none before, and none on a chain without prices,
    /// where every cohort answers no data): the aggregates, then the age bands from the youngest.
    pub fn urpd_cohorts(&self) -> Result<Vec<UrpdCohort>> {
        if bitview_vecs::first_price_height().is_none() {
            return Ok(Vec::new());
        }
        let pin = self.pin_safe_lengths()?;
        let view = self.plugins().utxo_set.view()?;
        let published = usize::from(pin.lengths().height);
        if view.len_within(published) == 0 {
            return Ok(Vec::new());
        }
        Ok(UrpdCohort::all().collect())
    }

    pub fn resolve_urpd_at(
        &self,
        cohort: UrpdCohort,
        date: Date,
        aggregation: UrpdAggregation,
        weight: UrpdWeight,
    ) -> Result<ResolvedUrpd> {
        let pin = self.pin_safe_lengths()?;
        let end = usize::from(pin.lengths().height);
        let day = Day1::try_from(date)?;
        let (heights, settled) = self.day_heights(day, end, &pin)?;
        let height = Height::from(heights.end - 1);
        self.resolve_urpd_inner(cohort, height, aggregation, weight, pin, settled)
    }

    pub fn resolve_urpd_height(
        &self,
        cohort: UrpdCohort,
        height: Height,
        aggregation: UrpdAggregation,
        weight: UrpdWeight,
    ) -> Result<ResolvedUrpd> {
        let pin = self.pin_safe_lengths()?;
        let settled = pin.lengths().is_settled(height);
        self.resolve_urpd_inner(cohort, height, aggregation, weight, pin, settled)
    }

    pub fn resolve_urpd_latest(
        &self,
        cohort: UrpdCohort,
        aggregation: UrpdAggregation,
        weight: UrpdWeight,
    ) -> Result<ResolvedUrpd> {
        let pin = self.pin_safe_lengths()?;
        let height = pin
            .lengths()
            .last_height()
            .ok_or_else(|| Error::NotFound("No published UTXO set".into()))?;
        self.resolve_urpd_inner(cohort, height, aggregation, weight, pin, false)
    }

    fn urpd_weights(
        &self,
        ages: &[AgeRangeId],
        height: Height,
        weight: UrpdWeight,
    ) -> Result<AgeRange<f64>> {
        AgeRange::try_from_fn(|age| {
            if weight == UrpdWeight::None || !ages.contains(&age) {
                return Ok(1.0);
            }
            let plugins = self.plugins();
            let supply = age
                .select(&plugins.age.ranges)
                .supply
                .total
                .value
                .sats
                .height
                .collect_one(height)
                .data()?;
            match weight {
                UrpdWeight::None => Some(1.0),
                UrpdWeight::Wakefulness => plugins.cointime.urpd_weight(age, height, supply),
                UrpdWeight::Mobility => plugins.coinflow.urpd_weight(age, height, supply),
            }
            .ok_or_else(|| Error::NotFound(format!("No {weight} weight at block {height}")))
        })
    }

    fn resolve_urpd_inner(
        &self,
        cohort: UrpdCohort,
        height: Height,
        aggregation: UrpdAggregation,
        weight: UrpdWeight,
        pin: ReadPin,
        settled: bool,
    ) -> Result<ResolvedUrpd> {
        if bitview_vecs::first_price_height().is_none() {
            return Err(Error::NoData);
        }
        let ages = cohort.age_range_ids();
        check_bound(&pin, height, pin.lengths().height)?;
        if height >= pin.lengths().height {
            return Err(Error::NotFound("Block is not published".into()));
        }
        let hash = self
            .indexer()
            .vecs()
            .blocks
            .blockhash
            .collect_one(height)
            .data()?;
        let history = self.plugins().utxo_set.urpd()?;
        Ok(ResolvedUrpd {
            version: self.urpd_version(history.version(), ages, weight),
            pin: pin.into_inner(),
            history,
            cohort,
            ages,
            height,
            hash,
            aggregation,
            weight,
            settled,
        })
    }

    /// The summed versions of the sources a distribution reads: its block's URPD cells (`base`,
    /// which covers the header's prices and timestamps), and for a weighted one the cohort's
    /// supplies and weights.
    fn urpd_version(&self, base: Version, ages: &[AgeRangeId], weight: UrpdWeight) -> Version {
        let plugins = self.plugins();
        let weights = |age: &AgeRangeId| match weight {
            UrpdWeight::None => Version::ZERO,
            UrpdWeight::Wakefulness => age
                .select(&plugins.cointime.age_ranges.urpd_weight_sources())
                .version(),
            UrpdWeight::Mobility => age
                .select(&plugins.coinflow.age_ranges.urpd_weight_sources())
                .version(),
        };
        if weight == UrpdWeight::None {
            return base;
        }
        base + ages
            .iter()
            .map(|age| {
                let supply = &age
                    .select(&plugins.age.ranges)
                    .supply
                    .total
                    .value
                    .sats
                    .height;
                supply.version() + weights(age)
            })
            .sum::<Version>()
    }

    /// Projects the distribution `resolved` selected from its block's URPD cells, under its pin,
    /// as the JSON of `Urpd`.
    pub fn urpd_resolved(&self, resolved: ResolvedUrpd) -> Result<Vec<u8>> {
        let ResolvedUrpd {
            pin,
            history,
            cohort,
            ages,
            height,
            hash,
            aggregation,
            weight,
            ..
        } = resolved;
        let pin = self.read_pin(pin);
        let weights = self.urpd_weights(ages, height, weight)?;
        let plugins = self.plugins();
        let end = usize::from(height) + 1;
        let ceiling = history.len().min(usize::from(pin.lengths().height));
        if end > ceiling {
            return Err(Error::NotFound(
                "Block is outside the published URPD history".into(),
            ));
        }
        // Unweighted, a projection needs only the cohort's total at each price.
        let unweighted = weight == UrpdWeight::None;
        let cells = history.cohort_at(end, ceiling, ages, unweighted)?;
        if cells.hash() != *hash {
            return Err(Error::Internal(
                "URPD history does not match the published chain",
            ));
        }
        let header = UrpdHeader {
            cohort,
            height,
            hash,
            date: Date::from(plugins.mappings.timestamp.monotonic.collect_one(height).data()?),
            weight,
            aggregation,
            close: plugins.price.spot.cents.height.collect_one(height).data()?,
        };
        if unweighted {
            header.build(
                cells
                    .project_buckets(aggregation, &[], [ages])
                    .map(|b| (b.label, b.price, b.raw[0])),
            )
        } else {
            header.build(
                cells
                    .project_buckets(aggregation, &[Some(&weights)], [ages])
                    .filter_map(|b| {
                        let sats = b.weighted[0][0];
                        (sats != Sats::ZERO).then_some((b.label, b.price, sats))
                    }),
            )
        }
    }
}
