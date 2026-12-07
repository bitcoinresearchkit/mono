use bitview_cohort::VintageId;
use brk_types::Height;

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

/// Exposed supply by last-signed year, one slot per Vintage year; a later year's is in none (see
/// [`bitview_cohort::creation_cohorts_ahead`], which warns a year ahead).
#[derive(Clone, Copy)]
pub struct YearSupply(pub [u64; VintageId::ALL.len()]);

impl Default for YearSupply {
    fn default() -> Self {
        Self([0; VintageId::ALL.len()])
    }
}

impl std::ops::AddAssign for YearSupply {
    #[inline]
    fn add_assign(&mut self, other: Self) {
        for (slot, value) in self.0.iter_mut().zip(other.0) {
            *slot += value;
        }
    }
}

impl super::delta::ShardDelta for YearSupply {
    #[inline]
    fn add_delta(&mut self, shard: Self, base: Self) {
        for ((slot, shard), base) in self.0.iter_mut().zip(shard.0).zip(base.0) {
            slot.add_delta(shard, base);
        }
    }
}
