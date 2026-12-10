use std::ops::{AddAssign, Range, SubAssign};

use bitview_cohort::{
    AGE_RANGE_COUNT, Age, AgeRange, AgeRangeId, age_boundary_positions, for_each_age_crossing,
};
use bitview_compute::{WRITE_INTERVAL, write_locked};
use bitview_vecs::first_price_height;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Cents, CentsSats, Height, Sats, Timestamp};
use statedb::{BlockDiff, Reader};
use vecdb::ReadableVec;

use super::{EntryLayerId, EntryLayers, MeasureId, Measures, ModeId, ModeVecs, Modes};

/// Whether the pass holds any output. A chain without prices has nothing to value one at, so
/// there it reads no history and every holding stays empty.
fn holds_outputs() -> bool {
    first_price_height().is_some()
}

/// Unspent supply and its capital (each output at its creation price).
#[derive(Clone, Copy, Default)]
pub struct Holding {
    pub supply: Sats,
    pub capital: CentsSats,
}

impl Holding {
    /// `sats` created at `price`.
    fn of(price: Cents, sats: u64) -> Self {
        let supply = Sats::from(sats);
        Self {
            supply,
            capital: CentsSats::from_price_sats(price, supply),
        }
    }

    /// What `cells` hold under `weights`, each age range's share; all of it without.
    fn weighed(cells: &AgeRange<Holding>, weights: Option<&AgeRange<f64>>) -> Self {
        let Some(weights) = weights else {
            return cells.iter().fold(Self::default(), |mut sum, &cell| {
                sum += cell;
                sum
            });
        };
        let (supply, capital) = cells.iter().zip(weights.iter()).fold(
            (0.0, 0.0),
            |(supply, capital), (cell, &weight)| {
                (
                    supply + weight * u64::from(cell.supply) as f64,
                    capital + weight * cell.capital.inner() as f64,
                )
            },
        );
        Self {
            supply: Sats::from(supply.round() as u64),
            capital: CentsSats::new(capital.round() as u128),
        }
    }
}

impl AddAssign for Holding {
    fn add_assign(&mut self, rhs: Self) {
        self.supply += rhs.supply;
        self.capital = CentsSats::new(self.capital.inner() + rhs.capital.inner());
    }
}

impl SubAssign for Holding {
    /// Never takes more than it holds.
    fn sub_assign(&mut self, rhs: Self) {
        self.supply -= rhs.supply;
        self.capital = CentsSats::new(self.capital.inner() - rhs.capital.inner());
    }
}

/// Each version's layers, each split by age range.
type Cells = Modes<Measures<EntryLayers<AgeRange<Holding>>>>;

/// Each block's weight of each age range per mode at a height (none: unweighted).
pub type ModeWeights = Modes<Option<AgeRange<f64>>>;

/// The unspent outputs, by the layer each version placed their creation block in and by age range,
/// less what has been spent since.
#[derive(Default)]
pub struct EntrySupply {
    /// Each block's spot price: its outputs' creation price.
    prices: Vec<Cents>,
    /// Each block's monotonic time.
    timestamps: Vec<Timestamp>,
    /// Each block's layer per version: where its outputs are held.
    layers: Vec<Modes<Measures<EntryLayerId>>>,
    /// Per version, the first classified block with a depth: the floors' first, from which every
    /// layer can hold a coin.
    floors_from: Modes<Measures<Option<usize>>>,
    /// What each block still holds, before block `held_end`.
    amounts: Vec<u64>,
    /// The first block younger than each age boundary, before block `held_end`.
    positions: [usize; AGE_RANGE_COUNT - 1],
    /// The holdings before block `held_end`.
    cells: Cells,
    held_end: usize,
}

impl EntrySupply {
    /// Prepares the pass over `range`: drops what a rewind invalidated, places each block up to
    /// its end from the stored depths and marks at spot (all of them after a restart),
    /// and, unless the last pass ended at its start, restores the holdings there from the UTXO
    /// set.
    pub fn resume(
        &mut self,
        range: &Range<usize>,
        modes: &Modes<ModeVecs>,
        history: &Reader<'_>,
        prices: &dyn ReadableVec<Height, Cents>,
        timestamps: &dyn ReadableVec<Height, Timestamp>,
    ) -> Result<()> {
        self.prices.truncate(range.start);
        self.timestamps.truncate(range.start);
        self.layers.truncate(range.start);
        for from in self.floors_from.versions_mut() {
            if from.is_some_and(|from| from >= range.start) {
                *from = None;
            }
        }
        let (from, end) = (self.layers.len(), range.end);
        self.prices.extend(prices.collect_range_dyn(from, end));
        self.timestamps.extend(timestamps.collect_range_dyn(from, end));
        self.layers.resize(end, Modes::from_versions_fn(|_, _| EntryLayerId::BeforeFloors));
        // One version at a time bounds the memory a long rebuild takes.
        for &mode in ModeId::ALL {
            for &measure in MeasureId::ALL {
                let vecs = modes.select(mode).measures.select(measure);
                let depths = vecs.depth_stored.collect_range_at(from, end);
                let marks = vecs.marks_at_spot_stored.collect_range_at(from, end);
                let floors_from = self.floors_from.select_mut(mode).select_mut(measure);
                for (offset, layers) in self.layers[from..].iter_mut().enumerate() {
                    if !depths[offset].is_nan() {
                        floors_from.get_or_insert(from + offset);
                    }
                    *layers.select_mut(mode).select_mut(measure) =
                        EntryLayerId::place(depths[offset], marks[offset]);
                }
            }
        }
        if self.held_end != range.start {
            let counted = range.start;
            self.cells = Cells::default();
            self.amounts.clear();
            self.positions = age_boundary_positions(&self.timestamps[..counted]);
            if counted > 0 && holds_outputs() {
                let state = history.state_at(range.start)?;
                self.amounts
                    .extend(state.amounts()[..counted].iter().map(|amount| amount.sats));
                let now = self.timestamps[counted - 1];
                for origin in 0..counted {
                    let age = AgeRangeId::from(Age::new(now, self.timestamps[origin]));
                    let held = Holding::of(self.prices[origin], self.amounts[origin]);
                    for cells in self.cells_of(origin) {
                        *age.select_mut(cells) += held;
                    }
                }
            }
            self.held_end = range.start;
        }
        Ok(())
    }

    /// Pushes each version's holdings after each block of the resumed `range`, none for a layer
    /// before it can hold a coin, under `weights_at` its height. One block after the other: what
    /// ages past a boundary moves with what it still holds.
    pub fn compute(
        &mut self,
        range: Range<usize>,
        history: &Reader<'_>,
        modes: &mut Modes<ModeVecs>,
        mut weights_at: impl FnMut(usize) -> ModeWeights,
        exit: &Exit,
    ) -> Result<()> {
        debug_assert_eq!(self.held_end, range.start);
        if range.is_empty() {
            return Ok(());
        }
        let mut diffs = holds_outputs()
            .then(|| history.diffs(range.start))
            .transpose()?;
        for height in range.clone() {
            if let Some(diffs) = &mut diffs {
                let diff = diffs
                    .advance()?
                    .expect("history covers the computed blocks");
                self.apply(height, &diff);
            }
            let weights = weights_at(height);
            for (&mode, vecs) in ModeId::ALL.iter().zip(modes.iter_mut()) {
                let weights = weights.select(mode).as_ref();
                let held = Measures::from_fn(|measure| {
                    let cells = self.cells.select(mode).select(measure);
                    let floors_from = *self.floors_from.select(mode).select(measure);
                    EntryLayers::from_fn(|layer| {
                        let open = layer == EntryLayerId::BeforeFloors
                            || floors_from.is_some_and(|from| from <= height);
                        open.then(|| Holding::weighed(cells.select(layer), weights))
                    })
                });
                vecs.push_entry(&held);
            }
            self.saved(height, range.end, modes, exit)?;
        }
        self.held_end = range.end;
        Ok(())
    }

    /// Writes every [`WRITE_INTERVAL`] blocks and after the last.
    fn saved(
        &self,
        height: usize,
        end: usize,
        modes: &mut Modes<ModeVecs>,
        exit: &Exit,
    ) -> Result<()> {
        if (height + 1).is_multiple_of(WRITE_INTERVAL) || height + 1 == end {
            write_locked(modes.iter_mut().flat_map(ModeVecs::entry_stored_mut), exit)?;
        }
        Ok(())
    }

    /// Block `block`, in the order the age cohorts take it: what aged past a
    /// boundary since the block before moves to the older range as it stood, the block's outputs
    /// arrive under an hour old, and its spends leave the range of their origin's age.
    fn apply(&mut self, block: usize, diff: &BlockDiff<'_>) {
        let now = self.timestamps[block];
        let mut positions = self.positions;
        let mut crossings = Vec::new();
        for_each_age_crossing(
            &self.timestamps[..block],
            now,
            &mut positions,
            |origin, younger, older, _| crossings.push((origin, younger, older)),
        );
        self.positions = positions;
        for (origin, younger, older) in crossings {
            let held = Holding::of(self.prices[origin], self.amounts[origin]);
            for cells in self.cells_of(origin) {
                *younger.select_mut(cells) -= held;
                *older.select_mut(cells) += held;
            }
        }
        let created = diff.created.sats;
        debug_assert_eq!(self.amounts.len(), block);
        self.amounts.push(created);
        let held = Holding::of(self.prices[block], created);
        for cells in self.cells_of(block) {
            *AgeRangeId::Under1H.select_mut(cells) += held;
        }
        for (origin, amount) in diff.removed() {
            let origin = origin as usize;
            let age = AgeRangeId::from(Age::new(now, self.timestamps[origin]));
            let held = Holding::of(self.prices[origin], amount.sats);
            for cells in self.cells_of(origin) {
                *age.select_mut(cells) -= held;
            }
            self.amounts[origin] -= amount.sats;
        }
    }

    /// Each version's cells of the layer block `origin` is in.
    fn cells_of(&mut self, origin: usize) -> impl Iterator<Item = &mut AgeRange<Holding>> {
        let layers = &self.layers[origin];
        self.cells
            .versions_mut()
            .zip(layers.versions())
            .map(|(cells, &layer)| cells.select_mut(layer))
    }
}
