use std::{
    mem,
    ops::Range,
    time::{Duration, Instant},
};

use bitview_cohort::AgeRange;
use bitview_compute::{
    Inputs, WRITE_INTERVAL, day_closes, prepare_computed, prepare_days, resolve_cohort_weight,
    write_locked,
};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_primitives::{BoundedRatio, Day1, Percent, Ratio};
use bitview_urpd::COMPUTE_VERSION as URPD_COMPUTE_VERSION;
use brk_error::{OptionData, Result};
use brk_exit::Exit;
use brk_types::{Cents, Height, Sats, Version};
use log::info;
use statedb::Reader;
use vecdb::{AnyStoredVec, AnyVec, Cursor, ReadableVec, VecIndex, VecValue};

use crate::{
    BlockResult, CALIBRATION_VERSION, Calibration, DayRank, Dependencies, LossShares, Measures,
    ModeVecs, Modes, Vecs,
};

impl ComputePlugin for Vecs {
    compute_items!(Dependencies, db);

    fn compute_state(
        &mut self,
        dependencies: Self::Dependencies<'_>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let Dependencies {
            urpd,
            history,
            price,
            indexer,
            age,
            holders,
            cointime,
            coinflow,
        } = dependencies;

        let prices = &price.spot.cents.height;
        let cointime_wakefulness = cointime.age_ranges.urpd_weight_sources();
        let age_supplies = age.age_supplies();
        let coinflow_mobility = coinflow.age_ranges.urpd_weight_sources();
        let all = &holders.cohorts.all;
        let loss_shares = LossShares {
            awake: Measures {
                supply: cointime.all_awake_supply_in_loss_share(),
                capital: cointime.all_awake_capital_in_loss_share(),
            },
            mobile: Measures {
                supply: coinflow.all_mobile_supply_in_loss_share(),
                capital: coinflow.all_mobile_capital_in_loss_share(),
            },
            unweighted: Measures {
                supply: &all.supply.in_loss.share.fixed.height,
                capital: &all.capital.in_loss.share.fixed.height,
            },
        };
        let mut inputs = Inputs::new(
            urpd.version() + URPD_COMPUTE_VERSION + CALIBRATION_VERSION,
            [prices as &dyn AnyVec, age.all_supply()]
                .into_iter()
                .chain(loss_shares.sources())
                .chain(age_supplies.iter().map(|vec| *vec as &dyn AnyVec))
                .chain(cointime_wakefulness.iter().map(|vec| *vec as &dyn AnyVec))
                .chain(coinflow_mobility.iter().map(|vec| *vec as &dyn AnyVec)),
        );
        inputs.len = inputs.len.min(urpd.len());
        let source_version = inputs.version;
        let rank_version = Version::ONE
            + source_version
            + self.day_of_height.version()
            + self.first_height.version();
        let ranked_days = prepare_computed(
            day_vecs(&mut self.modes),
            rank_version,
            usize::MAX,
            context.exit(),
        )?;
        let range = inputs.prepare(
            self.modes
                .iter_mut()
                .flat_map(ModeVecs::walk_stored_mut)
                .collect::<Vec<_>>(),
            usize::from(indexer.compute_start().height),
            context.exit(),
        )?;
        let (start, end) = (range.start, range.end);
        if end - start >= WRITE_INTERVAL {
            info!(
                "Computing Bedrock for {} blocks ({start}..={})...",
                end - start,
                end - 1
            );
        }
        // The ranks resume on their own: with the walk, or before it where they are behind (new
        // or reset), observing those blocks without thresholds. They hold every closed day, and
        // the open day's blocks are observed: they're behind only before the day after them.
        let observed = self
            .first_height
            .collect_one(Day1::from(ranked_days + 1))
            .map_or(start, usize::from)
            .min(start);
        let days = self.prepare_days(observed, end, rank_version, context.exit())?;
        // A day's low needs every block of it observed in turn: the calibration kept from the
        // last update holds the open day's ranks so far, or it starts again at the day's first block.
        let mut calibration = match self.calibration.take() {
            Some(c) if c.end == observed && c.version == source_version && c.day == days.start => c,
            _ => {
                let day_start = self.first_height.collect_one_at(days.start).data()?;
                Calibration::from_sources(
                    &loss_shares,
                    day_start.into(),
                    days.start,
                    source_version,
                )
            }
        };
        // The calibrations follow the stored loss shares alone, so one sequential pass fixes them
        // and the URPD evaluation can walk in parallel.
        let mut closes = day_closes(&self.first_height, days.clone(), end)
            .into_iter()
            .peekable();
        let mut day_ranks = Vec::with_capacity(days.len());
        let mut calibrations = Vec::with_capacity(end - start);
        let mut shares_at = loss_shares.reader(calibration.end, end);
        for index in calibration.end..end {
            while closes
                .next_if(|close| close.is_none_or(|close| close < index))
                .is_some()
            {
                day_ranks.push(calibration.close_day());
            }
            let shares = shares_at(index);
            if index >= start {
                calibrations.push(calibration.calibrate(&shares));
            }
            calibration.observe(shares);
        }
        if closes.next().is_some() {
            day_ranks.push(calibration.day_ranks());
        }
        debug_assert_eq!(closes.len(), 0, "the blocks end in the open day");
        self.write_ranks(days, &day_ranks, context.exit())?;
        drop(day_ranks);
        let mut last_progress = Instant::now();
        let mut walk = mem::take(&mut self.walk);
        walk.map(
            start..end,
            urpd,
            |blocks| {
                let (from, to) = (blocks.start, blocks.end);
                Worker {
                    prices: prices.bounded_cursor_at(from, to),
                    supplies: AgeRange::from_fn(|age| {
                        age.select(&age_supplies).bounded_cursor_at(from, to)
                    }),
                    cointime: AgeRange::from_fn(|age| {
                        age.select(&cointime_wakefulness)
                            .bounded_cursor_at(from, to)
                    }),
                    coinflow: AgeRange::from_fn(|age| {
                        age.select(&coinflow_mobility).bounded_cursor_at(from, to)
                    }),
                }
            },
            |worker, scratch, height, cells| {
                let index = usize::from(height);
                let calibrations = &calibrations[index - start];
                let mut result = BlockResult::undefined();
                if calibrations
                    .versions()
                    .any(|calibrated| calibrated.thresholds.is_defined())
                {
                    let spot = worker.prices.get(index).expect("validated price range");
                    let supplies = AgeRange::from_fn(|age| {
                        age.select_mut(&mut worker.supplies)
                            .get(index)
                            .expect("validated age supply range")
                    });
                    let wakefulness = weights(index, &mut worker.cointime, &supplies);
                    let mobility = weights(index, &mut worker.coinflow, &supplies);
                    result.evaluate(
                        calibrations,
                        spot,
                        cells,
                        &[Some(&wakefulness), Some(&mobility)],
                        scratch,
                    );
                }
                Ok(result)
            },
            |height, result| {
                let calibrations = &calibrations[usize::from(height) - start];
                for ((vecs, result), calibrations) in self
                    .modes
                    .iter_mut()
                    .zip(result.iter())
                    .zip(calibrations.iter())
                {
                    vecs.push(result, calibrations);
                }
                let end_block = usize::from(height) + 1;
                if end_block.is_multiple_of(1_000)
                    && last_progress.elapsed() >= Duration::from_secs(10)
                {
                    info!(
                        "Computing Bedrock: block {height}/{}, {}/{} blocks",
                        end - 1,
                        end_block - start,
                        end - start
                    );
                    last_progress = Instant::now();
                }
                if end_block.is_multiple_of(WRITE_INTERVAL) || end_block == end {
                    write_locked(
                        self.modes.iter_mut().flat_map(ModeVecs::walk_stored_mut),
                        context.exit(),
                    )?;
                }
                Ok(())
            },
        )?;
        self.calibration = Some(calibration);
        self.walk = walk;
        drop(calibrations);
        self.compute_entry_supply(
            start,
            history,
            prices,
            &age_supplies,
            &cointime_wakefulness,
            &coinflow_mobility,
            context,
        )
    }
}

impl Vecs {
    /// The days to write once the blocks from `changed` on may have changed, before block `end`:
    /// from the day of the block before `changed` through the open day.
    fn prepare_days(
        &mut self,
        changed: usize,
        end: usize,
        version: Version,
        exit: &Exit,
    ) -> Result<Range<usize>> {
        let days = end
            .checked_sub(1)
            .map(|last| self.day_of_height.collect_one_at(last).data())
            .transpose()?
            .map_or(0, |day| day.to_usize() + 1);
        let first_day = prepare_days(
            day_vecs(&mut self.modes),
            version,
            &self.day_of_height,
            Height::from(changed),
            days,
            exit,
        )?;
        Ok(first_day..days)
    }

    /// Each of `days`' ranks, the last one open.
    fn write_ranks(
        &mut self,
        days: Range<usize>,
        ranks: &[Modes<Measures<DayRank>>],
        exit: &Exit,
    ) -> Result<()> {
        debug_assert_eq!(days.len(), ranks.len());
        let last_day = days.end.saturating_sub(1);
        for (day, ranks) in days.zip(ranks) {
            let open = day == last_day;
            for (vecs, rank) in self
                .modes
                .iter_mut()
                .flat_map(|vecs| vecs.measures.iter_mut())
                .zip(ranks.versions())
            {
                vecs.in_profit_share_rank
                    .push_day(Ratio::from(rank.close), open);
                vecs.in_profit_share_low
                    .push_day(Percent::from(rank.low * 100.0), open);
                vecs.in_profit_share_low_rank
                    .push_day(Ratio::from(rank.low_rank), open);
            }
        }
        write_locked(day_vecs(&mut self.modes), exit)
    }

    /// The entry layers' holdings, from the depths and marks at spot the walk stored,
    /// each age range under its mode's weight as the walk takes it (`supplies`, `wakefulness`,
    /// `mobility`): their own group, so each resumes from where it was written.
    #[allow(clippy::too_many_arguments)]
    fn compute_entry_supply(
        &mut self,
        max_from: usize,
        history: &Reader<'_>,
        prices: &dyn ReadableVec<Height, Cents>,
        supplies: &AgeRange<&impl ReadableVec<Height, Sats>>,
        wakefulness: &AgeRange<&impl ReadableVec<Height, BoundedRatio>>,
        mobility: &AgeRange<&impl ReadableVec<Height, BoundedRatio>>,
        context: UpdateContext<'_>,
    ) -> Result<()> {
        let inputs = Inputs::new(
            Version::ONE,
            self.modes
                .iter()
                .flat_map(|vecs| vecs.measures.iter())
                .flat_map(|vecs| [&vecs.depth_stored as &dyn AnyVec, &vecs.marks_at_spot_stored])
                .chain([prices as &dyn AnyVec, &self.timestamps])
                .chain(supplies.iter().map(|vec| *vec as &dyn AnyVec))
                .chain(wakefulness.iter().map(|vec| *vec as &dyn AnyVec))
                .chain(mobility.iter().map(|vec| *vec as &dyn AnyVec)),
        );
        let range = inputs.prepare(
            self.modes
                .iter_mut()
                .flat_map(ModeVecs::entry_stored_mut)
                .collect::<Vec<_>>(),
            max_from,
            context.exit(),
        )?;
        let mut entry_supply = mem::take(&mut self.entry_supply);
        entry_supply.resume(
            &range,
            &self.modes,
            history,
            prices,
            &self.timestamps,
        )?;
        let (from, to) = (range.start, range.end);
        let mut supplies = AgeRange::from_fn(|age| age.select(supplies).bounded_cursor_at(from, to));
        let mut wakefulness =
            AgeRange::from_fn(|age| age.select(wakefulness).bounded_cursor_at(from, to));
        let mut mobility = AgeRange::from_fn(|age| age.select(mobility).bounded_cursor_at(from, to));
        let weights_at = |height: usize| {
            let held = AgeRange::from_fn(|age| {
                age.select_mut(&mut supplies)
                    .get(height)
                    .expect("validated age supply range")
            });
            Modes {
                awake: Some(weights(height, &mut wakefulness, &held)),
                mobile: Some(weights(height, &mut mobility, &held)),
                unweighted: None,
            }
        };
        entry_supply.compute(range, history, &mut self.modes, weights_at, context.exit())?;
        self.entry_supply = entry_supply;
        Ok(())
    }
}

/// Every version's day-level vecs, as one group of their two value types.
fn day_vecs(modes: &mut Modes<ModeVecs>) -> Vec<&mut dyn AnyStoredVec> {
    modes
        .iter_mut()
        .flat_map(|vecs| vecs.measures.iter_mut())
        .flat_map(|vecs| {
            [
                &mut vecs.in_profit_share_rank as &mut dyn AnyStoredVec,
                &mut vecs.in_profit_share_low,
                &mut vecs.in_profit_share_low_rank,
            ]
        })
        .collect()
}

/// A mode's weight of each age range at `height`, read the same way by every pass: 0 for a range
/// with none yet (rule 9b).
fn weights<T, V>(
    height: usize,
    cursors: &mut AgeRange<Cursor<'_, Height, T, V>>,
    supplies: &AgeRange<Sats>,
) -> AgeRange<f64>
where
    T: VecValue,
    V: ReadableVec<Height, T>,
    f64: From<T>,
{
    AgeRange::from_fn(|age| {
        let weight = age.select_mut(cursors).get(height);
        resolve_cohort_weight(weight, *age.select(supplies)).unwrap_or(0.0)
    })
}

/// One segment's cursors.
struct Worker<P, S, T, F> {
    prices: P,
    supplies: AgeRange<S>,
    cointime: AgeRange<T>,
    coinflow: AgeRange<F>,
}
