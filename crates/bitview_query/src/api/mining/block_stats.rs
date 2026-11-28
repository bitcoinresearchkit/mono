use bitview_types::{
    BlockFeeRatesEntry, BlockFeeRatesPreciseEntry, BlockFeesEntry, BlockRewardsEntry,
    BlockSizeEntry, BlockSizesWeights, BlockWeightEntry, FeeRatePercentiles, RewardStats,
    TimePeriod,
};
use brk_types::{Dollars, Height, Sats};
use vecdb::{AnyVec, ReadableVec, VecIndex};

use super::{
    block_window::{BlockBucket, BlockWindow},
    cumulative_delta,
};
use crate::{Error, Query, Result, TipPin, api::mempool_fee_rate};

impl Query {
    /// One `entry` per time bucket over `time_period`, chronological: the round-half-up mean of a
    /// per-block sats quantity, read from its running `totals`, and the bucket's mean USD spot
    /// price.
    fn sats_buckets<T>(
        &self,
        at: &TipPin,
        time_period: TimePeriod,
        totals: &impl ReadableVec<Height, Sats>,
        entry: impl Fn(&BlockBucket, Sats, Option<Dollars>) -> T,
    ) -> Result<Vec<T>> {
        let bw = BlockWindow::new(self, time_period, at.height)?;
        let means = bw.means_from_totals(totals)?;
        let prices = bw.mean_prices(&self.plugins().price.spot.cents.height)?;

        Ok(bw
            .buckets
            .iter()
            .zip(means.into_iter().zip(prices))
            .map(|(bucket, (sats, usd))| entry(bucket, sats, usd))
            .collect())
    }

    /// Round-half-up mean block fees in sats per time bucket over `time_period`, chronological,
    /// with the bucket's mean USD spot price (not fees in USD: clients multiply).
    pub fn block_fees(&self, at: &TipPin, time_period: TimePeriod) -> Result<Vec<BlockFeesEntry>> {
        let totals = &self.plugins().mining.rewards.fees.cumulative.sats.height;
        self.sats_buckets(at, time_period, totals, |b, avg_fees, usd| BlockFeesEntry {
            avg_height: b.avg_height,
            timestamp: b.avg_timestamp,
            avg_fees,
            usd,
        })
    }

    /// Round-half-up mean coinbase rewards (subsidy + fees) in sats per time bucket over
    /// `time_period`, chronological, with the bucket's mean USD spot price (not rewards in USD:
    /// clients multiply).
    pub fn block_rewards(
        &self,
        at: &TipPin,
        time_period: TimePeriod,
    ) -> Result<Vec<BlockRewardsEntry>> {
        let totals = &self.plugins().mining.rewards.coinbase.cumulative.sats.height;
        self.sats_buckets(at, time_period, totals, |b, avg_rewards, usd| BlockRewardsEntry {
            avg_height: b.avg_height,
            timestamp: b.avg_timestamp,
            avg_rewards,
            usd,
        })
    }

    /// Round-half-up mean block sizes (bytes) and weights (WU) per time bucket over
    /// `time_period`, chronological, as two parallel vecs.
    pub fn block_sizes_weights(
        &self,
        at: &TipPin,
        time_period: TimePeriod,
    ) -> Result<BlockSizesWeights> {
        let blocks = &self.plugins().blocks;
        let tip = at.height;
        let bw = BlockWindow::new(self, time_period, tip)?;

        let sizes = bw.means_from_totals(&blocks.size.cumulative.height)?;
        let weights = bw.means_from_totals(&blocks.weight.cumulative.height)?;

        let (sizes, weights) = bw
            .buckets
            .iter()
            .zip(sizes.into_iter().zip(weights))
            .map(|(b, (size, weight))| {
                (
                    BlockSizeEntry {
                        avg_height: b.avg_height,
                        timestamp: b.avg_timestamp,
                        avg_size: u64::from(size),
                    },
                    BlockWeightEntry {
                        avg_height: b.avg_height,
                        timestamp: b.avg_timestamp,
                        avg_weight: weight,
                    },
                )
            })
            .unzip();

        Ok(BlockSizesWeights { sizes, weights })
    }

    /// [`Self::block_fee_rates_precise`] with each rate rounded to a whole sat/vB.
    pub fn block_fee_rates(
        &self,
        at: &TipPin,
        time_period: TimePeriod,
    ) -> Result<Vec<BlockFeeRatesEntry>> {
        Ok(self
            .block_fee_rates_precise(at, time_period)?
            .into_iter()
            .map(|entry| BlockFeeRatesEntry {
                avg_height: entry.avg_height,
                timestamp: entry.timestamp,
                percentiles: entry.percentiles.whole(),
            })
            .collect())
    }

    /// Mean effective (CPFP-adjusted) fee-rate percentiles per time bucket over `time_period`,
    /// chronological.
    pub fn block_fee_rates_precise(
        &self,
        at: &TipPin,
        time_period: TimePeriod,
    ) -> Result<Vec<BlockFeeRatesPreciseEntry>> {
        let tip = at.height;
        let bw = BlockWindow::new(self, time_period, tip)?;
        let frd = &self
            .plugins()
            .transactions
            .fees
            .effective_fee_rate
            .distribution;

        let means = |vec| bw.means(vec, mempool_fee_rate);
        let min = means(&frd.min.height)?;
        let p10 = means(&frd.p10.height)?;
        let p25 = means(&frd.p25.height)?;
        let median = means(&frd.median.height)?;
        let p75 = means(&frd.p75.height)?;
        let p90 = means(&frd.p90.height)?;
        let max = means(&frd.max.height)?;

        Ok(bw
            .buckets
            .iter()
            .enumerate()
            .map(|(i, b)| BlockFeeRatesPreciseEntry {
                avg_height: b.avg_height,
                timestamp: b.avg_timestamp,
                percentiles: FeeRatePercentiles {
                    min: min[i],
                    p10: p10[i],
                    p25: p25[i],
                    median: median[i],
                    p75: p75[i],
                    p90: p90[i],
                    max: max[i],
                },
            })
            .collect())
    }

    /// Coinbase rewards, fees and transaction counts over the last `block_count` blocks (fewer
    /// near genesis). `InvalidParam` for zero, `Internal` for incomplete published data.
    pub fn reward_stats(&self, at: &TipPin, block_count: usize) -> Result<RewardStats> {
        if block_count == 0 {
            return Err(Error::InvalidParam("block_count must be at least 1".into()));
        }

        let end_block = at.height;
        let start_block = Height::from(end_block.to_usize().saturating_sub(block_count - 1));
        let plugins = self.plugins();

        let coinbase_vec = &plugins.mining.rewards.coinbase.cumulative.sats.height;
        let fee_vec = &plugins.mining.rewards.fees.cumulative.sats.height;
        let tx_count_vec = &plugins.transactions.count.cumulative.height;

        let end = end_block.to_usize() + 1;

        if coinbase_vec.len() < end || fee_vec.len() < end || tx_count_vec.len() < end {
            return Err(Error::Internal("Incomplete published reward data"));
        }

        let total_reward = cumulative_delta(coinbase_vec, start_block, end_block)?;
        let total_fee = cumulative_delta(fee_vec, start_block, end_block)?;
        let total_tx = cumulative_delta(tx_count_vec, start_block, end_block)?.into();

        Ok(RewardStats {
            start_block,
            end_block,
            total_reward,
            total_fee,
            total_tx,
        })
    }
}
