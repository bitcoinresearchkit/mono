use std::{
    num::NonZero,
    sync::{Arc, LazyLock},
};

use aide::axum::{ApiRouter, routing::get_with};
use axum::{
    body::Bytes,
    extract::Path,
    http::HeaderMap,
    response::{IntoResponse, Response},
};
use bitview_primitives::PoolSlug;
use bitview_query::{
    Error as QueryError, PublicationCache, Query, Result as QueryResult, TipPin, pools,
};
use bitview_types::{
    BlockFeeRatesEntry, BlockFeeRatesPreciseEntry, BlockFeesEntry, BlockInfoV1, BlockRewardsEntry,
    BlockSizesWeights, DEPLOYMENTS, Deployment, DifficultyAdjustmentEntry, HashrateSummary,
    PoolDetail, PoolHashrateEntry, PoolInfo, PoolsSummary, RewardStats, TimePeriod,
};
use brk_types::Height;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::to_vec;

use crate::{
    AppState, Error,
    answer::{Answer, Content, JSON},
    api::tags,
    extended::TransformResponseExtended,
    gates::Gate,
    params::{Empty, TimePeriodParam},
    prepared_json::PreparedJson,
    request_state::RequestState,
};

const POOL_BLOCKS_LIMIT: usize = 100;

/// The block statistics whose whole history (`all`) is kept built: tens of milliseconds each to
/// build, the same for every read of a publication.
#[derive(Clone, Copy)]
enum BlockStat {
    Fees,
    Rewards,
    FeeRates,
    FeeRatesPrecise,
    SizesWeights,
}

/// Each [`BlockStat`]'s whole-history body, of the publication last read.
pub type AllHistoryBodies = [PublicationCache<Bytes>; BlockStat::SizesWeights as usize + 1];

#[derive(Deserialize, JsonSchema)]
struct BlockCountParam {
    /// Number of recent blocks to include
    #[schemars(example = 100)]
    #[serde(deserialize_with = "bitview_types::de_plain")]
    block_count: NonZero<usize>,
}

/// A pool's slug as the path writes it: an unknown one is a missing resource (404), as
/// mempool.space answers, not a malformed request.
#[derive(Clone, Deserialize)]
#[serde(transparent)]
struct SlugText(String);

impl SlugText {
    /// A slug no pool has (reserved ones included) is unknown.
    fn pool(&self) -> QueryResult<PoolSlug> {
        self.0
            .parse()
            .ok()
            .filter(|&slug| pools().find(slug).is_some())
            .ok_or(QueryError::UnknownPool)
    }
}

#[derive(Deserialize, JsonSchema)]
struct PoolSlugParam {
    #[schemars(with = "PoolSlug")]
    slug: SlugText,
}

#[derive(Deserialize, JsonSchema)]
struct PoolSlugAndHeightParam {
    #[schemars(with = "PoolSlug")]
    slug: SlugText,
    #[serde(deserialize_with = "bitview_types::de_plain")]
    height: Height,
}

async fn serve_pool_blocks(
    state: AppState,
    headers: &HeaderMap,
    slug: SlugText,
    before_height: Option<Height>,
) -> Response {
    state
        .respond(headers, state.chain(), move |q| {
            let blocks = q.resolve_pool_blocks(slug.pool()?, before_height, POOL_BLOCKS_LIMIT)?;
            let tag = format!("pool-blocks-{:x}", blocks.identity());
            let settled = blocks.is_settled();
            Ok(Answer::json(tag, move |q| q.pool_blocks_resolved(blocks)).settled(settled))
        })
        .await
}

impl AppState {
    /// A whole-history aggregate (the mining statistics), under its own admission: they take
    /// tens of milliseconds each.
    pub(super) async fn respond_history<T: Serialize>(
        &self,
        headers: &HeaderMap,
        value: impl FnOnce(&Query, &TipPin) -> QueryResult<T> + Clone + Send + 'static,
    ) -> Response {
        self.respond_tip(headers, self.history(), value).await
    }

    /// [`Self::respond_history`] for an aggregate of the audits too, which land after the block
    /// they audit: their count joins the tag. It is read before the body, and audits are only ever
    /// added, so a body is never older than its tag.
    async fn respond_audited<T: Serialize>(
        &self,
        headers: &HeaderMap,
        value: impl FnOnce(&Query, &TipPin) -> QueryResult<T> + Clone + Send + 'static,
    ) -> Response {
        self.respond_pinned(
            headers,
            self.history(),
            |q, at| format!("h{}-a{}", at.hash(), q.audit_count()),
            move |q, at| Content::json(&value(q, at)?),
        )
        .await
    }

    /// A block statistic over `time_period`, its whole history built once a publication and
    /// shared by every read of it.
    async fn respond_block_stat<T: Serialize>(
        &self,
        headers: &HeaderMap,
        time_period: TimePeriod,
        stat: BlockStat,
        value: impl FnOnce(&Query, &TipPin, TimePeriod) -> QueryResult<T> + Clone + Send + 'static,
    ) -> Response {
        if time_period != TimePeriod::All {
            return self.respond_history(headers, move |q, at| value(q, at, time_period)).await;
        }
        let bodies = Arc::clone(&self.all_history_bodies);
        self.respond_pinned(headers, self.history(), tip_tag, move |q, at| {
            let bytes = bodies[stat as usize].get_or_try_init(at.revision(), || {
                Ok(Bytes::from(to_vec(&value(q, at, TimePeriod::All)?)?))
            })?;
            Ok(Content::new(JSON, bytes))
        })
        .await
    }

    /// An answer that is a function of the published chain and the build, so the tip names it
    /// (`h{tip}`), and the pin that reads the tip is the one `value` reads under: a request
    /// holding the tag is answered before any of it is built. Inputs `value` would reject are
    /// checked by the caller first: a matching tag answers before it runs.
    pub(super) async fn respond_tip<T: Serialize>(
        &self,
        headers: &HeaderMap,
        gate: Gate<'_>,
        value: impl FnOnce(&Query, &TipPin) -> QueryResult<T> + Clone + Send + 'static,
    ) -> Response {
        self.respond_pinned(headers, gate, tip_tag, move |q, at| Content::json(&value(q, at)?))
            .await
    }

    /// An answer under the pinned tip: `tag` names it from the pin, and `build` makes its body
    /// under that same pin.
    async fn respond_pinned(
        &self,
        headers: &HeaderMap,
        gate: Gate<'_>,
        tag: impl FnOnce(&Query, &TipPin) -> String + Clone + Send + 'static,
        build: impl FnOnce(&Query, &TipPin) -> QueryResult<Content> + Clone + Send + 'static,
    ) -> Response {
        self.respond(headers, gate, move |q| {
            let at = q.pin_tip()?;
            Ok(Answer::new(tag(q, &at), move |q| build(q, &at)))
        })
        .await
    }
}

/// The tag of an answer that is a function of the published chain and the build.
fn tip_tag(_: &Query, at: &TipPin) -> String {
    format!("h{}", at.hash())
}

/// Fixed for a build, so prepared once.
static DEPLOYMENTS_BODY: LazyLock<PreparedJson> = LazyLock::new(|| PreparedJson::new(DEPLOYMENTS));

pub(super) fn add_routes(router: ApiRouter<AppState>) -> ApiRouter<AppState> {
    router.api_route("/api/deployments", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_now(&headers, DEPLOYMENTS_BODY.answer())
        },
        |op| op.id("get_deployments").tag(tags::MINING).summary("Soft-fork deployments")
            .description("Every soft fork miners signalled for with a block version number or one \
                of version bits 0 to 12, oldest first: its signal, counting window, threshold, start \
                and timeout, activation height and the source of each value. The series \
                `version_bit_{bit}_block_count_*` and `version_{number}_or_higher_block_count_*` \
                count the blocks signalling each.")
            .json_response::<Vec<Deployment>>().not_modified(),
    )).api_route("/api/v1/mining/pools", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_now(&headers, state.mining_pools_body.answer())
        },
        |op| op.id("get_pools").tag(tags::MINING).summary("List all mining pools")
            .description("Every known mining pool.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*")
            .json_response::<Vec<PoolInfo>>().not_modified(),
    )).api_route("/api/v1/mining/pools/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            let time_period = path.time_period;
            state.respond_audited(&headers, move |q, at| q.mining_pools(at, time_period)).await
        },
        |op| op.id("get_pool_ranking").tag(tags::MINING).summary("Mining pool statistics")
            .description("Get mining pool statistics for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pools)*")
            .json_response::<PoolsSummary>().not_modified(),
    )).api_route("/api/v1/mining/pool/{slug}", get_with(
        async |headers: HeaderMap, Path(path): Path<PoolSlugParam>, _: Empty, RequestState(state): RequestState| {
            match path.slug.pool() {
                Ok(slug) => state.respond_audited(&headers, move |q, at| q.pool_detail(at, slug)).await,
                Err(error) => Error::from(error).into_response(),
            }
        },
        |op| op.id("get_pool").tag(tags::MINING).summary("Mining pool details")
            .description("Block counts and mining shares by time period for one pool.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool)*")
            .json_response::<PoolDetail>().not_modified().not_found(),
    )).api_route("/api/v1/mining/hashrate/pools", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_history(&headers, |q, at| q.pools_hashrate(at, None)).await
        },
        |op| op.id("get_pools_hashrate").mcp_ignore().tag(tags::MINING).summary("All pools hashrate (all time)")
            .description("Get weekly hashrate data, over the whole chain, of the mining pools that mined in the last week, by time and then their weekly rank.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*")
            .json_response::<Vec<PoolHashrateEntry>>().not_modified(),
    )).api_route("/api/v1/mining/hashrate/pools/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            let time_period = Some(path.time_period);
            state.respond_history(&headers, move |q, at| q.pools_hashrate(at, time_period)).await
        },
        |op| op.id("get_pools_hashrate_by_period").tag(tags::MINING).summary("All pools hashrate")
            .description("Get weekly hashrate data, for a time period, of the mining pools that mined in the last week, by time and then their weekly rank.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrates)*")
            .json_response::<Vec<PoolHashrateEntry>>().not_modified(),
    )).api_route("/api/v1/mining/pool/{slug}/hashrate", get_with(
        async |headers: HeaderMap, Path(path): Path<PoolSlugParam>, _: Empty, RequestState(state): RequestState| {
            match path.slug.pool() {
                Ok(slug) => state.respond_history(&headers, move |q, at| q.pool_hashrate(at, slug)).await,
                Err(error) => Error::from(error).into_response(),
            }
        },
        |op| op.id("get_pool_hashrate").tag(tags::MINING).summary("Mining pool hashrate")
            .description("Get hashrate history for a specific mining pool.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-hashrate)*")
            .json_response::<Vec<PoolHashrateEntry>>().not_modified().not_found(),
    )).api_route("/api/v1/mining/pool/{slug}/blocks", get_with(
        async |headers: HeaderMap, Path(path): Path<PoolSlugParam>, _: Empty, RequestState(state): RequestState| {
            serve_pool_blocks(state, &headers, path.slug, None).await
        },
        |op| op.id("get_pool_blocks").tag(tags::MINING).summary("Mining pool blocks")
            .description("Get up to 100 recent blocks mined by a specific pool.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*")
            .json_response::<Vec<BlockInfoV1>>().not_modified().not_found(),
    )).api_route("/api/v1/mining/pool/{slug}/blocks/{height}", get_with(
        async |headers: HeaderMap, Path(PoolSlugAndHeightParam {slug, height}): Path<PoolSlugAndHeightParam>, _: Empty,
               RequestState(state): RequestState| {
            serve_pool_blocks(state, &headers, slug, Some(height)).await
        },
        |op| op.id("get_pool_blocks_from_height").tag(tags::MINING).summary("Mining pool blocks before height")
            .description("Get up to 100 blocks mined by a specific pool strictly below the given height (pass the last height of a page to get the next one).\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-mining-pool-blocks)*")
            .json_response::<Vec<BlockInfoV1>>().not_modified().not_found(),
    )).api_route("/api/v1/mining/hashrate", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_history(&headers, |q, at| q.hashrate(at, None)).await
        },
        |op| op.id("get_hashrate").mcp_ignore().tag(tags::MINING).summary("Network hashrate (all time)")
            .description("Get network hashrate and difficulty data for all time.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*")
            .json_response::<HashrateSummary>().not_modified(),
    )).api_route("/api/v1/mining/hashrate/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            let time_period = Some(path.time_period);
            state.respond_history(&headers, move |q, at| q.hashrate(at, time_period)).await
        },
        |op| op.id("get_hashrate_by_period").tag(tags::MINING).summary("Network hashrate")
            .description("Get network hashrate and difficulty data for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-hashrate)*")
            .json_response::<HashrateSummary>().not_modified(),
    )).api_route("/api/v1/mining/difficulty-adjustments", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            state.respond_history(&headers, |q, at| q.difficulty_adjustments(at, None)).await
        },
        |op| op.id("get_difficulty_adjustments").mcp_ignore().tag(tags::MINING).summary("Difficulty adjustments (all time)")
            .description("Every difficulty adjustment in the chain's history.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*")
            .json_response::<Vec<DifficultyAdjustmentEntry>>().not_modified(),
    )).api_route("/api/v1/mining/difficulty-adjustments/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            let time_period = Some(path.time_period);
            state.respond_history(&headers, move |q, at| q.difficulty_adjustments(at, time_period)).await
        },
        |op| op.id("get_difficulty_adjustments_by_period").tag(tags::MINING).summary("Difficulty adjustments")
            .description("Get historical difficulty adjustments for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-difficulty-adjustments)*")
            .json_response::<Vec<DifficultyAdjustmentEntry>>().not_modified(),
    )).api_route("/api/v1/mining/reward-stats/{block_count}", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockCountParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_history(&headers, move |q, at| q.reward_stats(at, path.block_count.get())).await
        },
        |op| op.id("get_reward_stats").tag(tags::MINING).summary("Mining reward statistics")
            .description("Get mining reward statistics for the last N blocks including total rewards, fees, and transaction count.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-reward-stats)*")
            .json_response::<RewardStats>().not_modified(),
    )).api_route("/api/v1/mining/blocks/fees/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_block_stat(&headers, path.time_period, BlockStat::Fees, Query::block_fees).await
        },
        |op| op.id("get_block_fees").tag(tags::MINING).summary("Block fees")
            .description("Get average total fees per block for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-fees)*")
            .json_response::<Vec<BlockFeesEntry>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/rewards/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_block_stat(&headers, path.time_period, BlockStat::Rewards, Query::block_rewards).await
        },
        |op| op.id("get_block_rewards").tag(tags::MINING).summary("Block rewards")
            .description("Get average coinbase reward (subsidy + fees) per block for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-rewards)*")
            .json_response::<Vec<BlockRewardsEntry>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/fee-rates/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_block_stat(&headers, path.time_period, BlockStat::FeeRates, Query::block_fee_rates).await
        },
        |op| op.id("get_block_fee_rates").mcp_ignore().tag(tags::MINING).summary("Block fee rates")
            .description("Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each a whole sat/vB (`/precise` for 3 decimals).\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*")
            .json_response::<Vec<BlockFeeRatesEntry>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/fee-rates/{time_period}/precise", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_block_stat(&headers, path.time_period, BlockStat::FeeRatesPrecise, Query::block_fee_rates_precise).await
        },
        |op| op.id("get_block_fee_rates_precise").tag(tags::MINING).summary("Block fee rates (precise)")
            .description("Get block fee rate percentiles (min, 10th, 25th, median, 75th, 90th, max) for a time period, each in sat/vB to 3 decimals.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-block-feerates)*")
            .json_response::<Vec<BlockFeeRatesPreciseEntry>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/sizes-weights/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            state.respond_block_stat(&headers, path.time_period, BlockStat::SizesWeights, Query::block_sizes_weights).await
        },
        |op| op.id("get_block_sizes_weights").tag(tags::MINING).summary("Block sizes and weights")
            .description("Get average block sizes and weights for a time period.\n\n*[Mempool.space docs](https://mempool.space/docs/api/rest#get-sizes-weights)*")
            .json_response::<BlockSizesWeights>().not_modified(),
    ))
}
