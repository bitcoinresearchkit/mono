use std::sync::LazyLock;

use brk_types::Sats;

use super::{AddrMove, AddrPlace};

/// Bins per decade of balance: edges 1/64 of a decade (3.7%) apart.
const PER_DECADE: usize = 64;
/// The tables' size, saved as they are: past the supply cap's 16th decade, whose bins stay empty.
const DECADES: usize = 16;
pub const BINS: usize = PER_DECADE * DECADES + 1;

/// Each bin's lowest balance in sats, from 1 sat to the 21M BTC cap, which no balance reaches:
/// 10^(i/64) rounded, so every decade starts a bin and the balance bands' edges are bin edges.
/// Rounding (below ~30 sats) and the cap repeat edges, leaving bins no balance falls in. The last
/// edge closes the top bin.
static EDGES: LazyLock<[u64; BINS + 1]> = LazyLock::new(|| {
    std::array::from_fn(|i| {
        let edge = 10f64.powf(i as f64 / PER_DECADE as f64).round() as u64;
        edge.min(u64::from(Sats::MAX_MONEY))
    })
});

/// The `RANKS` an [`ExposedRanking`] holds the top of.
pub const RANKS: [u64; 7] = [1, 10, 100, 1_000, 10_000, 100_000, 1_000_000];

/// Funded exposed addresses holding more than zero, by balance: each bin's address count and the
/// bitcoin they hold. Updated per address change, read once a block from the top.
#[derive(Clone)]
pub struct ExposedBalances {
    count: Box<[u64; BINS]>,
    sum: Box<[u64; BINS]>,
}

impl Default for ExposedBalances {
    fn default() -> Self {
        Self {
            count: Box::new([0; BINS]),
            sum: Box::new([0; BINS]),
        }
    }
}

/// A bin holding exposed addresses: balances from `min` up to, not including, `max`.
#[derive(Clone, Copy)]
pub struct ExposedBin {
    pub min: Sats,
    pub max: Sats,
    pub count: u64,
    pub supply: Sats,
}

/// One block's reading of [`ExposedBalances`].
#[derive(Default, Clone, Copy)]
pub struct ExposedRanking {
    /// The bitcoin the largest 1, 10, … 1M exposed addresses hold.
    pub top: [Sats; RANKS.len()],
    /// The fewest exposed addresses holding at least half the exposed bitcoin.
    pub half_count: u64,
}

/// The bin of a balance over zero.
#[inline]
pub(super) fn bin_of(balance: u64) -> u16 {
    (EDGES.partition_point(|&edge| edge <= balance) - 1) as u16
}

/// The lowest balance of each bin, then the edge closing the top one, in sats.
pub(super) fn edges() -> &'static [u64; BINS + 1] {
    &EDGES
}

impl ExposedBalances {
    /// Counts the sides of a move that are exposed and hold more than zero.
    #[inline]
    pub fn moved(&mut self, AddrMove { from, to }: AddrMove) {
        let held = |place: Option<AddrPlace>| place.filter(|p| p.exposed && p.balance != 0);
        if let Some(from) = held(from) {
            self.count[usize::from(from.bin)] -= 1;
            self.sum[usize::from(from.bin)] -= from.balance;
        }
        if let Some(to) = held(to) {
            self.count[usize::from(to.bin)] += 1;
            self.sum[usize::from(to.bin)] += to.balance;
        }
    }

    /// Walks the bins from the top once. Within the bin a rank or the half falls in, each address
    /// counts as the bin's mean: off by less than one bin's 3.7% spread of the addresses taken
    /// from it.
    pub fn ranking(&self, total: Sats) -> ExposedRanking {
        let total = u64::from(total);
        let half = total.div_ceil(2);
        let mut ranking = ExposedRanking::default();
        let mut next_rank = 0;
        let mut half_count = None;
        let (mut count, mut sum) = (0u64, 0u64);
        for (&bin_count, &bin_sum) in self.count.iter().zip(self.sum.iter()).rev() {
            if bin_count == 0 {
                continue;
            }
            let mean_of =
                |k: u64| (u128::from(bin_sum) * u128::from(k) / u128::from(bin_count)) as u64;
            while next_rank < RANKS.len() && count + bin_count >= RANKS[next_rank] {
                ranking.top[next_rank] = Sats::from(sum + mean_of(RANKS[next_rank] - count));
                next_rank += 1;
            }
            if half_count.is_none() && sum + bin_sum >= half {
                let needed = u128::from(half - sum) * u128::from(bin_count);
                half_count = Some(count + needed.div_ceil(u128::from(bin_sum)) as u64);
            }
            count += bin_count;
            sum += bin_sum;
            if next_rank == RANKS.len() && half_count.is_some() {
                break;
            }
        }
        // Fewer addresses than a rank: they all count.
        for top in &mut ranking.top[next_rank..] {
            *top = Sats::from(sum);
        }
        ranking.half_count = half_count.unwrap_or(0);
        ranking
    }

    /// The bins holding any address, from the lowest balances.
    pub fn bins(&self) -> impl Iterator<Item = ExposedBin> + '_ {
        let edges = &*EDGES;
        (0..BINS).filter(|&i| self.count[i] != 0).map(|i| ExposedBin {
            min: Sats::from(edges[i]),
            max: Sats::from(edges[i + 1]),
            count: self.count[i],
            supply: Sats::from(self.sum[i]),
        })
    }

    /// The bins' total address count and bitcoin.
    pub fn totals(&self) -> (u64, u64) {
        (self.count.iter().sum(), self.sum.iter().sum())
    }

    /// The counts then the sums, as saved.
    pub fn values(&self) -> impl Iterator<Item = u64> + '_ {
        self.count.iter().chain(self.sum.iter()).copied()
    }

    pub fn from_values(values: &[u64]) -> Self {
        let (count, sum) = values.split_at(BINS);
        Self {
            count: Box::new(count.try_into().unwrap()),
            sum: Box::new(sum.try_into().unwrap()),
        }
    }
}
