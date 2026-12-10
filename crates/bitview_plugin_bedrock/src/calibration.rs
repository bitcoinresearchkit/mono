use bitview_compute::ExactOrderStats;
use bitview_primitives::{BoundedRatio, NullableCount, PartsPerMillion32};
use brk_types::{Height, Version};
use vecdb::{AnyVec, Cursor, Pco, ReadableVec, VecValue};

use super::{Calibrated, Calibrations, Measures, Modes, Percentiles};

/// The calibration's rule: a change to it recomputes every threshold, depth and price.
pub(crate) const VERSION: Version = Version::new(3);

const PERCENTILES: [f64; 7] = [0.95, 0.98, 0.99, 0.995, 0.999, 0.9999, 0.99999];

/// The first block the histories observe, the first halving's (S, block 210,000): every block
/// ranks against the blocks since, so the chain's first years, before a market price formed, set
/// no extremes.
fn rank_start() -> usize {
    brk_types::chain().halving_interval as usize
}

/// Each block's finite share per version, by its key: the number it is stored as, which orders
/// as the share does, so the histories hold those and compare them exactly.
pub type Shares = Modes<Measures<Option<u32>>>;

/// Each version's loss shares, the ranked inputs: the unweighted mode's are the holders' stored
/// shares, the weighted modes' bounded ratios.
pub struct LossShares<'a, U, W> {
    pub awake: Measures<&'a W>,
    pub mobile: Measures<&'a W>,
    pub unweighted: Measures<&'a U>,
}

impl<U, W> LossShares<'_, U, W>
where
    U: ReadableVec<Height, PartsPerMillion32>,
    W: ReadableVec<Height, BoundedRatio>,
{
    pub fn sources(&self) -> impl Iterator<Item = &dyn AnyVec> {
        let weighted = self.awake.iter().chain(self.mobile.iter());
        weighted
            .map(|&source| source as &dyn AnyVec)
            .chain(self.unweighted.iter().map(|&source| source as &dyn AnyVec))
    }

    /// Each block's shares in `from..to`, read in order.
    pub fn reader(&self, from: usize, to: usize) -> impl FnMut(usize) -> Shares + '_ {
        let mut awake = cursors(&self.awake, from, to);
        let mut mobile = cursors(&self.mobile, from, to);
        let mut unweighted = cursors(&self.unweighted, from, to);
        move |index| Modes {
            awake: read(&mut awake, index),
            mobile: read(&mut mobile, index),
            unweighted: read(&mut unweighted, index),
        }
    }

    fn histories(&self, end: usize) -> Modes<Measures<History>> {
        Modes {
            awake: histories(&self.awake, end),
            mobile: histories(&self.mobile, end),
            unweighted: histories(&self.unweighted, end),
        }
    }
}

/// A version's history: its shares' keys, and how to read a key as its share.
struct History {
    keys: ExactOrderStats<u32>,
    share: fn(u32) -> f64,
}

pub struct Calibration {
    pub(crate) end: usize,
    pub(crate) version: Version,
    histories: Modes<Measures<History>>,
    /// The day of block `end - 1`, open while blocks join it, and each version's ranks over it.
    pub(crate) day: usize,
    open_day: Modes<Measures<DayRanks>>,
}

/// A version's ranks over a day's blocks so far: its last block's, and its deepest block's, the
/// first to reach the day's highest share in loss.
#[derive(Clone, Copy)]
struct DayRanks {
    close: f64,
    low: Option<u32>,
    low_rank: f64,
}

impl DayRanks {
    const EMPTY: Self = Self {
        close: f64::NAN,
        low: None,
        low_rank: f64::NAN,
    };

    fn add(&mut self, key: Option<u32>, rank: f64) {
        self.close = rank;
        if key > self.low {
            self.low = key;
            self.low_rank = rank;
        }
    }
}

/// A version's day as published: the rank at its close, its lowest share in profit (NaN without a
/// share) and that block's rank.
#[derive(Clone, Copy)]
pub struct DayRank {
    pub close: f64,
    pub low: f64,
    pub low_rank: f64,
}

impl Calibration {
    /// The histories before block `end`, the first of `day`.
    pub fn from_sources<U, W>(
        sources: &LossShares<'_, U, W>,
        end: usize,
        day: usize,
        version: Version,
    ) -> Self
    where
        U: ReadableVec<Height, PartsPerMillion32>,
        W: ReadableVec<Height, BoundedRatio>,
    {
        Self {
            end,
            version,
            histories: sources.histories(end),
            day,
            open_day: Modes::from_versions_fn(|_, _| DayRanks::EMPTY),
        }
    }

    /// Each version's calibration before the block of `current`, its shares: every threshold over
    /// the history there is, the blocks at or beyond it, and how many `current` is at or beyond,
    /// all by exact keys. None without a share or a history.
    pub fn calibrate(&self, current: &Shares) -> Calibrations {
        Calibrations::from_versions_fn(|mode, measure| {
            let history = self.histories.version(mode, measure);
            let Some(key) = *current.version(mode, measure) else {
                return Calibrated::undefined();
            };
            if history.keys.count() == 0 {
                return Calibrated::undefined();
            }
            let keys = history.keys.percentiles(PERCENTILES);
            Calibrated {
                thresholds: Percentiles::from_fn(|id| {
                    BoundedRatio::from((history.share)(keys[id as usize]))
                }),
                block_counts: Percentiles::from_fn(|id| {
                    NullableCount::from(history.keys.at_or_above(keys[id as usize]) as f64)
                }),
                depth: NullableCount::from(
                    keys.iter().filter(|&&threshold| key >= threshold).count() as f64,
                ),
            }
        })
    }

    /// Advances past block `end`, which joins the histories from the first halving on and its
    /// day's ranks: its part of the earlier blocks with as much of its measure in loss or more (its
    /// own share in the history neither counts nor is counted), NaN without an earlier one.
    pub fn observe(&mut self, shares: Shares) {
        if self.end >= rank_start() {
            for (history, &key) in self.histories.versions_mut().zip(shares.versions()) {
                if let Some(key) = key {
                    history.keys.insert(key);
                }
            }
        }
        for (day, (history, &key)) in self
            .open_day
            .versions_mut()
            .zip(self.histories.versions().zip(shares.versions()))
        {
            let earlier = history.keys.count().saturating_sub(1);
            let rank = match key {
                Some(key) if earlier > 0 => {
                    (history.keys.at_or_above(key) - 1) as f64 / earlier as f64
                }
                _ => f64::NAN,
            };
            day.add(key, rank);
        }
        self.end += 1;
    }

    /// Each version's open day as it stands.
    pub fn day_ranks(&self) -> Modes<Measures<DayRank>> {
        Modes::from_versions_fn(|mode, measure| {
            let day = self.open_day.version(mode, measure);
            let share = self.histories.version(mode, measure).share;
            DayRank {
                close: day.close,
                low: day.low.map_or(f64::NAN, |key| 1.0 - share(key)),
                low_rank: day.low_rank,
            }
        })
    }

    /// Closes the open day, returning its ranks, and opens the next.
    pub fn close_day(&mut self) -> Modes<Measures<DayRank>> {
        let ranks = self.day_ranks();
        self.open_day = Modes::from_versions_fn(|_, _| DayRanks::EMPTY);
        self.day += 1;
        ranks
    }
}

/// A finite share's key; none for a missing one.
fn key<T>(share: T) -> Option<u32>
where
    T: Pco<NumberType = u32> + Copy,
    f64: From<T>,
{
    f64::from(share).is_finite().then(|| share.to_number())
}

/// The share a key of `T` stands for.
fn share<T>(key: u32) -> f64
where
    T: Pco<NumberType = u32>,
    f64: From<T>,
{
    f64::from(T::from_number(key).expect("a key is a stored share's number"))
}

/// Each measure's finite shares of the blocks from the first halving to `end`.
fn histories<T, V>(sources: &Measures<&V>, end: usize) -> Measures<History>
where
    T: VecValue + Pco<NumberType = u32> + Copy,
    V: ReadableVec<Height, T>,
    f64: From<T>,
{
    let start = rank_start().min(end);
    Measures::from_fn(|measure| {
        let mut keys = Vec::with_capacity(end - start);
        sources
            .select(measure)
            .for_each_range_at(start, end, |share| keys.extend(key(share)));
        History {
            keys: ExactOrderStats::from_unsorted(keys),
            share: share::<T>,
        }
    })
}

fn cursors<'a, T, V>(
    sources: &Measures<&'a V>,
    from: usize,
    to: usize,
) -> Measures<Cursor<'a, Height, T, V>>
where
    T: VecValue,
    V: ReadableVec<Height, T>,
{
    Measures::from_fn(|measure| sources.select(measure).bounded_cursor_at(from, to))
}

fn read<T, V>(
    cursors: &mut Measures<Cursor<'_, Height, T, V>>,
    index: usize,
) -> Measures<Option<u32>>
where
    T: VecValue + Pco<NumberType = u32> + Copy,
    V: ReadableVec<Height, T>,
    f64: From<T>,
{
    Measures::from_fn(|measure| cursors.select_mut(measure).get(index).and_then(key))
}
