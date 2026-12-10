use aide::axum::{ApiRouter, routing::get_with};
use axum::{
    extract::Path,
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::Response,
};
use bitview_types::{AuditScoreResponse, TimePeriod};
use brk_types::{BlockHash, Height, Txid, tag_hash};
use bitview_query::{AuditDetail, AuditScore, AuditSummary, TxAudit};
use schemars::JsonSchema;
use serde::Deserialize;

use crate::{AppState, answer::{Answer, Content, JSON}, api::tags, extended::TransformResponseExtended,
    params::{BlockHashParam, Empty, HeightParam, TimePeriodParam}, request_state::RequestState};

#[derive(Clone, Copy)]
enum Read {
    Summary(BlockHash), Detail(BlockHash), Score(BlockHash),
    Transaction(BlockHash, Txid), Scores(Option<Height>), Predictions(TimePeriod), Heights,
}

#[derive(Deserialize, JsonSchema)]
struct BlockTransaction { hash: BlockHash, txid: Txid }

async fn serve(state: AppState, headers: HeaderMap, read: Read) -> Response {
    state.respond(&headers, state.chain(), move |query| {
        let mut count = None;
        let mut status = StatusCode::OK;
        let (bytes, permanent) = match read {
            Read::Summary(hash) => {
                let summary = query.audit_summary(hash)?.ok_or_else(|| bitview_query::Error::NotFound("Block audit not found".into()))?;
                (serde_json::to_vec(&summary)?, true)
            }
            Read::Detail(hash) => match query.audit_detail(hash)? {
                Some(detail) => (serde_json::to_vec(&detail)?, true),
                None => { status = StatusCode::NO_CONTENT; (Vec::new(), false) },
            },
            Read::Score(hash) => match query.audit_score(hash)? {
                Some(score) => (serde_json::to_vec(&AuditScoreResponse::Audit(score))?, true),
                None => (serde_json::to_vec(&AuditScoreResponse::Missing("null".to_owned()))?, false),
            },
            Read::Transaction(hash, txid) => (serde_json::to_vec(&query.transaction_audit(hash, txid)?)?, true),
            Read::Scores(height) => (serde_json::to_vec(&query.audit_scores(height)?)?, false),
            Read::Heights => (serde_json::to_vec(&query.audited_heights()?)?, false),
            Read::Predictions(period) => {
                let (rows, total) = query.audit_predictions(period)?;
                count = Some(total);
                (serde_json::to_vec(&rows)?, false)
            }
        };
        let tag = format!("audit-{}-{}-{:x}", status.as_u16(), count.unwrap_or(0), tag_hash(&bytes));
        let mut content = Content::new(JSON, bytes).with_status(status);
        if let Some(count) = count {
            content = content.with(HeaderName::from_static("x-total-count"), HeaderValue::from_str(&count.to_string()).unwrap());
        }
        let answer = Answer::ready(tag, content);
        Ok(if permanent { answer.permanent() } else { answer })
    }).await
}

pub(super) fn add_routes(router: ApiRouter<AppState>) -> ApiRouter<AppState> {
    router.api_route("/api/server/audit/{hash}", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockHashParam>, _: Empty, RequestState(state): RequestState| {
            state.respond(&headers, state.chain(), move |query| {
                let record = query.audit_record(path.hash)?.ok_or_else(|| bitview_query::Error::NotFound("Block audit not found".into()))?;
                let tag = format!("audit-record-{:x}", tag_hash(&record));
                Ok(Answer::ready(tag, Content::new("application/octet-stream", record)).permanent())
            }).await
        },
        |op| op.id("get_block_audit_record").tag(tags::SERVER).mcp_ignore().summary("Stored block audit")
            .description("This server's audit of the block, byte for byte as stored: the summary, then the difference, \
                each after its length as a big-endian u32. Another server takes it as a file named by the block's hash \
                in its `<bitviewdir>/mempool/audit-imports/` folder, which fills its gaps and never replaces an audit it holds.")
            .binary_response().not_found().not_modified(),
    )).api_route("/api/server/audits", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Heights).await
        },
        |op| op.id("get_audited_heights").tag(tags::SERVER).mcp_ignore().summary("Audited heights")
            .description("The heights of this server's chain whose blocks it holds an audit of, as inclusive runs \
                `[first, last]` in ascending order, such as `[[976752, 978502], [978716, 979120]]`. Another server \
                compares them with its own, then takes each audit it lacks from `GET /api/server/audit/{hash}`.")
            .json_response::<Vec<(Height, Height)>>().not_modified(),
    )).api_route("/api/v1/block/{hash}/audit-summary", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockHashParam>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Summary(path.hash)).await
        },
        |op| op.id("get_block_audit_summary").tag(tags::MINING).summary("Block health of a block")
            .description("The block's health against the block template expected from the mempool: `matchRate`, the \
                percent of the template's counted transactions the block included, as mempool.space computes block \
                health (extra transactions don't lower it; ones too fresh, conflicting, under 1 sat/vB or displaced by \
                better-paying extras aren't counted), with the template's expected fees and weight and the block's height \
                and time. A block with no audit answers 404.")
            .json_response::<AuditSummary>().not_found().not_modified(),
    )).api_route("/api/v1/mining/blocks/audit/{hash}", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockHashParam>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Detail(path.hash)).await
        },
        |op| op.id("get_block_audit").tag(tags::MINING).summary("Transactions a block left out of or added to its expected template")
            .description("The block's health and which transactions it left out of, or added to, the block template \
                expected from the mempool: `missingTxs` (expected at 1 sat/vB or more, not mined, and not displaced by \
                better-paying extras), `freshTxs` (expected, their package first seen within 3 minutes of the block, so \
                not counted), `fullrbfTxs` (expected ones the block double-spent, with their descendants, and the mined \
                ones that did it), `addedTxs` (mined, known but not expected) and `unseenTxs` (mined, not in the mempool \
                before); `prioritizedTxs`, `sigopTxs` and `acceleratedTxs` are always empty here. A block with no audit \
                answers 204 with no body, as mempool.space does, which Bitview's clients and MCP tool read as `null`.")
            .json_response::<AuditDetail>()
            .response_with::<204, (), _>(|response| response.description("No audit was recorded on this server"))
            .not_found().not_modified(),
    )).api_route("/api/v1/mining/blocks/audit/score/{hash}", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockHashParam>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Score(path.hash)).await
        },
        |op| op.id("get_block_audit_score").tag(tags::MINING).summary("Block health score of a block")
            .description("The block's health against the block template expected from the mempool, as \
                `GET /api/v1/block/{hash}/audit-summary` defines it, in mempool.space's score shape: `matchRate` (percent), \
                expected fees and weight. A block with no audit returns the JSON string \"null\".")
            .json_response::<AuditScoreResponse>().not_modified(),
    )).api_route("/api/v1/mining/blocks/audit/scores", get_with(
        async |headers: HeaderMap, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Scores(None)).await
        },
        |op| op.id("get_recent_audit_scores").tag(tags::MINING).summary("Block health of the latest 16 blocks")
            .description("The health of each audited block among the latest 16 against the block template expected \
                from the mempool: `matchRate` in percent, mempool.space's block health, as \
                `GET /api/v1/block/{hash}/audit-summary` defines it; each row names its block by hash.")
            .json_response::<Vec<AuditScore>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/audit/scores/{height}", get_with(
        async |headers: HeaderMap, Path(path): Path<HeightParam>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Scores(Some(path.height))).await
        },
        |op| op.id("get_audit_scores").tag(tags::MINING).summary("Block health of the 16 blocks through a height")
            .description("The health of each audited block among the 16 ending at `height` against the block template \
                expected from the mempool: `matchRate` in percent, mempool.space's block health, as \
                `GET /api/v1/block/{hash}/audit-summary` defines it; each row names its block by hash.")
            .json_response::<Vec<AuditScore>>().not_modified(),
    )).api_route("/api/v1/mining/blocks/predictions/{time_period}", get_with(
        async |headers: HeaderMap, Path(path): Path<TimePeriodParam>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Predictions(path.time_period)).await
        },
        |op| op.id("get_audit_predictions").tag(tags::MINING).summary("Block health over time")
            .description("Block health against the block templates expected from the mempool over the period, as \
                `[timestamp, height, matchRate]` rows (in percent, as `GET /api/v1/block/{hash}/audit-summary` defines \
                it): one per time bucket, its first audited block. Over HTTP, the `x-total-count` header counts the \
                period's audited blocks.")
            .json_response::<Vec<(u32, Height, f64)>>().not_modified(),
    )).api_route("/api/v1/block/{hash}/tx/{txid}/audit", get_with(
        async |headers: HeaderMap, Path(path): Path<BlockTransaction>, _: Empty, RequestState(state): RequestState| {
            serve(state, headers, Read::Transaction(path.hash, path.txid)).await
        },
        |op| op.id("get_transaction_audit").tag(tags::MINING).summary("Whether a mined transaction was expected")
            .description("How one of the block's transactions compared with the block template expected from the \
                mempool: `expected` (in the template), `seen` (in the mempool before the block) and `conflict` (it \
                double-spent an expected transaction); `added`, `prioritized` and `accelerated` are always false here.")
            .json_response::<TxAudit>().not_found().not_modified(),
    ))
}
