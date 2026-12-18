//! The request parameters more than one route file reads, and the extractors written by hand. A
//! type one route file reads lives in it.

use aide::OperationInput;
use axum::{extract::FromRequestParts, http::request::Parts};

use crate::Error;
#[cfg(feature = "full-api")]
use {
    aide::{
        generate::GenContext,
        openapi::Operation,
        operation::{ParamLocation, add_parameters, parameters_from_schema},
    },
    axum::{extract::Query, http::Uri},
    bitview_types::TimePeriod,
    brk_types::{BlockHash, Height, Txid},
    schemars::JsonSchema,
    serde::Deserialize,
    std::str::FromStr,
};

/// Extractor that rejects requests carrying a query string.
/// Used on path-only endpoints to prevent cache-busting via injected
/// query params (the cache key includes the URI).
pub struct Empty;

impl<S> FromRequestParts<S> for Empty
where
    S: Send + Sync,
{
    type Rejection = Error;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        match parts.uri.query() {
            Some(_) => Err(Error::bad_request(
                "this endpoint does not accept query parameters",
            )),
            None => Ok(Empty),
        }
    }
}

impl OperationInput for Empty {}

#[cfg(feature = "full-api")]
#[derive(Deserialize, JsonSchema)]
pub struct BlockHashParam {
    pub hash: BlockHash,
}

#[cfg(feature = "full-api")]
#[derive(Deserialize, JsonSchema)]
pub struct HeightParam {
    #[serde(deserialize_with = "bitview_types::de_plain")]
    pub height: Height,
}

#[cfg(feature = "full-api")]
#[derive(Deserialize, JsonSchema)]
pub struct TimePeriodParam {
    /// Lookback period: `24h`, `3d`, `1w`, `1m`, `3m`, `6m`, `1y`, `2y`, `3y`, `4y` or `all`.
    #[schemars(example = &"24h")]
    pub time_period: TimePeriod,
}

/// mempool.space's `MAX_TRANSACTION_TIMES`; served as `x-limits.txids_per_request`.
#[cfg(feature = "full-api")]
pub(crate) const MAX_TXIDS: usize = 100;

/// Transaction IDs as repeated `txId[]` query parameters.
#[cfg(feature = "full-api")]
#[derive(JsonSchema)]
pub struct TxidsParam {
    /// Transaction IDs to look up (at most `txids_per_request` of `x-limits` in `/openapi.json`).
    #[serde(rename = "txId[]")]
    #[schemars(length(min = 1, max = MAX_TXIDS))]
    pub txids: Vec<Txid>,
}

#[cfg(feature = "full-api")]
impl TxidsParam {
    /// Form-decoded pairs, so `txId%5b%5d` and encoded values parse too. Rejects unknown keys
    /// to prevent cache-busting via injected query params.
    pub fn from_uri(uri: &Uri) -> Result<Self, String> {
        let Query(pairs) =
            Query::<Vec<(String, String)>>::try_from_uri(uri).map_err(|e| e.body_text())?;
        if pairs.is_empty() {
            return Err("missing required query parameter `txId[]`".into());
        }
        if pairs.len() > MAX_TXIDS {
            return Err(format!("too many txids, max {MAX_TXIDS} per request"));
        }
        let txids = pairs
            .iter()
            .map(|(key, val)| {
                if key != "txId[]" {
                    return Err(format!(
                        "unknown query parameter `{key}`, expected `txId[]`"
                    ));
                }
                Txid::from_str(val).map_err(|e| format!("invalid txid `{val}`: {e}"))
            })
            .collect::<Result<_, _>>()?;
        Ok(Self { txids })
    }
}

// Hand-written: a serde struct cannot collect repeated `txId[]` keys. The derived schema still
// lists the parameter for OpenAPI and the generated clients (`OperationInput` below).
#[cfg(feature = "full-api")]
impl<S> FromRequestParts<S> for TxidsParam
where
    S: Send + Sync,
{
    type Rejection = Error;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Self::from_uri(&parts.uri).map_err(Error::bad_request)
    }
}

#[cfg(feature = "full-api")]
impl OperationInput for TxidsParam {
    fn operation_input(ctx: &mut GenContext, operation: &mut Operation) {
        let schema = ctx.schema.subschema_for::<Self>();
        let mut params = parameters_from_schema(ctx, schema, ParamLocation::Query);
        // The wire keeps mempool.space's `txId[]`; client code calls the argument `txids`.
        for param in &mut params {
            param
                .parameter_data_mut()
                .extensions
                .insert("x-arg-name".to_owned(), "txids".into());
        }
        add_parameters(ctx, operation, params);
    }
}
