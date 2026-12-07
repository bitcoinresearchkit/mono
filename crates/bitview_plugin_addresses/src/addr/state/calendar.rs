use std::ops::{AddAssign, SubAssign};

use bitview_cohort::VintageId;
use brk_types::Height;

use super::delta::ShardDelta;

/// The block being applied and the calendar years, for setting an address's last-signed height
/// and finding the year of one: years are Vintage's offsets (2009 is 0), from the mappings' year
/// of each block's monotonic time, as the age plugin's vintages are.
pub struct Calendar<'a> {
    pub height: Height,
    /// The year of `height`.
    pub year: usize,
    /// Each year's first height, `year`'s included.
    pub starts: &'a [Height],
}

impl Calendar<'_> {
    #[inline]
    pub fn year_of(&self, height: Height) -> usize {
        if height >= self.starts[self.year] {
            self.year
        } else {
            self.starts.partition_point(|&start| start <= height) - 1
        }
    }
}

/// Sats by calendar year, one slot per Vintage year; a later year's are in none (see
/// [`bitview_cohort::creation_cohorts_ahead`], which warns a year ahead).
#[derive(Default, Clone, Copy)]
pub struct YearSats<T>(pub [T; VintageId::ALL.len()]);

impl<T: AddAssign + SubAssign> YearSats<T> {
    #[inline]
    pub fn add(&mut self, year: usize, value: T) {
        if let Some(slot) = self.0.get_mut(year) {
            *slot += value;
        }
    }

    #[inline]
    pub fn subtract(&mut self, year: usize, value: T) {
        if let Some(slot) = self.0.get_mut(year) {
            *slot -= value;
        }
    }
}

impl<T: AddAssign> AddAssign for YearSats<T> {
    #[inline]
    fn add_assign(&mut self, other: Self) {
        for (slot, value) in self.0.iter_mut().zip(other.0) {
            *slot += value;
        }
    }
}

impl<T: ShardDelta> ShardDelta for YearSats<T> {
    #[inline]
    fn add_delta(&mut self, shard: Self, base: Self) {
        for ((slot, shard), base) in self.0.iter_mut().zip(shard.0).zip(base.0) {
            slot.add_delta(shard, base);
        }
    }
}
