use std::{io, ops::Range, path::Path, sync::Arc};

use bitview_cohort::{AGE_RANGE_COUNT, AGE_RANGE_IDS, AgeRange, AgeRangeId};
use bitview_primitives::CentsCompact;
use bitview_types::UrpdAggregation;
use brk_error::{Error, Result};
use brk_types::{Cents, Height, Version};
use statedb::{CellHistory, Shared};

use crate::{
    ProjectedBucket,
    price_place::{GRID, PLACE_BITS, PLACE_MASK, TILE_SHIFT, TILE_SIZE},
    projection::{Projection, age_mask},
};

/// Revision of the cells' layout and meaning, part of their version.
const FORMAT: Version = Version::new(3);

/// The UTXO set's realized price distribution after every block: an age range's sats at one
/// creation-price interval is a cell, ordered by age and then descending price, kept as each block's
/// changes with periodic checkpoints. A read restores one block's cells without the origins, or
/// at the producer's last commit shares its cells.
pub struct UrpdHistory {
    cells: CellHistory,
    live: Option<Live>,
    /// The live cells as of the last commit, shared with readers.
    shared: SharedUrpd,
    /// The block being pushed's cell changes.
    changes: Vec<(u32, i64)>,
}

/// The producer's cells after the blocks it last committed, tagged with their count and
/// version: a read of that block projects them instead of restoring them.
pub type SharedUrpd = Shared<UrpdCells, (usize, Version)>;

/// Where the producer stands after its blocks, kept between updates.
struct Live {
    urpd: Arc<UrpdCells>,
    /// Each origin's price place.
    places: Vec<u32>,
}

impl UrpdHistory {
    pub fn open(path: &Path) -> Result<Self> {
        Ok(Self {
            cells: CellHistory::open(path)?,
            live: None,
            shared: SharedUrpd::default(),
            changes: Vec::new(),
        })
    }

    /// A reader of the published history; `shared` is the producer's ([`Self::shared`]).
    pub fn open_reader(path: &Path, shared: SharedUrpd) -> Result<Self> {
        Ok(Self {
            cells: CellHistory::open_reader(path)?,
            live: None,
            shared,
            changes: Vec::new(),
        })
    }

    /// The producer's shared cells, for its readers.
    pub fn shared(&self) -> SharedUrpd {
        self.shared.clone()
    }

    /// The blocks recorded.
    pub fn len(&self) -> usize {
        self.cells.len()
    }

    pub fn is_empty(&self) -> bool {
        self.cells.is_empty()
    }

    /// The summed versions of what the cells mean and are made from.
    pub fn version(&self) -> Version {
        Version::from(self.cells.version() as u32)
    }

    /// The cells after `end` blocks, reading nothing past `ceiling` blocks.
    pub(crate) fn at(&self, end: usize, ceiling: usize) -> Result<UrpdCells> {
        self.restore_ages(end, ceiling, &AGE_RANGE_IDS, false)
    }

    /// A cohort's cells after `end` blocks, reading nothing past `ceiling` blocks: the producer's
    /// shared cells when they stand there, or else the cohort's ages restored alone. `merged`, for a
    /// projection of the cohort's total, sums them into its first age's column.
    pub fn cohort_at(
        &self,
        end: usize,
        ceiling: usize,
        ages: &[AgeRangeId],
        merged: bool,
    ) -> Result<Arc<UrpdCells>> {
        // The restore's bounds, so both answer alike.
        if end <= ceiling
            && ceiling <= self.len()
            && let Some((urpd, tag)) = self.shared.get()
            && tag == (end, self.version())
        {
            return Ok(urpd);
        }
        Ok(Arc::new(self.restore_ages(end, ceiling, ages, merged)?))
    }

    /// The cells of `ages` alone after `end` blocks, all in the first one's column when `merged`.
    /// Sats are whole and every cell stays at or above zero through a restore, so a merged
    /// column holds the exact sum of the cohort's cells, nonzero where any of them is: every
    /// unweighted projection of the cohort reads the same totals. It no longer sees one cell
    /// pass below zero, which only corrupt data could do.
    fn restore_ages(
        &self,
        end: usize,
        ceiling: usize,
        ages: &[AgeRangeId],
        merged: bool,
    ) -> Result<UrpdCells> {
        let cohort = age_mask(ages);
        let first = cohort.trailing_zeros() << PLACE_BITS;
        let mut urpd = UrpdCells::default();
        urpd.hash = self.cells.restore(end, ceiling, |key, change| {
            match (key >> PLACE_BITS) as usize {
                // `add` refuses it.
                AGE_RANGE_COUNT.. => urpd.add(key, change),
                age if cohort & (1 << age) == 0 => Ok(()),
                _ if merged => urpd.add(first | (key & PLACE_MASK), change),
                _ => urpd.add(key, change),
            }
        })?;
        Ok(urpd)
    }

    /// Whether `cells`, after `end` blocks, follow the recorded chain.
    pub(crate) fn follows(&self, cells: &UrpdCells, end: usize) -> Result<bool> {
        Ok(end <= self.len() && self.cells.hash(end)? == cells.hash)
    }

    /// Moves `urpd`, the cells after `range.start` blocks, through each block of `range`,
    /// handing `each` the block's height and the cells after it. When `TILED`, maintains `tiles`
    /// incrementally alongside `urpd`.
    pub(crate) fn walk<const TILED: bool>(
        &self,
        range: Range<usize>,
        urpd: &mut UrpdCells,
        tiles: &mut UrpdTiles,
        mut each: impl FnMut(Height, &UrpdCells, &UrpdTiles) -> Result<()>,
    ) -> Result<()> {
        let mut height = range.start;
        self.cells.blocks(range, |hash, changes| {
            for &(key, change) in changes {
                urpd.add(key, change)?;
                if TILED {
                    tiles.add(
                        (key >> PLACE_BITS) as usize,
                        (!key & PLACE_MASK) as usize,
                        change,
                    );
                }
            }
            urpd.hash = hash;
            each(Height::from(height), urpd, tiles)?;
            height += 1;
            Ok(())
        })
    }

    /// Readies the record to take blocks from `from` at most, made from sources of these
    /// versions: a changed version starts the cells over. Returns the block it resumes at.
    /// Under the exit lock, as [`Self::restore`] and [`Self::commit`]: each can publish.
    pub fn begin(
        &mut self,
        from: usize,
        prices: Version,
        timestamps: Version,
        (spends, creations): (u64, u64),
    ) -> Result<usize> {
        let version = u64::from(u32::from(
            FORMAT
                + prices
                + timestamps
                + Version::from(spends as u32)
                + Version::from(creations as u32),
        ));
        // A changed version starts the cells over, and the live cells then resume nothing.
        if self.cells.version() != version {
            self.live = None;
            self.shared.take();
        }
        self.cells.validate_version(version)?;
        Ok(from.min(self.cells.len()))
    }

    /// Whether the producer still stands where its last recorded block left it.
    pub fn kept(&self) -> bool {
        self.live.is_some()
    }

    /// The producer's position after `start` blocks (the recorded ones past it dropped), the
    /// last one's hash `hash`: the cells from their own record, each block's place from `prices`.
    pub fn restore(&mut self, start: usize, hash: [u8; 32], prices: &[Cents]) -> Result<()> {
        self.live = None;
        self.shared.take();
        self.cells.truncate(start)?;
        let urpd = self.at(start, start)?;
        if urpd.hash != hash {
            return Err(Error::Internal("URPD history does not match the UTXO set history"));
        }
        self.live = Some(Live {
            urpd: Arc::new(urpd),
            places: price_places(prices)?,
        });
        // The truncate committed these blocks, and the cells just restored follow them.
        self.share();
        Ok(())
    }

    /// Records the next block, its hash `hash`, from `changes`: (age, origin, signed sats) in
    /// any order. `prices` covers every origin a change names.
    pub fn push(
        &mut self,
        hash: [u8; 32],
        prices: &[Cents],
        changes: impl IntoIterator<Item = (AgeRangeId, usize, i64)>,
    ) -> Result<()> {
        // Out while the block applies: one that fails partway is never resumed or shared.
        let mut live = (self.live.take())
            .ok_or(Error::Internal("URPD history pushed to before its restore"))?;
        // Unshared, the cells change in place; a reader still holding them keeps its copy.
        self.shared.take();
        let urpd = Arc::make_mut(&mut live.urpd);
        let places = &mut live.places;
        if places.len() < prices.len() {
            places.extend(price_places(&prices[places.len()..])?);
        }
        let cells = &mut self.changes;
        cells.clear();
        cells.extend(changes.into_iter().map(|(age, origin, sats)| {
            (cell_key(age.index(), places[origin]), sats)
        }));
        // One change per cell, by key, none zero.
        cells.sort_unstable_by_key(|&(key, _)| key);
        cells.dedup_by(|(key, sats), (kept, total)| {
            let same = key == kept;
            if same {
                *total += *sats;
            }
            same
        });
        cells.retain(|&(_, sats)| sats != 0);
        for &(key, sats) in cells.iter() {
            urpd.add(key, sats)?;
        }
        urpd.hash = hash;
        self.cells.push(urpd.hash, cells, || urpd.nonzero())?;
        self.live = Some(live);
        Ok(())
    }

    /// Commits the blocks pushed since the last commit, then shares the cells after them.
    pub fn commit(&mut self) -> Result<()> {
        self.cells.commit()?;
        self.share();
        Ok(())
    }

    /// Shares the live cells, which stand after every recorded block.
    fn share(&self) {
        if let Some(live) = &self.live {
            self.shared.set(Arc::clone(&live.urpd), (self.len(), self.version()));
        }
    }
}

// A checkpoint's first key for an age names that column's highest price. Restoring
// it can allocate the entire column before writing its balances.
fn cell_key(age: usize, place: u32) -> u32 {
    ((age as u32) << PLACE_BITS) | (PLACE_MASK ^ place)
}

/// Locate each exact origin price before any grouping or valuation.
fn price_places(prices: &[Cents]) -> Result<Vec<u32>> {
    prices
        .iter()
        .map(|&price| {
            if price.is_nan() {
                return Err(Error::Internal("unpriced block in the URPD history"));
            }
            let cents = price.inner();
            if cents >= u64::from(u32::MAX) {
                return Err(Error::Internal(
                    "URPD creation price exceeds the compact price range",
                ));
            }
            Ok(GRID.place(cents as u32))
        })
        .collect()
}

/// One block's distribution: each age range's sats over every price place, with each place's
/// nonzero ages, so a projection walks the occupied places in price order. A cohort's restore
/// holds only its ages, and an unweighted one their sum under its first age: either answers
/// projections of that cohort alone, the merged one only unweighted ones.
#[derive(Clone, Default)]
pub struct UrpdCells {
    /// Only the prefix an age has reached. Most of the full grid is above historical prices.
    amounts: [Vec<u64>; AGE_RANGE_COUNT],
    occupied: Vec<u32>,
    hash: [u8; 32],
}

// The first allocation is zero-filled by the allocator. Most checkpoint columns
// reach their final length on their first entry; a merged one grows at most once per age.
#[cold]
fn grow<T: Clone + Default>(column: &mut Vec<T>, len: usize) {
    if column.is_empty() {
        *column = vec![T::default(); len];
    } else {
        column.resize(len, T::default());
    }
}

impl UrpdCells {
    /// The hash of the block the cells follow.
    pub fn hash(&self) -> [u8; 32] {
        self.hash
    }

    fn add(&mut self, key: u32, change: i64) -> io::Result<()> {
        let age = (key >> PLACE_BITS) as usize;
        let place = (!key & PLACE_MASK) as usize;
        let column = (self.amounts.get_mut(age))
            .ok_or_else(|| io::Error::other("URPD cell outside the age ranges"))?;
        if place >= column.len() {
            if place >= GRID.len() {
                return Err(io::Error::other("URPD cell outside the price grid"));
            }
            grow(column, place + 1);
            if place >= self.occupied.len() {
                grow(&mut self.occupied, place + 1);
            }
        }
        let sats = &mut column[place];
        *sats = (sats.checked_add_signed(change))
            .ok_or_else(|| io::Error::other("URPD cell out of range"))?;
        if *sats == 0 {
            self.occupied[place] &= !(1 << age);
        } else {
            self.occupied[place] |= 1 << age;
        }
        Ok(())
    }

    fn row_count(&self, agg: UrpdAggregation) -> usize {
        let rows = GRID.rows(agg);
        rows.partition_point(|row| (row.start as usize) < self.occupied.len())
    }

    pub(crate) fn raw_row_count(&self) -> usize {
        self.row_count(UrpdAggregation::Raw)
    }

    fn row_occupied(&self, start: usize, end: usize) -> u32 {
        if start + 1 == end {
            self.occupied[start]
        } else {
            self.occupied[start..end]
                .iter()
                .fold(0, |mask, &ages| mask | ages)
        }
    }

    fn row_sats(&self, age: usize, start: usize, end: usize) -> u64 {
        if start + 1 == end {
            self.amounts[age][start]
        } else {
            let column = &self.amounts[age];
            column[start..end.min(column.len())].iter().sum()
        }
    }

    pub(crate) fn raw_row_partition_point(&self, mut pred: impl FnMut(CentsCompact) -> bool) -> usize {
        let count = self.raw_row_count();
        GRID.rows(UrpdAggregation::Raw)[..count].partition_point(|row| pred(row.raw))
    }

    /// Projects raw rows in `range`, emitting exact `BoundedRatio`-scaled weighted sats per cohort
    /// for every row with at least one occupied active age.
    pub(crate) fn project_rows_scaled<const C: usize>(
        &self,
        range: Range<usize>,
        weights: &[u32; AGE_RANGE_COUNT],
        cohorts: &[u32; C],
        active_ages: u32,
        mut emit: impl FnMut(usize, CentsCompact, [u128; C]),
    ) {
        let rows = GRID.rows(UrpdAggregation::Raw);
        let count = self.raw_row_count();
        let r_start = range.start.min(count);
        let r_end = range.end.min(count);
        for (offset, row) in rows[r_start..r_end].iter().enumerate() {
            let start = row.start as usize;
            let end = (row.end as usize).min(self.occupied.len());
            let mut occupied = self.row_occupied(start, end) & active_ages;
            if occupied == 0 {
                continue;
            }
            let mut scaled = [0u128; C];
            while occupied != 0 {
                let age = occupied.trailing_zeros() as usize;
                occupied &= occupied - 1;
                let contrib = u128::from(self.row_sats(age, start, end)) * u128::from(weights[age]);
                let age_bit = 1u32 << age;
                for (total, &cohort) in scaled.iter_mut().zip(cohorts) {
                    if cohort & age_bit != 0 {
                        *total += contrib;
                    }
                }
            }
            emit(r_start + offset, row.raw, scaled);
        }
    }

    /// Projects only the raw rows in `tile`, emitting exact `BoundedRatio`-scaled weighted sats
    /// per cohort for every row with at least one occupied active age.
    pub(crate) fn project_tile_scaled<const C: usize>(
        &self,
        tile: usize,
        weights: &[u32; AGE_RANGE_COUNT],
        cohorts: &[u32; C],
        active_ages: u32,
        emit: impl FnMut(usize, CentsCompact, [u128; C]),
    ) {
        let r_start = tile << TILE_SHIFT;
        self.project_rows_scaled(r_start..r_start + TILE_SIZE, weights, cohorts, active_ages, emit);
    }

    /// Every nonzero cell by ascending key.
    fn nonzero(&self) -> impl Iterator<Item = (u32, u64)> + '_ {
        self.amounts.iter().enumerate().flat_map(|(age, column)| {
            column
                .iter()
                .enumerate()
                .rev()
                .filter(|&(_, &sats)| sats != 0)
                .map(move |(place, &sats)| (cell_key(age, place as u32), sats))
        })
    }

    /// Projects all requested weights together, visiting each occupied price's ages once, in
    /// price order. Weighted entries keep the weights' order, a missing weight gives zero, and
    /// rounding happens after combining every age at a price.
    pub fn project<'a, const N: usize, const C: usize>(
        &'a self,
        weights: &[Option<&AgeRange<f64>>; N],
        cohorts: [&[AgeRangeId]; C],
    ) -> impl Iterator<Item = ProjectedBucket<N, C>> + 'a + use<'a, N, C> {
        self.project_buckets(UrpdAggregation::Raw, weights, cohorts)
    }

    /// Keep the raw price for valuation. Within one raw price split across requested
    /// buckets, differences of cumulative whole sats allocate its rounding remainder in
    /// price order and give the same weighted total as the raw projection.
    pub fn project_buckets<'a, const N: usize, const C: usize>(
        &'a self,
        aggregation: UrpdAggregation,
        weights: &[Option<&AgeRange<f64>>; N],
        cohorts: [&[AgeRangeId]; C],
    ) -> impl Iterator<Item = ProjectedBucket<N, C>> + 'a + use<'a, N, C> {
        let projection = Projection::new(weights, cohorts);
        let rows = GRID.rows(aggregation);
        let count = self.row_count(aggregation);
        let mut previous = None;
        rows[..count].iter().filter_map(move |row| {
            let start = if N == 0 { row.start } else { row.raw_start } as usize;
            let end = (row.end as usize).min(self.occupied.len());
            let occupied = self.row_occupied(start, end);
            let mut bucket = projection.bucket(row, occupied, |age| self.row_sats(age, start, end))?;
            if N != 0
                && aggregation != UrpdAggregation::Raw
                && let Some(prior) = previous.replace(bucket)
                && prior.price == bucket.price
            {
                for (value, prior) in bucket.raw.iter_mut().zip(prior.raw) {
                    *value -= prior;
                }
                for (values, prior) in bucket.weighted.iter_mut().zip(prior.weighted) {
                    for (value, prior) in values.iter_mut().zip(prior) {
                        *value -= prior;
                    }
                }
            }
            Some(bucket)
        })
    }
}

/// Incremental per-64-raw-row integer sums kept alongside [`UrpdCells`] only on tiled walks.
#[derive(Default)]
pub(crate) struct UrpdTiles {
    pub sats: Vec<[u64; AGE_RANGE_COUNT]>,
    pub value: Vec<[u128; AGE_RANGE_COUNT]>,
    pub ages: Vec<u32>,
}

impl UrpdTiles {
    pub fn from_cells(cells: &UrpdCells) -> Self {
        let raw_count = cells.raw_row_count();
        let num_tiles = raw_count.div_ceil(TILE_SIZE);
        let mut tiles = Self {
            sats: vec![[0; AGE_RANGE_COUNT]; num_tiles],
            value: vec![[0; AGE_RANGE_COUNT]; num_tiles],
            ages: vec![0; num_tiles],
        };
        let rows = GRID.rows(UrpdAggregation::Raw);
        for (raw_row, row) in rows[..raw_count].iter().enumerate() {
            let start = row.start as usize;
            let end = (row.end as usize).min(cells.occupied.len());
            let mut occ = cells.row_occupied(start, end);
            if occ == 0 {
                continue;
            }
            let tile = raw_row >> TILE_SHIFT;
            let price = row.raw.as_u128();
            tiles.ages[tile] |= occ;
            while occ != 0 {
                let age = occ.trailing_zeros() as usize;
                occ &= occ - 1;
                let sats = cells.row_sats(age, start, end);
                tiles.sats[tile][age] += sats;
                tiles.value[tile][age] += u128::from(sats) * price;
            }
        }
        tiles
    }

    fn add(&mut self, age: usize, place: usize, change: i64) {
        debug_assert_ne!(change, 0, "URPD tile change must be non-zero");
        let raw_row = GRID.raw_row_of(place);
        let tile = raw_row >> TILE_SHIFT;
        if tile >= self.sats.len() {
            grow(&mut self.sats, tile + 1);
            grow(&mut self.value, tile + 1);
            grow(&mut self.ages, tile + 1);
        }
        let abs = change.unsigned_abs();
        let val_delta = u128::from(abs) * GRID.raw_price_of(raw_row);
        let ts = &mut self.sats[tile][age];
        let tv = &mut self.value[tile][age];
        if change > 0 {
            *ts += abs;
            *tv += val_delta;
        } else {
            *ts -= abs;
            *tv -= val_delta;
        }
        if *ts == 0 {
            self.ages[tile] &= !(1 << age);
        } else {
            self.ages[tile] |= 1 << age;
        }
    }
}
