use std::sync::Arc;

use aide::{
    axum::{ApiRouter, routing::get_with},
    transform::TransformOperation,
};
use axum::{
    Extension,
    http::HeaderMap,
    response::Redirect,
    routing::{any, get},
};
use schemars::{SchemaGenerator, generate::SchemaSettings, transform::ReplacePrefixItems};
use serde_json::Value;

use super::AppState;
use crate::{
    Error, error::changes_hint, extended::TransformResponseExtended, params::Empty,
    request_state::RequestState,
};

#[cfg(feature = "full-api")]
mod addrs;
#[cfg(feature = "full-api")]
mod audits;
#[cfg(feature = "full-api")]
mod blindbit;
#[cfg(feature = "full-api")]
mod blocks;
#[cfg(feature = "full-api")]
pub mod broadcast;
#[cfg(feature = "full-api")]
mod fees;
#[cfg(feature = "full-api")]
mod general;
#[cfg(feature = "full-api")]
mod historical_price;
#[cfg(feature = "full-api")]
mod mempool;
#[cfg(feature = "full-api")]
mod mempool_block;
#[cfg(feature = "full-api")]
mod mempool_txids;
#[cfg(feature = "full-api")]
pub(crate) mod mining;
mod openapi;
#[cfg(feature = "full-api")]
mod oracle;
#[cfg(feature = "series")]
mod series;
pub(crate) mod server;
#[cfg(feature = "full-api")]
mod transactions;
#[cfg(feature = "full-api")]
mod urpd;
#[cfg(feature = "full-api")]
mod utxo_set;

pub use openapi::*;

pub trait ApiRoutes {
    fn add_api_routes(self) -> Self;
}

impl ApiRoutes for ApiRouter<AppState> {
    fn add_api_routes(self) -> Self {
        // The document is OpenAPI 3.1, whose schemas are JSON Schema 2020-12: aide's draft-07
        // settings, kept, except that a tuple stays `prefixItems` (draft-07 writes `items: [..]`).
        aide::generate::in_context(|context| {
            context.schema = SchemaGenerator::new(SchemaSettings::draft07().with(|settings| {
                settings.inline_subschemas = false;
                settings.definitions_path = "#/components/schemas/".into();
                settings
                    .transforms
                    .retain(|transform| !transform.is::<ReplacePrefixItems>());
            }));
        });
        let router = server::add_routes(self);
        #[cfg(feature = "series")]
        let router = series::add_routes(router);
        #[cfg(feature = "full-api")]
        let router = urpd::add_routes(router);
        #[cfg(feature = "full-api")]
        let router = [
            general::add_routes,
            addrs::add_routes,
            blocks::add_routes,
            audits::add_routes,
            mining::add_routes,
            fees::add_routes,
            mempool::add_routes,
            transactions::add_routes,
            utxo_set::add_routes,
            blindbit::add_routes,
        ]
        .into_iter()
        .fold(router, |router, add| add(router));
        #[cfg(feature = "full-api")]
        let router = oracle::add_routes(router);

        router
            .api_route(
                "/openapi.json",
                get_with(
                    async |headers: HeaderMap,
                           _: Empty,
                           RequestState(state): RequestState,
                           Extension(api): Extension<Arc<OpenApiBodies>>| {
                        state.respond_now(&headers, api.full.answer())
                    },
                    |op| {
                        op.id("get_openapi")
                            .tag(tags::SERVER)
                            .mcp_ignore()
                            .summary("OpenAPI specification")
                            .description("Full OpenAPI 3.1 specification for this API. Build tools from this document.")
                            .json_response::<Value>()
                            .not_modified()
                    },
                ),
            )
            .api_route(
                "/api.json",
                get_with(
                    async |headers: HeaderMap,
                           _: Empty,
                           RequestState(state): RequestState,
                           Extension(api): Extension<Arc<OpenApiBodies>>| {
                        state.respond_now(&headers, api.compact.answer())
                    },
                    |op| {
                        op.id("get_api")
                            .tag(tags::SERVER)
                            .mcp_ignore()
                            .summary("Compact API summary")
                            .description(
                                "Compact custom summary of the OpenAPI specification for LLM reading: \
                                 types instead of schemas, `returns` instead of responses, no examples; \
                                 parameters keep their enum, default and bounds. Not valid OpenAPI: \
                                 build tools from `GET /openapi.json`.",
                            )
                            .json_response::<Value>()
                            .not_modified()
                    },
                ),
            )
            .route(
                "/.well-known/openapi.json",
                get(|| async { Redirect::permanent("/openapi.json") }),
            )
            // Any method: a removed endpoint's caller learns what replaced it whatever it sends (a real
            // endpoint's wrong method is its own route's 405).
            .route(
                "/api/{*path}",
                any(|| async {
                    Error::not_found(format!(
                        "Unknown API endpoint, see /api. {}",
                        changes_hint(None)
                    ))
                }),
            )
            // Documented once for every operation instead of per route.
            .with_path_items(|mut item| {
                let path = item.inner_mut();
                for operation in [&mut path.get, &mut path.post].into_iter().flatten() {
                    let _ = TransformOperation::new(operation).universal_errors();
                }
                item
            })
    }
}
