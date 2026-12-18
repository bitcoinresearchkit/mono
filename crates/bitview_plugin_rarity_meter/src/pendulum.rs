use bitview_compute::{FenwickTree, Retained, prepare_days, write_locked};
use bitview_plugin::SeriesAlias;
use bitview_plugin_coinflow::Vecs as CoinflowVecs;
use bitview_plugin_cointime::Vecs as CointimeVecs;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use bitview_primitives::{Day1, Days, Flag, Float, Mood};
use bitview_traversable::Traversable;
use bitview_vecs::{CostBasisByDollar, DayVec, OpenDayBook};
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Dollars, Height, Version};
use vecdb::{
    AnyStoredVec, AnyVec, Database, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, Rw,
    StorageMode,
};

/// Days before the index and the extremes start: with fewer behind it, a place outside a cloud
/// would be ranked against next to nothing.
const INDEXED_AFTER: usize = 365;
/// A halving cycle, in days: a day's weight doubles each, so recent cycles count more. The page's
/// run shares weigh days the same way (website/pendulum/market.js, `weight`).
const HALF_LIFE: f64 = 1461.0;
/// Log distances outside a cloud, ranked by bucket.
const BUCKETS: usize = 4096;
const WIDTH: f64 = 0.002;
/// An extreme day's place has under this share of the earlier places' weight below it, or above it.
const EXTREME: f64 = 0.01;
/// The coins' weightings, as the series' places and ids name them.
const WEIGHTINGS: [&str; 2] = ["mobile", "awake"];

fn weight(day: usize) -> f64 {
    2f64.powf(day as f64 / HALF_LIFE)
}

/// A series' id: `{weighting}_pendulum_{metric}`.
fn series_id(weighting: &str, metric: &str) -> String {
    format!("{weighting}_pendulum_{metric}")
}

/// The ids the Pendulum's series answer to besides their own, as they were called when the page
/// was the Compass: the same series, so each answers for good as its current id. Those in v0.14.0
/// keep their place in the clients; the extreme prices and the indexes at them were served
/// (bitview.space did) before any release had them, so theirs answer on the server alone.
pub(crate) fn aliases() -> Vec<SeriesAlias> {
    const RELEASED: [&str; 6] = [
        "index",
        "short_term_cloud_position",
        "long_term_cloud_position",
        "mood",
        "extreme",
        "mood_days",
    ];
    const SERVED: [&str; 4] = [
        "extreme_low_price",
        "extreme_high_price",
        "index_at_extreme_low",
        "index_at_extreme_high",
    ];
    let earlier = |weighting: &str, metric: &str| format!("{weighting}_compass_{metric}");
    let mut aliases = Vec::new();
    for weighting in WEIGHTINGS {
        for metric in RELEASED {
            aliases.push(SeriesAlias {
                path: ["compass", weighting, metric].map(str::to_owned).to_vec(),
                name: earlier(weighting, metric),
                target: series_id(weighting, metric),
            });
        }
        for metric in SERVED {
            aliases.push(SeriesAlias::server_only(
                earlier(weighting, metric),
                series_id(weighting, metric),
            ));
        }
    }
    aliases
}

/// Where the price sits against what young and old coins cost (bitview.space/pendulum): two clouds,
/// each spanning its three holder groups' 40th and 60th percentiles and average cost basis by
/// dollar, and the price above, inside or below each. Read at each day's close from that day and
/// the days before it alone; the open day's moves with its blocks.
#[derive(Traversable)]
pub struct Pendulum<M: StorageMode = Rw> {
    /// Each coin counted by how likely it is ever to be spent, so lost coins weigh little.
    #[traversable(
        lead = "Pendulum, mobile coins: each coin counted by how likely it is ever to be spent."
    )]
    mobile: PendulumSeries<M>,
    /// Each coin counted by how much of its holding time has been spent.
    #[traversable(
        lead = "Pendulum, awake coins: each coin counted by how much of its holding time has been spent."
    )]
    awake: PendulumSeries<M>,
    #[traversable(skip)]
    close: ReadableBoxedVec<Day1, Option<Dollars>>,
    #[traversable(skip)]
    day_of_height: ReadableBoxedVec<Height, Day1>,
}

/// One weighting's Pendulum.
#[derive(Traversable)]
pub struct PendulumSeries<M: StorageMode = Rw> {
    /// Where the day sits on the compass, from its two cloud positions: 0 is its Fear corner, 100
    /// its Optimism corner. Null for the first year, ranked against too few days.
    #[traversable(
        lead = "Pendulum index: 0 is the compass's Fear corner, 100 its Optimism corner."
    )]
    index: M::Stored<DayVec<Float>>,
    /// The price against the short-term cloud (coins held under 4, 5 and 6 months), -1 to 1:
    /// inside, its log place between the cloud's edges, the middle third; outside, the weighted
    /// rank of its log distance among the earlier days on that side, a day counting half as much
    /// every four years back, the outer thirds.
    #[traversable(
        lead = "Position against the short-term cloud, what young coins cost: -1 far below, 1 far above."
    )]
    short_term_cloud_position: M::Stored<DayVec<Float>>,
    /// The price against the long-term cloud (coins held over 4, 5 and 6 months), as the
    /// short-term position.
    #[traversable(
        lead = "Position against the long-term cloud, what old coins cost: -1 far below, 1 far above."
    )]
    long_term_cloud_position: M::Stored<DayVec<Float>>,
    /// The short-term cloud's lower edge: the lowest of its nine lines that day. Null while any
    /// line is missing or at zero or below.
    #[traversable(
        lead = "Pendulum short-term cloud low price: the lowest of the nine cost-basis lines of what young coins cost.",
        unit = "A price in US dollars per bitcoin."
    )]
    short_term_cloud_low_price: M::Stored<DayVec<Dollars>>,
    /// The short-term cloud's higher edge: the highest of its nine lines that day.
    #[traversable(
        lead = "Pendulum short-term cloud high price: the highest of the nine cost-basis lines of what young coins cost.",
        unit = "A price in US dollars per bitcoin."
    )]
    short_term_cloud_high_price: M::Stored<DayVec<Dollars>>,
    /// The long-term cloud's lower edge, as the short-term cloud's.
    #[traversable(
        lead = "Pendulum long-term cloud low price: the lowest of the nine cost-basis lines of what old coins cost.",
        unit = "A price in US dollars per bitcoin."
    )]
    long_term_cloud_low_price: M::Stored<DayVec<Dollars>>,
    /// The long-term cloud's higher edge.
    #[traversable(
        lead = "Pendulum long-term cloud high price: the highest of the nine cost-basis lines of what old coins cost.",
        unit = "A price in US dollars per bitcoin."
    )]
    long_term_cloud_high_price: M::Stored<DayVec<Dollars>>,
    /// The day's mood, the price above, inside or below each cloud: 0 Optimism, 1 Calm, 2 Anxiety
    /// (above the long-term cloud; above, inside, below the short-term one), 3 Hope, 4 Doubt,
    /// 5 Worry (inside the long-term one), 6 Relief, 7 Apathy, 8 Fear (below it). A day missing
    /// its inputs keeps the day before's.
    #[traversable(
        lead = "Pendulum mood: 0 Optimism to 8 Fear, by the price above, inside or below each cloud."
    )]
    mood: M::Stored<DayVec<Mood>>,
    /// 1 when the day's position against either cloud is in the outer 1% of the earlier days'
    /// positions, either way: those below it, or those above it, hold under 1% of all their
    /// weight, days weighted as the positions weigh them. Null for the first year.
    #[traversable(
        lead = "Pendulum extreme: 1 when under 1% of the earlier days, by weight, sat lower than the day, or higher, against either cloud."
    )]
    extreme: M::Stored<DayVec<Flag>>,
    /// The highest close at or under which the day would be extreme low, with its clouds and the
    /// earlier days as they are: the higher of the two clouds' own. Null for the first year, or
    /// when no price would be. The open day's moves with its blocks, as the clouds do.
    #[traversable(
        lead = "Pendulum extreme low price: the day turns extreme at or under this close.",
        unit = "A price in US dollars per bitcoin."
    )]
    extreme_low_price: M::Stored<DayVec<Dollars>>,
    /// The lowest close at or over which the day would be extreme high, as the low price: the
    /// lower of the two clouds' own.
    #[traversable(
        lead = "Pendulum extreme high price: the day turns extreme at or over this close.",
        unit = "A price in US dollars per bitcoin."
    )]
    extreme_high_price: M::Stored<DayVec<Dollars>>,
    /// The index the day would read if it closed at its extreme low price.
    #[traversable(lead = "Pendulum index at the extreme low price: where extreme low starts.")]
    index_at_extreme_low: M::Stored<DayVec<Float>>,
    /// The index the day would read if it closed at its extreme high price.
    #[traversable(lead = "Pendulum index at the extreme high price: where extreme high starts.")]
    index_at_extreme_high: M::Stored<DayVec<Float>>,
    /// Days into the mood's current run so far, the day itself included; never the run's final
    /// length.
    #[traversable(lead = "Days in the mood so far: the current run's days up to the day.")]
    mood_days: M::Stored<DayVec<Days>>,
    /// The short-term cloud's nine lines, then the long-term cloud's.
    #[traversable(skip)]
    lines: [[ReadableBoxedVec<Day1, Option<Dollars>>; 9]; 2],
    /// The closed days folded so far, kept between updates.
    folded: M::WriteOnly<Retained<Folded>>,
}

impl Pendulum {
    pub(crate) fn import(
        db: &Database,
        version: Version,
        mappings: &MappingsVecs,
        cointime: &CointimeVecs,
        coinflow: &CoinflowVecs,
        price: &PriceVecs,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let (mobile, awake) = (&coinflow.aggregate.cohorts, &cointime.aggregate.cohorts);
        let mobile = [
            [&mobile.under_4m, &mobile.sth, &mobile.under_6m]
                .map(|c| &c.mobile.cost_basis.by_dollar),
            [&mobile.over_4m, &mobile.lth, &mobile.over_6m].map(|c| &c.mobile.cost_basis.by_dollar),
        ];
        let awake = [
            [&awake.under_4m, &awake.sth, &awake.under_6m].map(|c| &c.awake.cost_basis.by_dollar),
            [&awake.over_4m, &awake.lth, &awake.over_6m].map(|c| &c.awake.cost_basis.by_dollar),
        ];
        Ok(Self {
            mobile: PendulumSeries::import(db, "mobile", version, mobile, open_days)?,
            awake: PendulumSeries::import(db, "awake", version, awake, open_days)?,
            close: price.spot.usd.day1.read_only_boxed_clone(),
            day_of_height: mappings.height.day1.read_only_boxed_clone(),
        })
    }

    /// Writes the days from the one before block `from`'s on.
    pub(crate) fn compute(&mut self, from: Height, exit: &Exit) -> Result<()> {
        let version = Version::ONE + self.close.version() + self.day_of_height.version();
        for series in [&mut self.mobile, &mut self.awake] {
            series.compute(from, &self.day_of_height, &self.close, version, exit)?;
        }
        Ok(())
    }
}

impl PendulumSeries {
    fn import(
        db: &Database,
        weighting: &str,
        version: Version,
        clouds: [[&CostBasisByDollar; 3]; 2],
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let name = |metric: &str| series_id(weighting, metric);
        let lines = clouds.map(|groups| {
            let mut lines = groups.iter().flat_map(|by_dollar| {
                [
                    by_dollar.percentiles.p40.usd.day1.read_only_boxed_clone(),
                    by_dollar.percentiles.p60.usd.day1.read_only_boxed_clone(),
                    by_dollar.avg.usd.day1.read_only_boxed_clone(),
                ]
            });
            std::array::from_fn(|_| lines.next().unwrap())
        });
        Ok(Self {
            index: DayVec::import(db, &name("index"), version, open_days)?,
            short_term_cloud_position: DayVec::import(
                db,
                &name("short_term_cloud_position"),
                version,
                open_days,
            )?,
            long_term_cloud_position: DayVec::import(
                db,
                &name("long_term_cloud_position"),
                version,
                open_days,
            )?,
            short_term_cloud_low_price: DayVec::import(
                db,
                &name("short_term_cloud_low_price"),
                version,
                open_days,
            )?,
            short_term_cloud_high_price: DayVec::import(
                db,
                &name("short_term_cloud_high_price"),
                version,
                open_days,
            )?,
            long_term_cloud_low_price: DayVec::import(
                db,
                &name("long_term_cloud_low_price"),
                version,
                open_days,
            )?,
            long_term_cloud_high_price: DayVec::import(
                db,
                &name("long_term_cloud_high_price"),
                version,
                open_days,
            )?,
            mood: DayVec::import(db, &name("mood"), version, open_days)?,
            extreme: DayVec::import(db, &name("extreme"), version, open_days)?,
            extreme_low_price: DayVec::import(db, &name("extreme_low_price"), version, open_days)?,
            extreme_high_price: DayVec::import(
                db,
                &name("extreme_high_price"),
                version,
                open_days,
            )?,
            index_at_extreme_low: DayVec::import(
                db,
                &name("index_at_extreme_low"),
                version,
                open_days,
            )?,
            index_at_extreme_high: DayVec::import(
                db,
                &name("index_at_extreme_high"),
                version,
                open_days,
            )?,
            mood_days: DayVec::import(db, &name("mood_days"), version, open_days)?,
            lines,
            folded: Default::default(),
        })
    }

    fn compute(
        &mut self,
        from: Height,
        day_of_height: &ReadableBoxedVec<Height, Day1>,
        close: &ReadableBoxedVec<Day1, Option<Dollars>>,
        version: Version,
        exit: &Exit,
    ) -> Result<()> {
        let end = self
            .lines
            .as_flattened()
            .iter()
            .map(AnyVec::len)
            .fold(close.len(), usize::min);
        if end == 0 {
            return Ok(());
        }
        let version = version
            + self
                .lines
                .as_flattened()
                .iter()
                .map(AnyVec::version)
                .sum::<Version>();
        let start_day = prepare_days(self.outputs(), version, day_of_height, from, end, exit)?;
        // Continued from the open day it stopped at, else rebuilt from the first day (restart, a
        // rewrite into an earlier day, new version).
        let (first, mut folded) = self.folded.resume(start_day, version, Folded::new);
        let closes = close.collect_range_at(first, end);
        let lines = self
            .lines
            .as_flattened()
            .iter()
            .map(|line| line.collect_range_at(first, end))
            .collect::<Vec<_>>();
        for (at, day) in (first..end).enumerate() {
            let clouds = [0, 1].map(|cloud| cloud_edges(cloud, |k| lines[k][at]));
            let today = folded.read(day, Inputs::of(closes[at], clouds));
            // Extremes are searched for the days written only.
            if day >= start_day {
                let open = day + 1 == end;
                self.push(
                    today.as_ref().map(|today| (today, folded.extremes(today))),
                    clouds,
                    open,
                );
            }
            // The last day may have more blocks to come: published, not folded.
            if day + 1 < end
                && let Some(today) = &today
            {
                folded.fold(today);
            }
        }
        write_locked(self.outputs(), exit)?;
        self.folded.keep(end - 1, version, folded);
        Ok(())
    }

    /// Pushes the next day, `open` for the tip's, with its clouds' edges as read: they are
    /// published on days that have no mood too.
    fn push(
        &mut self,
        day: Option<(&Day, Option<Extremes>)>,
        clouds: [Option<[f64; 2]>; 2],
        open: bool,
    ) {
        for (edges, [low, high]) in clouds.iter().zip([
            [
                &mut self.short_term_cloud_low_price,
                &mut self.short_term_cloud_high_price,
            ],
            [
                &mut self.long_term_cloud_low_price,
                &mut self.long_term_cloud_high_price,
            ],
        ]) {
            let [from, to] = edges.unwrap_or([f64::NAN; 2]);
            low.push_day(Dollars::from(from), open);
            high.push_day(Dollars::from(to), open);
        }
        let Some((day, extremes)) = day else {
            self.index.push_day(Float::from(f64::NAN), open);
            self.short_term_cloud_position
                .push_day(Float::from(f64::NAN), open);
            self.long_term_cloud_position
                .push_day(Float::from(f64::NAN), open);
            self.mood.push_day(Mood::NAN, open);
            self.push_extremes(None, open);
            self.mood_days.push_day(Days::from(f64::NAN), open);
            return;
        };
        let [x, y] = day.places.map(|place| place.value);
        let index = if day.indexed { index([x, y]) } else { f64::NAN };
        self.index.push_day(Float::from(index), open);
        self.short_term_cloud_position
            .push_day(Float::from(f64::from(x)), open);
        self.long_term_cloud_position
            .push_day(Float::from(f64::from(y)), open);
        self.mood.push_day(Mood::new(day.mood), open);
        self.push_extremes(extremes, open);
        self.mood_days
            .push_day(Days::from((day.day + 1 - day.run_start) as f64), open);
    }

    fn push_extremes(&mut self, extremes: Option<Extremes>, open: bool) {
        let Some(Extremes { extreme, low, high }) = extremes else {
            self.extreme.push_day(Flag::NAN, open);
            for prices in [&mut self.extreme_low_price, &mut self.extreme_high_price] {
                prices.push_day(Dollars::NAN, open);
            }
            for index in [
                &mut self.index_at_extreme_low,
                &mut self.index_at_extreme_high,
            ] {
                index.push_day(Float::from(f64::NAN), open);
            }
            return;
        };
        self.extreme.push_day(Flag::new(i8::from(extreme)), open);
        self.extreme_low_price.push_day(Dollars::from(low.0), open);
        self.extreme_high_price
            .push_day(Dollars::from(high.0), open);
        self.index_at_extreme_low.push_day(Float::from(low.1), open);
        self.index_at_extreme_high
            .push_day(Float::from(high.1), open);
    }

    fn outputs(&mut self) -> [&mut dyn AnyStoredVec; 14] {
        [
            &mut self.index,
            &mut self.short_term_cloud_position,
            &mut self.long_term_cloud_position,
            &mut self.short_term_cloud_low_price,
            &mut self.short_term_cloud_high_price,
            &mut self.long_term_cloud_low_price,
            &mut self.long_term_cloud_high_price,
            &mut self.mood,
            &mut self.extreme,
            &mut self.extreme_low_price,
            &mut self.extreme_high_price,
            &mut self.index_at_extreme_low,
            &mut self.index_at_extreme_high,
            &mut self.mood_days,
        ]
    }
}

/// A day's close and its clouds' edges, bottom then top: the short-term cloud, then the long-term.
#[derive(Clone, Copy)]
struct Inputs {
    close: f64,
    clouds: [[f64; 2]; 2],
}

/// A cloud's edges that day, bottom then top: the lowest and the highest of its nine lines (the
/// short-term cloud's are lines 0 to 8, the long-term's 9 to 17). `None` with a line missing or
/// not above zero.
fn cloud_edges(cloud: usize, line: impl Fn(usize) -> Option<Dollars>) -> Option<[f64; 2]> {
    (0..9).try_fold([f64::INFINITY, f64::NEG_INFINITY], |[low, high], k| {
        let value = f64::from(line(9 * cloud + k)?);
        (value > 0.0).then_some([low.min(value), high.max(value)])
    })
}

impl Inputs {
    /// `None` without a price or with a cloud missing: no mood that day.
    fn of(close: Option<Dollars>, clouds: [Option<[f64; 2]>; 2]) -> Option<Self> {
        let close = Some(f64::from(close?)).filter(|&close| close > 0.0)?;
        let [short, long] = clouds;
        Some(Self {
            close,
            clouds: [short?, long?],
        })
    }

    /// 1 above the cloud, 0 inside, -1 below.
    fn side(&self, cloud: usize) -> i8 {
        let [low, high] = self.clouds[cloud];
        if self.close > high {
            1
        } else if self.close < low {
            -1
        } else {
            0
        }
    }
}

/// A day's place against one cloud, and where an outside one is ranked: its side (0 above, 1
/// below) and bucket.
#[derive(Clone, Copy)]
struct Place {
    value: f32,
    outside: Option<(usize, usize)>,
}

/// A day as read: its inputs (the day before's when it has none), mood, places and run.
struct Day {
    day: usize,
    inputs: Inputs,
    mood: i8,
    places: [Place; 2],
    indexed: bool,
    run_start: usize,
}

/// Where a day turns extreme: whether its close does, and each side's price with the index read
/// there (NaN where no price would).
struct Extremes {
    extreme: bool,
    low: (f64, f64),
    high: (f64, f64),
}

/// The index from the two cloud places.
fn index(places: [f32; 2]) -> f64 {
    25.0 * (f64::from(places[0]) + f64::from(places[1]) + 2.0)
}

/// The first bucket at which `holds` does, it holding from there on; `BUCKETS` if none.
fn first_bucket(holds: impl Fn(usize) -> bool) -> usize {
    let (mut low, mut high) = (0, BUCKETS);
    while low < high {
        let mid = (low + high) / 2;
        if holds(mid) {
            high = mid;
        } else {
            low = mid + 1;
        }
    }
    low
}

/// The highest price at which `holds` does, `holds` holding at every price under it and not at
/// infinity. Positive floats order as their bits do, so the guess is widened to a bracket by
/// doubling steps in bits, then bisected: about twice the log of its distance in ulps, however
/// wide the plateau `place`'s f32 rounding leaves.
fn settle(guess: f64, holds: impl Fn(f64) -> bool) -> f64 {
    let at = |bits: u64| holds(f64::from_bits(bits));
    let infinity = f64::INFINITY.to_bits();
    let guess = guess.to_bits();
    let (mut under, mut over) = (guess, guess);
    let mut reach = 1;
    if at(guess) {
        while over < infinity && at(over) {
            under = over;
            over = over.saturating_add(reach).min(infinity);
            reach *= 2;
        }
    } else {
        while under > 0 && !at(under) {
            over = under;
            under = under.saturating_sub(reach);
            reach *= 2;
        }
    }
    while over - under > 1 {
        let mid = under + (over - under) / 2;
        if at(mid) {
            under = mid;
        } else {
            over = mid;
        }
    }
    f64::from_bits(under)
}

/// The extreme edge of places walked from one end: the last place, in walking order, with under
/// the extreme share of `mass` beyond it. A place at or past it, either way, is extreme.
fn edge<'a>(places: impl Iterator<Item = &'a (f32, f64)>, mass: f64) -> f32 {
    let (mut edge, mut beyond) = (f32::NAN, 0.0);
    for &(value, weight) in places {
        if value != edge {
            if beyond / mass >= EXTREME {
                break;
            }
            edge = value;
        }
        beyond += weight;
    }
    edge
}

/// What the Pendulum keeps of the closed days before the next one it reads.
#[derive(Clone)]
struct Folded {
    /// The first day with a mood.
    first: Option<usize>,
    last: Option<Inputs>,
    /// Each cloud's outside distances by bucket, above and below, and their total weights.
    ranks: [[FenwickTree<f64>; 2]; 2],
    totals: [[f64; 2]; 2],
    /// Each cloud's earlier places and their weights, sorted by place, for the extremes.
    places: [Vec<(f32, f64)>; 2],
    mass: f64,
    /// The last mood and the first day of its run.
    run: (i8, usize),
}

impl Folded {
    fn new() -> Self {
        Self {
            first: None,
            last: None,
            ranks: std::array::from_fn(|_| std::array::from_fn(|_| FenwickTree::new(BUCKETS))),
            totals: [[0.0; 2]; 2],
            places: Default::default(),
            mass: 0.0,
            run: (0, 0),
        }
    }

    /// `day` against the days folded before it; `None` before the first day with a mood.
    fn read(&self, day: usize, inputs: Option<Inputs>) -> Option<Day> {
        let inputs = inputs.or(self.last)?;
        let first = self.first.unwrap_or(day);
        let mood = (1 - inputs.side(1)) * 3 + (1 - inputs.side(0));
        let places = [0, 1].map(|cloud| self.place(inputs.close, &inputs, cloud));
        let indexed = day >= first + INDEXED_AFTER;
        let run_start = if self.first.is_some() && self.run.0 == mood {
            self.run.1
        } else {
            day
        };
        Some(Day {
            day,
            inputs,
            mood,
            places,
            indexed,
            run_start,
        })
    }

    /// Where `today` turns extreme, once indexed. A place is extreme when the earlier places
    /// below it, or above it, hold under the extreme share of their weight: at or past its
    /// cloud's edge on that side. Each edge is then a price, searched on the cloud's ranks; the
    /// low price is the higher of the clouds' (a falling price meets it first), the high price
    /// the lower.
    fn extremes(&self, today: &Day) -> Option<Extremes> {
        if !today.indexed {
            return None;
        }
        let inputs = &today.inputs;
        let (mut extreme, mut low, mut high) = (false, 0.0f64, f64::INFINITY);
        for (cloud, (place, earlier)) in today.places.iter().zip(&self.places).enumerate() {
            let [low_edge, high_edge] = [
                edge(earlier.iter(), self.mass),
                edge(earlier.iter().rev(), self.mass),
            ];
            extreme |= place.value <= low_edge || place.value >= high_edge;
            low = low.max(self.highest(inputs, cloud, low_edge));
            // The lowest price at or over the high edge is the next one up from the highest under
            // it; none under it (0) leaves every price there, read as none like the other ends.
            let under = self.highest(inputs, cloud, high_edge.next_down());
            high = high.min(if under > 0.0 { under.next_up() } else { 0.0 });
        }
        let at = |price: f64| {
            if price > 0.0 && price.is_finite() {
                (
                    price,
                    index([0, 1].map(|cloud| self.place(price, inputs, cloud).value)),
                )
            } else {
                (f64::NAN, f64::NAN)
            }
        };
        Some(Extremes {
            extreme,
            low: at(low),
            high: at(high),
        })
    }

    /// The highest price at which `cloud`'s place is at or under `target`, the day's clouds and
    /// ranks held: 0 if none is, infinity if every one is. Places rise with the price, so each
    /// side of the cloud is one search over buckets and inside it the log place inverted, then
    /// settled on `place` itself to the exact price.
    fn highest(&self, inputs: &Inputs, cloud: usize, target: f32) -> f64 {
        let [low, high] = inputs.clouds[cloud];
        let at_or_under = |price: f64| self.place(price, inputs, cloud).value <= target;
        let guess = if !at_or_under(low) {
            // Below the cloud, each bucket further down ranks lower.
            let bucket = first_bucket(|bucket| self.outside(cloud, 1, bucket) <= target);
            if bucket == BUCKETS {
                return 0.0;
            }
            low * (-(bucket as f64) * WIDTH).exp()
        } else if at_or_under(high) {
            // Above it, from the first bucket that ranks over the target, the next price down.
            let bucket = first_bucket(|bucket| self.outside(cloud, 0, bucket) > target);
            if bucket == BUCKETS {
                return f64::INFINITY;
            }
            high * (bucket as f64 * WIDTH).exp()
        } else {
            low * ((f64::from(target) + 1.0 / 3.0) * 1.5 * (high / low).ln()).exp()
        };
        settle(guess, at_or_under)
    }

    /// Inside a cloud the middle third by log place between its edges; outside, the outer third
    /// by weighted rank among the earlier days on that side.
    fn place(&self, price: f64, inputs: &Inputs, cloud: usize) -> Place {
        let [low, high] = inputs.clouds[cloud];
        if price >= low && price <= high {
            let value = if high > low {
                -1.0 / 3.0 + ((2.0 / 3.0) * (price / low).ln()) / (high / low).ln()
            } else {
                0.0
            };
            return Place {
                value: value as f32,
                outside: None,
            };
        }
        let side = usize::from(price < low);
        let distance = if side == 1 { low / price } else { price / high };
        let bucket = ((distance.ln() / WIDTH).floor() as usize).min(BUCKETS - 1);
        Place {
            value: self.outside(cloud, side, bucket),
            outside: Some((side, bucket)),
        }
    }

    /// The place of a distance in `bucket` on `side` of `cloud` (0 above, 1 below).
    fn outside(&self, cloud: usize, side: usize, bucket: usize) -> f32 {
        let total = self.totals[cloud][side];
        let rank = if total > 0.0 {
            self.ranks[cloud][side].prefix_sum(bucket) / total
        } else {
            0.5
        };
        let sign = if side == 1 { -1.0 } else { 1.0 };
        (sign * (1.0 / 3.0 + (2.0 / 3.0) * rank)) as f32
    }

    fn fold(&mut self, today: &Day) {
        let w = weight(today.day);
        self.first.get_or_insert(today.day);
        self.last = Some(today.inputs);
        for (cloud, place) in today.places.iter().enumerate() {
            if let Some((side, bucket)) = place.outside {
                self.ranks[cloud][side].add(bucket, &w);
                self.totals[cloud][side] += w;
            }
            let places = &mut self.places[cloud];
            let at = places.partition_point(|&(value, _)| value <= place.value);
            places.insert(at, (place.value, w));
        }
        self.mass += w;
        self.run = (today.mood, today.run_start);
    }
}
