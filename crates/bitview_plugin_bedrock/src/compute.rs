use std::{
    mem,
    time::{Duration, Instant},
};

use bitview_cohort::AgeRange;
use bitview_compute::{
    Inputs, WRITE_INTERVAL, day_closes, prepare_computed, prepare_days, resolve_cohort_weight,
    write_locked,
};
use bitview_plugin::{ComputePlugin, UpdateContext, compute_items};
use bitview_primitives::{BoundedRatio, Day1, Ratio};
use bitview_urpd::COMPUTE_VERSION as URPD_COMPUTE_VERSION;
use bitview_vecs::DayVec;
use brk_error::{OptionData, Result};
use brk_exit::Exit;
use brk_types::{Cents, Height, Sats, Version};
use log::info;
use statedb::Reader;
use vecdb::{AnyVec, Cursor, ReadableVec, VecIndex, VecValue};

use crate::{
    BlockResult, CALIBRATION_VERSION, Calibration, Dependencies, LossShares, Measures, ModeVecs, Modes,
    Vecs,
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
            rank_vecs(&mut self.modes),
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
        let mut calibration = self
            .calibration
            .take()
            .filter(|c| c.end == observed && c.version == source_version)
            .unwrap_or_else(|| Calibration::from_sources(&loss_shares, observed, source_version));
        // The calibrations follow the stored loss shares alone, so one sequential pass fixes them
        // and the URPD evaluation can walk in parallel.
        // The ranks from the block before, already observed: its day, open until this update, is
        // written again.
        let ranked_from = observed.saturating_sub(1);
        let mut ranks = Vec::with_capacity(end - ranked_from);
        let mut calibrations = Vec::with_capacity(end - start);
        let mut shares_at = loss_shares.reader(ranked_from, end);
        for index in ranked_from..end {
            let shares = shares_at(index);
            if index >= start {
                calibrations.push(calibration.calibrate(&shares));
            }
            if index >= observed {
                calibration.observe(shares);
            }
            ranks.push(calibration.ranks(&shares));
        }
        self.write_ranks(observed, end, &ranks, rank_version, context.exit())?;
        drop(ranks);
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
    /// Each day's rank at its last block, once the blocks from `changed` on may have changed:
    /// `ranks` end before block `end` and reach back to the block before `changed`.
    fn write_ranks(
        &mut self,
        changed: usize,
        end: usize,
        ranks: &[Modes<Measures<f64>>],
        version: Version,
        exit: &Exit,
    ) -> Result<()> {
        let Some(last) = end.checked_sub(1) else {
            return Ok(());
        };
        let last_day = self.day_of_height.collect_one_at(last).data()?.to_usize();
        let first_day = prepare_days(
            rank_vecs(&mut self.modes),
            version,
            &self.day_of_height,
            Height::from(changed),
            last_day + 1,
            exit,
        )?;
        let closes = day_closes(&self.first_height, first_day..last_day + 1, end);
        let from = end - ranks.len();
        debug_assert!(
            closes.iter().flatten().all(|&close| close >= from),
            "the ranks resume within the days they hold"
        );
        let none = Modes::from_versions_fn(|_, _| f64::NAN);
        let mut vecs = rank_vecs(&mut self.modes);
        for (day, close) in (first_day..).zip(closes) {
            let values = close.map_or(&none, |height| &ranks[height - from]);
            for (vec, &value) in vecs.iter_mut().zip(values.versions()) {
                vec.push_day(Ratio::from(value), day == last_day);
            }
        }
        write_locked(vecs, exit)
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

/// Each version's rank, in [`Modes::versions`]' order.
fn rank_vecs(modes: &mut Modes<ModeVecs>) -> Vec<&mut DayVec<Ratio>> {
    modes
        .iter_mut()
        .flat_map(|vecs| vecs.measures.iter_mut())
        .map(|vecs| &mut vecs.in_profit_share_rank)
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
