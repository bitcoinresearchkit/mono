use std::sync::LazyLock;

use bitview_cohort::{AddressTypeId, VintageId};
use brk_types::{OutputType, Sats};

use super::{
    ExposedBalances,
    exposed_balances::{BINS, bin_of, edges},
};
use crate::addr::{Calendar, FundedAddressData};

/// Where a funded address sits in the balance tables: its balance and that balance's bin,
/// whether its public key is exposed, and the calendar year it last signed (Vintage's offset).
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct AddrPlace {
    pub(super) balance: u64,
    pub(super) bin: u16,
    year: u8,
    pub(super) exposed: bool,
}

impl AddrPlace {
    #[inline]
    pub fn new(balance: Sats, exposed: bool, year: usize) -> Self {
        let balance = u64::from(balance);
        Self {
            balance,
            bin: if balance == 0 { 0 } else { bin_of(balance) },
            // Past the table's years, as past Vintage's: in no cell.
            year: u8::try_from(year).unwrap_or(u8::MAX),
            exposed,
        }
    }

    #[inline]
    pub fn of(addr_data: &FundedAddressData, output_type: OutputType, calendar: &Calendar) -> Self {
        Self::new(
            addr_data.balance(),
            addr_data.is_pubkey_exposed(output_type),
            calendar.year_of(addr_data.last_signed),
        )
    }
}

/// A funded address's place before and after a change; none on a side where it isn't funded.
#[derive(Clone, Copy)]
pub struct AddrMove {
    pub from: Option<AddrPlace>,
    pub to: Option<AddrPlace>,
}

const TYPES: usize = AddressTypeId::ALL.len();
const YEARS: usize = VintageId::ALL.len();
/// Balance bins of the breakdown: the zero balance, then 16 a decade, each four of the exposed
/// balances' bins.
pub const BREAKDOWN_BINS: usize = 1 + BINS.div_ceil(4);
const CELLS: usize = TYPES * 2 * YEARS * BREAKDOWN_BINS;

/// The breakdown's served edges: zero, then every fourth of the exposed balances' edges, each
/// once.
static SERVED_EDGES: LazyLock<Vec<u64>> = LazyLock::new(|| {
    let mut served: Vec<u64> = std::iter::once(0)
        .chain(edges().iter().step_by(4).copied())
        .collect();
    served.dedup();
    served
});

/// The served bin of a stored one: the index of its lowest balance in the served edges.
fn served_bin(bin: usize) -> u16 {
    let lowest = bin.checked_sub(1).map_or(0, |i| edges()[4 * i]);
    SERVED_EDGES.partition_point(|&edge| edge < lowest) as u16
}

/// Every funded address by type, exposure, the calendar year it last signed and balance bin: each
/// cell's address count and the bitcoin they hold. Updated per address change, like
/// [`ExposedBalances`].
#[derive(Clone)]
pub struct Breakdown {
    count: Box<[u64]>,
    sum: Box<[u64]>,
}

impl Default for Breakdown {
    fn default() -> Self {
        Self {
            count: vec![0; CELLS].into(),
            sum: vec![0; CELLS].into(),
        }
    }
}

/// A breakdown cell holding addresses.
#[derive(Clone, Copy)]
pub struct BreakdownCell {
    pub address_type: AddressTypeId,
    pub exposed: bool,
    pub last_signed_year: u16,
    /// Index into [`Breakdown::edges`]: balances from that edge up to, not including, the next.
    pub bin: u16,
    pub count: u64,
    pub supply: Sats,
}

impl Breakdown {
    #[inline]
    fn cell(address_type: AddressTypeId, place: AddrPlace) -> Option<usize> {
        let year = usize::from(place.year);
        let bin = if place.balance == 0 {
            0
        } else {
            1 + usize::from(place.bin) / 4
        };
        (year < YEARS).then(|| {
            ((address_type.index() * 2 + usize::from(place.exposed)) * YEARS + year)
                * BREAKDOWN_BINS
                + bin
        })
    }

    #[inline]
    fn moved(&mut self, address_type: AddressTypeId, AddrMove { from, to }: AddrMove) {
        if let Some(from) = from
            && let Some(cell) = Self::cell(address_type, from)
        {
            self.count[cell] -= 1;
            self.sum[cell] -= from.balance;
        }
        if let Some(to) = to
            && let Some(cell) = Self::cell(address_type, to)
        {
            self.count[cell] += 1;
            self.sum[cell] += to.balance;
        }
    }

    /// The funded addresses and the satoshis they hold, over every cell.
    pub(crate) fn totals(&self) -> (u64, u64) {
        (self.count.iter().sum(), self.sum.iter().sum())
    }

    /// Each bin's lowest balance, then the edge closing the top one, in sats: zero, then from
    /// 1 sat to the 21M BTC cap, each once.
    pub fn edges() -> impl Iterator<Item = Sats> {
        SERVED_EDGES.iter().copied().map(Sats::from)
    }

    /// The cells holding any address, by type, then hidden before exposed, then year, then bin.
    pub fn cells(&self) -> impl Iterator<Item = BreakdownCell> + '_ {
        (0..CELLS).filter(|&i| self.count[i] != 0).map(|i| {
            let (rest, bin) = (i / BREAKDOWN_BINS, i % BREAKDOWN_BINS);
            let (rest, year) = (rest / YEARS, rest % YEARS);
            BreakdownCell {
                address_type: AddressTypeId::ALL[rest / 2],
                exposed: rest % 2 == 1,
                last_signed_year: VintageId::FIRST_YEAR + year as u16,
                bin: served_bin(bin),
                count: self.count[i],
                supply: Sats::from(self.sum[i]),
            }
        })
    }

    fn values(&self) -> impl Iterator<Item = u64> + '_ {
        self.count.iter().chain(self.sum.iter()).copied()
    }

    fn from_values(values: &[u64]) -> Self {
        let (count, sum) = values.split_at(CELLS);
        Self {
            count: count.into(),
            sum: sum.into(),
        }
    }
}

/// The tables every address change updates, saved and published together.
#[derive(Clone, Default)]
pub struct BalanceTables {
    pub exposed: ExposedBalances,
    pub breakdown: Breakdown,
}

/// The tables' values as saved: the exposed balances', then the breakdown's.
pub const TABLE_VALUES: usize = 2 * BINS + 2 * CELLS;

impl BalanceTables {
    #[inline]
    pub(crate) fn moved(&mut self, address_type: AddressTypeId, address_move: AddrMove) {
        self.exposed.moved(address_move);
        self.breakdown.moved(address_type, address_move);
    }

    pub(crate) fn values(&self) -> impl Iterator<Item = u64> + '_ {
        self.exposed.values().chain(self.breakdown.values())
    }

    pub(crate) fn from_values(values: &[u64; TABLE_VALUES]) -> Self {
        let (exposed, breakdown) = values.split_at(2 * BINS);
        Self {
            exposed: ExposedBalances::from_values(exposed),
            breakdown: Breakdown::from_values(breakdown),
        }
    }
}
