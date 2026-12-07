use std::ops::{AddAssign, Range, SubAssign};

use bitview_compute::{write_chunks, write_locked};
use bitview_vecs::priced_from;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Cents, CentsSats, Height, Sats};
use rayon::{current_num_threads, prelude::*};
use statedb::Reader;
use vecdb::ReadableVec;

use super::{BAND_FLOORS, FloorBandId, FloorBands, MeasureId, Measures, ModeId, ModeVecs, Modes};

/// The first block whose outputs count toward a floor band: the second halving's, by which
/// Bedrock's calibration has left its early years behind. None does on a chain without prices:
/// it is past every height there.
fn floor_supply_start() -> usize {
    usize::from(priced_from()).max(2 * brk_types::chain().halving_interval as usize)
}

/// What a band holds: unspent supply and its capital (each output at its creation price).
#[derive(Clone, Copy, Default)]
pub struct Holding {
    pub supply: Sats,
    pub capital: CentsSats,
}

impl Holding {
    /// This holding after `change`, which never takes more than it holds.
    fn after(self, change: Change) -> Self {
        let (supply, capital) = (u64::from(self.supply), self.capital.inner());
        debug_assert!(
            supply.checked_add_signed(change.supply).is_some()
                && capital.checked_add_signed(change.capital).is_some()
        );
        Self {
            supply: Sats::from(supply.wrapping_add_signed(change.supply)),
            capital: CentsSats::new(capital.wrapping_add_signed(change.capital)),
        }
    }
}

/// A change in a band's holding.
#[derive(Clone, Copy, Default)]
struct Change {
    supply: i64,
    capital: i128,
}

impl Change {
    /// `sats` created at `price`.
    fn of(price: Cents, sats: u64) -> Self {
        Self {
            supply: sats as i64,
            capital: CentsSats::from_price_sats(price, Sats::from(sats)).inner() as i128,
        }
    }
}

impl AddAssign for Change {
    fn add_assign(&mut self, rhs: Self) {
        self.supply += rhs.supply;
        self.capital += rhs.capital;
    }
}

impl SubAssign for Change {
    fn sub_assign(&mut self, rhs: Self) {
        self.supply -= rhs.supply;
        self.capital -= rhs.capital;
    }
}

/// Each version's holdings by the floor band spot sat in when they were created, from the second
/// halving, less what has been spent since.
#[derive(Default)]
pub struct EntrySupply {
    /// Each block's spot price from the second halving: its outputs' creation price.
    prices: Vec<Cents>,
    /// Each block's band per version from the second halving: where its outputs are held.
    bands: Vec<Modes<Measures<Option<FloorBandId>>>>,
    /// The holdings before block `held_end`.
    held: Modes<Measures<FloorBands<Holding>>>,
    held_end: usize,
}

impl EntrySupply {
    /// Prepares the pass over `range`: drops what a rewind invalidated, classifies each block up to
    /// its end from the stored floors and spot prices (all of them after a restart), and, unless
    /// the last pass ended at its start, restores the holdings there from the UTXO set.
    pub fn resume(
        &mut self,
        range: &Range<usize>,
        modes: &Modes<ModeVecs>,
        history: &Reader<'_>,
        prices: &dyn ReadableVec<Height, Cents>,
    ) -> Result<()> {
        let start_height = floor_supply_start();
        let index = |height: usize| height.max(start_height) - start_height;
        self.prices.truncate(index(range.start));
        self.bands.truncate(index(range.start));
        let classified = self.bands.len();
        let (from, end) = (start_height + classified, range.end.max(start_height));
        self.prices.extend(prices.collect_range_dyn(from, end));
        self.bands.resize(index(end), Modes::default());
        // One version's floors at a time bounds the memory a long rebuild takes.
        for &mode in ModeId::ALL {
            for &measure in MeasureId::ALL {
                let stored = &modes.select(mode).measures.select(measure).prices_stored.floor;
                let floors = BAND_FLOORS
                    .map(|percentile| stored.select(percentile).collect_range_at(from, end));
                for (offset, (bands, &spot)) in self.bands[classified..]
                    .iter_mut()
                    .zip(&self.prices[classified..])
                    .enumerate()
                {
                    let block = floors.each_ref().map(|floors| floors[offset]);
                    *bands.select_mut(mode).select_mut(measure) = FloorBandId::locate(block, spot);
                }
            }
        }
        if self.held_end != range.start {
            self.held = Modes::default();
            if range.start > start_height {
                let state = history.state_at(range.start)?;
                let amounts = &state.amounts()[start_height..range.start];
                for ((amount, &price), bands) in amounts.iter().zip(&self.prices).zip(&self.bands) {
                    let created = Change::of(price, amount.sats);
                    for held in held_in(&mut self.held, bands) {
                        *held = held.after(created);
                    }
                }
            }
            self.held_end = range.start;
        }
        Ok(())
    }

    /// Pushes each version's holdings after each block of the resumed `range`. Each chunk's changes
    /// come from its own read of the history, in parallel; carrying the holdings across is all
    /// that stays sequential.
    pub fn compute(
        &mut self,
        range: Range<usize>,
        history: &Reader<'_>,
        modes: &mut Modes<ModeVecs>,
        exit: &Exit,
    ) -> Result<()> {
        debug_assert_eq!(self.held_end, range.start);
        let chunks = write_chunks(range.clone()).collect::<Vec<_>>();
        for window in chunks.chunks(current_num_threads()) {
            let changes = window
                .par_iter()
                .map(|chunk| self.changes(chunk.clone(), history))
                .collect::<Result<Vec<_>>>()?;
            for changes in changes {
                let base = self.held;
                for change in &changes {
                    self.held = Modes::from_versions_fn(|mode, measure| {
                        let base = base.version(mode, measure);
                        let change = change.version(mode, measure);
                        FloorBands::from_fn(|band| base.select(band).after(*change.select(band)))
                    });
                    for (vecs, held) in modes.iter_mut().zip(self.held.iter()) {
                        vecs.push_entry(held);
                    }
                }
            }
            write_locked(modes.iter_mut().flat_map(ModeVecs::entry_stored_mut), exit)?;
        }
        self.held_end = range.end;
        Ok(())
    }

    /// Each block's change in holdings since the start of `chunk`: its creations join its bands,
    /// its spends leave the bands of the blocks that created what they spend. None before
    /// the second halving.
    fn changes(
        &self,
        chunk: Range<usize>,
        history: &Reader<'_>,
    ) -> Result<Vec<Modes<Measures<FloorBands<Change>>>>> {
        let mut changes = Vec::with_capacity(chunk.len());
        let start_height = floor_supply_start();
        let start = chunk.start.max(start_height).min(chunk.end);
        changes.resize(start - chunk.start, Modes::default());
        if start == chunk.end {
            return Ok(changes);
        }
        let mut diffs = history.diffs(start)?;
        let mut change = Modes::<Measures<FloorBands<Change>>>::default();
        for height in start..chunk.end {
            let diff = diffs.advance()?.expect("history covers the floors");
            let index = height - start_height;
            let created = Change::of(self.prices[index], diff.created.sats);
            for held in held_in(&mut change, &self.bands[index]) {
                *held += created;
            }
            for (origin, amount) in diff.removed() {
                if let Some(index) = (origin as usize).checked_sub(start_height) {
                    let spent = Change::of(self.prices[index], amount.sats);
                    for held in held_in(&mut change, &self.bands[index]) {
                        *held -= spent;
                    }
                }
            }
            changes.push(change);
        }
        Ok(changes)
    }
}

/// Each version's entry for its band of `bands`, for the versions that have one.
fn held_in<'a, T>(
    held: &'a mut Modes<Measures<FloorBands<T>>>,
    bands: &'a Modes<Measures<Option<FloorBandId>>>,
) -> impl Iterator<Item = &'a mut T> {
    held.versions_mut()
        .zip(bands.versions())
        .filter_map(|(held, band)| band.map(|band| held.select_mut(band)))
}
