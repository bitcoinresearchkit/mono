use std::cell::OnceCell;

use bitview_compute::{prepare_days, write_locked};
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::{Date, Day1, genesis_day};
use bitview_traversable::Traversable;
use bitview_vecs::{DayVec, OpenDayBook};
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Dollars, Height, Version};
use vecdb::{
    AnyVec, Database, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Rw, StorageMode,
    VecIndex,
};

const VERSION: Version = Version::TWO;
/// The first day fitted, and the first month with a fit: three years of days.
const FIT_FROM: (u16, u8, u8) = (2013, 1, 1);
const FIRST_FIT: (u16, u8, u8) = (2016, 1, 1);
const YEAR: f64 = 365.25;
/// The tunnel's edges, as shares of the weighted distances below them, and the weights' half-life.
const LOW: f64 = 0.05;
const HIGH: f64 = 0.95;
const HALF_LIFE_YEARS: f64 = 2.0;

/// A straight power law of Bitcoin's age fitted to the active price's 5% rarity band, with a
/// tunnel around it: lines that change once a day, served a value a day, as Pendulum's are.
#[derive(Traversable)]
pub(crate) struct PowerLaw<M: StorageMode = Rw> {
    #[traversable(flatten, unit = "A price in US dollars per bitcoin.")]
    lines: Lines<M>,
    #[traversable(skip)]
    day_of_height: ReadableBoxedVec<Height, Day1>,
    #[traversable(skip)]
    laws: Laws,
}

#[derive(Traversable)]
struct Lines<M: StorageMode = Rw> {
    /// The active price's 5% rarity band fitted as a straight power law of Bitcoin's age:
    /// `ln(price) = a + k · ln(age)`, age in years of 365.25 days from the genesis block's day
    /// (2009-01-03) to the day (UTC), by least squares on the band's daily closes from
    /// 2013-01-01. Refitted each month on the days before that month, so each value uses only
    /// days before its own month and is never redrawn. Null before 2016-01-01.
    #[traversable(
        lead = "The active price's 5% rarity band, fitted as a power law of Bitcoin's age."
    )]
    trend: M::Stored<DayVec<Dollars>>,
    /// The lower edge of the tunnel around `active_price_rarity_p5_power_law`: the law moved by
    /// the 5th percentile of the band's distance from it (in ln) over the fitted days, each day
    /// weighted by half for every two years before the month. Refitted monthly with the law.
    #[traversable(
        lead = "The lower edge of the active price's 5% rarity band's power-law tunnel."
    )]
    low: M::Stored<DayVec<Dollars>>,
    /// The upper edge of the tunnel around `active_price_rarity_p5_power_law`: the law moved by
    /// the 95th percentile of the band's distance from it (in ln) over the fitted days, each day
    /// weighted by half for every two years before the month. Refitted monthly with the law.
    #[traversable(
        lead = "The upper edge of the active price's 5% rarity band's power-law tunnel."
    )]
    high: M::Stored<DayVec<Dollars>>,
}

impl Lines {
    /// Each line with the edge it draws.
    fn each(&mut self) -> [(&mut DayVec<Dollars>, Edge); 3] {
        [
            (&mut self.trend, Edge::Trend),
            (&mut self.low, Edge::Low),
            (&mut self.high, Edge::High),
        ]
    }
}

impl PowerLaw {
    pub(crate) fn import(
        db: &Database,
        version: Version,
        mappings: &MappingsVecs,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let version = version + VERSION;
        let name = "active_price_rarity_p5_power_law";
        let line =
            |suffix: &str| DayVec::import(db, &format!("{name}{suffix}"), version, open_days);
        Ok(Self {
            lines: Lines {
                trend: line("")?,
                low: line("_low")?,
                high: line("_high")?,
            },
            day_of_height: mappings.height.day1.read_only_boxed_clone(),
            laws: Laws::default(),
        })
    }

    /// Writes the days from the one before block `from`'s on, through the band's last day, the
    /// open one. `closes` are the active price's 5% rarity band's day closes.
    pub(crate) fn compute(
        &mut self,
        closes: &impl ReadableVec<Day1, Option<Dollars>>,
        from: Height,
        exit: &Exit,
    ) -> Result<()> {
        let days = closes.len();
        let version = closes.version() + self.day_of_height.version();
        let first_day = prepare_days(
            self.lines.each().map(|(line, _)| line),
            version,
            &self.day_of_height,
            from,
            days,
            exit,
        )?;
        // A kept fit stands while the days before its month do.
        self.laws.forget_unless(version, Day1::from(first_day));
        // The closes every fit reads, from the first fitted day on: read once, and only where a
        // month is fitted.
        let fitted = OnceCell::new();
        let fitted = || {
            fitted
                .get_or_init(|| closes.collect_range_at(day_of(FIT_FROM).to_usize(), days))
                .as_slice()
        };
        for day in first_day..days {
            let open = day + 1 == days;
            let day = Day1::from(day);
            let law = self.laws.at(day, fitted);
            for (line, edge) in self.lines.each() {
                line.push_day(law.map_or(Dollars::NAN, |law| law.value(day, edge)), open);
            }
        }
        write_locked(self.lines.each().map(|(line, _)| line), exit)
    }
}

#[derive(Clone, Copy)]
enum Edge {
    Trend,
    Low,
    High,
}

/// The latest month's law, kept between updates: one fit a month, shared by the three lines.
#[derive(Default, Clone)]
struct Laws {
    month: Option<(Day1, Option<Law>)>,
    version: Version,
}

impl Laws {
    /// Forgets the kept law where the closes' version changed or the days from `first` on are
    /// rewritten and its month starts after `first` (its fit read days being rewritten).
    fn forget_unless(&mut self, version: Version, first: Day1) {
        if self.version != version || self.month.is_some_and(|(month, _)| month > first) {
            *self = Self {
                month: None,
                version,
            };
        }
    }

    /// The law in force on `day`: fitted on the band's closes before `day`'s month, none before
    /// the first fit.
    fn at<'a>(&mut self, day: Day1, closes: impl FnOnce() -> &'a [Option<Dollars>]) -> Option<Law> {
        let date = Date::from(day);
        let month = Day1::try_from(Date::new(date.year(), date.month(), 1)).ok()?;
        if month < day_of(FIRST_FIT) {
            return None;
        }
        match self.month {
            Some((kept, law)) if kept == month => law,
            _ => {
                let law = Law::fit(month, closes());
                self.month = Some((month, law));
                law
            }
        }
    }
}

#[derive(Clone, Copy)]
struct Law {
    a: f64,
    k: f64,
    low: f64,
    high: f64,
}

fn day_of((year, month, day): (u16, u8, u8)) -> Day1 {
    Day1::try_from(Date::new(year, month, day)).expect("a day after the genesis block's")
}

fn age(day: usize) -> f64 {
    (day as f64 - genesis_day().to_usize() as f64) / YEAR
}

impl Law {
    /// The law on the closes of days from 2013-01-01 to before `to` (`closes` start on
    /// 2013-01-01), none where a day has no positive close.
    fn fit(to: Day1, closes: &[Option<Dollars>]) -> Option<Self> {
        let from = day_of(FIT_FROM).to_usize();
        let points: Vec<(f64, f64)> = closes
            .get(..to.to_usize() - from)?
            .iter()
            .enumerate()
            .map(|(i, &close)| {
                let close = f64::from(close?);
                (close > 0.0).then(|| (age(from + i).ln(), close.ln()))
            })
            .collect::<Option<_>>()?;
        // Least squares on ln–ln, summed in day order.
        let (mut n, mut sx, mut sy, mut sxx, mut sxy) = (0.0, 0.0, 0.0, 0.0, 0.0);
        for &(x, y) in &points {
            n += 1.0;
            sx += x;
            sy += y;
            sxx += x * x;
            sxy += x * y;
        }
        let k = (sxy - (sx * sy) / n) / (sxx - (sx * sx) / n);
        let a = (sy - k * sx) / n;
        // Each day's distance from the law, weighted by half for every two years before `to`.
        let days = points.len();
        let mut distances: Vec<(f64, f64)> = points
            .iter()
            .enumerate()
            .map(|(i, &(x, y))| {
                let weight = 2f64.powf(-((days - i) as f64) / YEAR / HALF_LIFE_YEARS);
                (y - a - k * x, weight)
            })
            .collect();
        distances.sort_by(|p, q| p.0.total_cmp(&q.0));
        let total: f64 = distances.iter().map(|p| p.1).sum();
        // The first distance, from the bottom or the top, at which the weights passed reach the share.
        let first = |share: f64, from_top: bool| {
            let mut sum = 0.0;
            let mut at = |&(distance, weight): &(f64, f64)| {
                sum += weight;
                (sum / total >= share).then_some(distance)
            };
            if from_top {
                distances.iter().rev().find_map(&mut at)
            } else {
                distances.iter().find_map(&mut at)
            }
        };
        Some(Self {
            a,
            k,
            low: first(LOW, false)?,
            high: first(1.0 - HIGH, true)?,
        })
    }

    fn value(self, day: Day1, edge: Edge) -> Dollars {
        let shift = match edge {
            Edge::Trend => 0.0,
            Edge::Low => self.low,
            Edge::High => self.high,
        };
        Dollars::from((self.a + self.k * age(day.to_usize()).ln() + shift).exp())
    }
}
