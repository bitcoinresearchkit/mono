pub mod block_stats;
pub mod block_window;
pub mod difficulty;
pub mod epochs;
pub mod hashrate;
pub mod pool_blocks;
pub mod pools;

pub use pool_blocks::ResolvedPoolBlocks;

use bitview_types::TimePeriod;
use brk_types::Height;
use vecdb::{CheckedSub, ReadableVec, VecIndex, VecValue};

use crate::{Error, OptionData, Query, Result};

/// The first height of `period`'s timestamp lookback ending at `tip`; genesis for `All`.
/// `Internal` when the lookback is missing or past `tip`.
pub fn start_height(query: &Query, period: TimePeriod, tip: Height) -> Result<Height> {
    let lookback = &query.plugins().mappings.lookback;
    let start = match period {
        TimePeriod::Day => lookback._24h.collect_one(tip).data()?,
        TimePeriod::ThreeDays => lookback._3d.collect_one(tip).data()?,
        TimePeriod::Week => lookback._1w.collect_one(tip).data()?,
        TimePeriod::Month => lookback._1m.collect_one(tip).data()?,
        TimePeriod::ThreeMonths => lookback._3m.collect_one(tip).data()?,
        TimePeriod::SixMonths => lookback._6m.collect_one(tip).data()?,
        TimePeriod::Year => lookback._1y.collect_one(tip).data()?,
        TimePeriod::TwoYears => lookback._2y.collect_one(tip).data()?,
        TimePeriod::ThreeYears => lookback._3y.collect_one(tip).data()?,
        TimePeriod::FourYears => lookback._4y.collect_one(tip).data()?,
        TimePeriod::All => Height::from(0_usize),
    };
    if start > tip {
        return Err(Error::Internal("Mining lookback exceeds published tip"));
    }
    Ok(start)
}

/// `cumulative[end] - cumulative[start - 1]`: what accrued over blocks `start..=end` (from genesis
/// at `start == 0`). Two point reads, no allocation: `Internal` if one is missing or the column
/// decreases.
pub(crate) fn cumulative_delta<T>(
    cumulative: &impl ReadableVec<Height, T>,
    start: Height,
    end: Height,
) -> Result<T>
where
    T: CheckedSub + VecValue,
{
    debug_assert!(start <= end);
    let (start, end) = (start.to_usize(), end.to_usize());
    if start == 0 {
        return cumulative.collect_one_at(end).data();
    }
    let total = cumulative.collect_one_at(end).data()?;
    let prior = cumulative.collect_one_at(start - 1).data()?;
    total.checked_sub(prior).ok_or(Error::Internal("Decreasing cumulative column"))
}
