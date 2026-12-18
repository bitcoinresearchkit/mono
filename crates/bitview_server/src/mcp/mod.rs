//! Bitview's MCP server at `/mcp`: stateless and read-only, one tool per MCP-visible API operation. A tool call is
//! the API request it names, sent to this server's own router: the same handler, admission and answer as over HTTP,
//! without a socket.

use std::{future::ready, sync::Arc, time::Duration};

use aide::openapi::OpenApi;
use axum::{
    Router,
    body::Body,
    http::{
        HeaderMap, Request, StatusCode,
        header::{ACCEPT, LINK},
    },
    middleware,
    response::Redirect,
    routing::{any, get, post},
};
use base64::{Engine as _, prelude::BASE64_STANDARD};
use bitview_http::BITVIEW_HEIGHT;
use serde_json::{Map, Value, json};
use tower::ServiceExt;
use tower_http::cors::CorsLayer;

use catalog::Catalog;
use protocol::{Results, ToolResult, server_meta};
use transport::{BodyError, read_capped};

mod catalog;
mod cite;
mod designed;
mod discovery;
mod logo;
mod page;
mod protocol;
mod tools;
mod transport;

pub use discovery::{DESCRIPTION, ROUTE_ALIASES};
pub use protocol::SUPPORTED_PROTOCOL_VERSIONS;

/// Where the server is mounted. `/mcp/` is not a second spelling: it redirects here.
pub const PATH: &str = "/mcp";
/// The name the server goes by on its page, its card and in its info.
const DISPLAY_NAME: &str = "Bitview";
/// The largest answer a call returns: every default answer fits (the largest, a raw URPD of all coins, is 1.3 MB),
/// and more is past what an assistant reads.
const MAX_ANSWER_BYTES: usize = 2 * 1024 * 1024;
const MAX_API_ERROR_BYTES: usize = 2_048;
/// The longest answer a citation repeats as its value: a number, a hash, a date.
const MAX_CITED_VALUE_BYTES: usize = 100;
/// How long browsers may reuse a CORS preflight.
const PREFLIGHT_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

pub struct AppState {
    catalog: Catalog,
    /// The API, with every layer it answers through.
    api: Router,
    /// The public origin, which names a binary answer's resource.
    site_url: String,
    server_meta: Map<String, Value>,
    results: Results,
}

/// The MCP routes, for `site_url` (the public origin, no trailing slash), calling `api`, which `openapi` documents.
pub fn router(api: Router, openapi: &OpenApi, site_url: &str) -> Router {
    let catalog = Catalog::embedded();
    let public_url = format!("{site_url}{PATH}");
    let logo_url = format!("{public_url}/{}", logo::PATH);
    let server_name = discovery::server_name(DISPLAY_NAME, site_url);
    let server_info = json!({
        "name": server_name,
        "title": DISPLAY_NAME,
        "version": env!("CARGO_PKG_VERSION"),
        "icons": [{ "src": logo_url, "mimeType": "image/png", "sizes": ["512x512"] }],
        "websiteUrl": public_url,
    });
    let server_meta = server_meta(&server_name);
    let results = Results::new(server_info, &server_meta, catalog.instructions(), catalog.tools_json(), catalog.skill());
    let home = page::route(
        page::render(DISPLAY_NAME, &public_url, &logo_url, site_url, &catalog, openapi),
        site_url,
    );
    // One privacy policy, one set of terms and one support page cover every Bitview service: the site's.
    let site_pages = ["privacy", "terms", "support"]
        .into_iter()
        .fold(Router::new(), |router, page| {
            let to = Redirect::permanent(&format!("{site_url}/{page}/"));
            router.route(&format!("{PATH}/{page}"), get(move || ready(to.clone())))
        });
    let state = Arc::new(AppState {
        catalog,
        api,
        site_url: site_url.to_owned(),
        server_meta,
        results,
    });

    Router::new()
        .route(PATH, home.merge(post(transport::post).with_state(state)))
        .route(&format!("{PATH}/"), any(|| ready(Redirect::permanent(PATH))))
        .route(&format!("{PATH}/logo.png"), get(logo::get))
        .merge(site_pages)
        .merge(discovery::router(DISPLAY_NAME, site_url, &public_url, &logo_url))
        .layer(middleware::from_fn(transport::page_guard))
        // Any page may call and read any route: the data is public and the server takes no credentials.
        .layer(CorsLayer::permissive().max_age(PREFLIGHT_MAX_AGE))
}

impl AppState {
    /// Calls a tool; `None` for a name the catalog doesn't have.
    async fn call(&self, name: &str, arguments: &Map<String, Value>) -> Option<ToolResult> {
        if let Some(tool) = designed::find(name) {
            return Some(match tool.call(self, arguments).await {
                Ok(text) => self.tool_text(text),
                Err(error) => self.tool_error(error),
            });
        }
        let operation = self.catalog.operation(name)?;
        let path = match tools::api_path(operation, arguments) {
            Ok(path) => path,
            Err(error) => return Some(self.tool_error(error)),
        };
        let got = match self.get(&path).await {
            Ok(got) => got,
            Err(error) => return Some(self.tool_error(error)),
        };
        let content_type = got.content_type;
        let is_json = content_type == "application/json" || content_type.ends_with("+json");
        // A 204 has no content: the tool answers JSON `null`, as the clients' `OrNull` and
        // `_or_none` methods do.
        let (mut blocks, value) = if got.status == StatusCode::NO_CONTENT {
            (vec![json!({ "type": "text", "text": "null" })], None)
        // Pass JSON through unparsed so every number stays exact.
        } else if is_json || content_type.starts_with("text/") {
            match String::from_utf8(got.body) {
                Ok(text) => {
                    // The citation repeats an answer that is one value (a latest value, a hash), never more.
                    let value = (text.len() <= MAX_CITED_VALUE_BYTES && !text.contains(['{', '[', '\n']))
                        .then(|| text.clone());
                    (vec![json!({ "type": "text", "text": text })], value)
                }
                Err(_) => return Some(self.tool_error("Bitview API returned invalid UTF-8 text")),
            }
        } else {
            let block = json!({
                "type": "resource",
                "resource": {
                    "uri": format!("{}{path}", self.site_url),
                    "mimeType": content_type,
                    "blob": BASE64_STANDARD.encode(&got.body),
                },
            });
            (vec![block], None)
        };
        // A series asked by an earlier id answers as it did; the note names the current one.
        if let Some(canonical) = &got.canonical {
            blocks.push(json!({
                "type": "text",
                "text": format!(
                    "A series id in this call is an earlier id, answering as the series it names now, \
                     with the same meaning and unit; by its current id this call is {canonical}"
                ),
            }));
        }
        let line = cite::line(self, arguments, got.canonical.as_deref().unwrap_or(&path), got.as_of, value.as_deref()).await;
        blocks.push(json!({ "type": "text", "text": line }));
        Some(ToolResult {
            content: Value::Array(blocks),
            is_error: false,
            meta: self.server_meta.clone(),
        })
    }

    /// Reads `path` from this server's own API, as an HTTP client would.
    async fn get(&self, path: &str) -> Result<Got, String> {
        self.answer(path).await?.success()
    }

    /// Like [`Self::get`], with `None` for an answer naming nothing: 404, or 400 for an id of the wrong form.
    async fn found(&self, path: &str) -> Result<Option<Got>, String> {
        let got = self.answer(path).await?;
        if matches!(got.status, StatusCode::NOT_FOUND | StatusCode::BAD_REQUEST) {
            return Ok(None);
        }
        got.success().map(Some)
    }

    /// `path`'s answer whatever its status.
    async fn answer(&self, path: &str) -> Result<Got, String> {
        let request = Request::get(path)
            .header(ACCEPT, "application/json, text/plain, text/csv, application/octet-stream")
            .body(Body::empty())
            .expect("a percent-encoded path makes a request");
        let response = self.api.clone().oneshot(request).await.unwrap_or_else(|never| match never {});
        let status = response.status();
        let headers = response.headers();
        let content_type = headers
            .get("content-type")
            .and_then(|value| value.to_str().ok())
            .unwrap_or("application/octet-stream")
            .split(';')
            .next()
            .unwrap()
            .trim()
            .to_ascii_lowercase();
        let canonical = canonical_request(headers);
        let as_of = headers
            .get(BITVIEW_HEIGHT)
            .and_then(|value| value.to_str().ok()?.parse().ok());
        let body = match read_capped(response.into_body(), MAX_ANSWER_BYTES).await {
            Ok(body) => body,
            Err(BodyError::TooLarge) => return Err(format!(
                "This answer is over {} MiB, the most a call returns: ask for less, with a shorter range, a smaller \
                 limit or a coarser resolution",
                MAX_ANSWER_BYTES / (1024 * 1024)
            )),
            Err(BodyError::Failed(error)) => return Err(format!("Bitview API response read failed: {error}")),
        };
        Ok(Got { status, content_type, canonical, as_of, body })
    }

    fn tool_text(&self, text: String) -> ToolResult {
        ToolResult {
            content: json!([{ "type": "text", "text": text }]),
            is_error: false,
            meta: self.server_meta.clone(),
        }
    }

    fn tool_error(&self, message: impl Into<String>) -> ToolResult {
        ToolResult {
            content: json!([{ "type": "text", "text": message.into() }]),
            is_error: true,
            meta: self.server_meta.clone(),
        }
    }
}

/// An API answer.
struct Got {
    status: StatusCode,
    content_type: String,
    /// The same request by current series ids, when it named an earlier one.
    canonical: Option<String>,
    /// The last block a series answer holds data of.
    as_of: Option<u32>,
    body: Vec<u8>,
}

impl Got {
    /// The answer, or what its error status says.
    fn success(self) -> Result<Self, String> {
        if self.status.is_success() {
            return Ok(self);
        }
        let detail = String::from_utf8_lossy(&self.body[..self.body.len().min(MAX_API_ERROR_BYTES)]);
        let detail = detail.trim();
        let status = self.status.as_u16();
        Err(if detail.is_empty() {
            format!("Bitview API returned HTTP {status}")
        } else {
            format!("Bitview API returned HTTP {status}: {detail}")
        })
    }
}

/// The request a `Link: <…>; rel="canonical"` header names, if the response has one.
fn canonical_request(headers: &HeaderMap) -> Option<String> {
    let link = headers.get(LINK)?.to_str().ok()?;
    let url = link.strip_suffix(r#">; rel="canonical""#)?.strip_prefix('<')?;
    Some(format!("`GET {url}`"))
}
