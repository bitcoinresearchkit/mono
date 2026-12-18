use std::{
    future,
    hash::{DefaultHasher, Hash, Hasher},
};

use aide::openapi::OpenApi;
use axum::{
    body::Bytes,
    http::{
        HeaderMap, HeaderValue,
        header::{CACHE_CONTROL, CONTENT_TYPE, ETAG},
    },
    response::IntoResponse,
    routing::{MethodRouter, get},
};
use base64::{Engine as _, prelude::BASE64_STANDARD};
use sha2::{Digest, Sha256};

use super::{SUPPORTED_PROTOCOL_VERSIONS, catalog::Catalog, designed};

const HTML: &str = include_str!("../../mcp/index.html");

/// The server's landing page, filled in for this instance: its fonts, links and live answers come from the site's
/// origin, and its tool list from the catalog under the API's own tags.
pub fn render(
    display_name: &str,
    public_url: &str,
    logo_url: &str,
    site_url: &str,
    catalog: &Catalog,
    openapi: &OpenApi,
) -> String {
    let cursor_config = BASE64_STANDARD.encode(format!(r#"{{"url":"{public_url}"}}"#));
    let [newest, .., oldest] = &SUPPORTED_PROTOCOL_VERSIONS;
    let title = format!("{display_name} MCP — Bitcoin data for AI");
    let description =
        format!("Free, read-only Bitcoin data for AI through the {display_name} MCP server.");
    render_template(&[
        ("TITLE", &escape_html(&title)),
        ("DESCRIPTION", &escape_html(&description)),
        ("PUBLIC_URL", &escape_html(public_url)),
        ("API_URL", &escape_html(site_url)),
        ("DISPLAY_NAME", &escape_html(display_name)),
        ("LOGO_URL", &escape_html(logo_url)),
        ("CURSOR_CONFIG", &escape_html(&cursor_config)),
        ("PROTOCOL_OLDEST", oldest),
        ("PROTOCOL_NEWEST", newest),
        ("TOOL_COUNT", &catalog.tool_count().to_string()),
        ("TOOL_INDEX", &tool_index(catalog, openapi)),
    ])
}

/// Every tool's title, grouped under its route's first OpenAPI tag, the groups in the order the API declares its tags.
fn tool_index(catalog: &Catalog, openapi: &OpenApi) -> String {
    let paths = &openapi.paths.as_ref().expect("the API documents its paths").paths;
    let mut groups = openapi
        .tags
        .iter()
        .map(|tag| (tag.name.as_str(), Vec::new()))
        .collect::<Vec<_>>();
    for operation in catalog.operations() {
        let path = &operation.http.path;
        let tag = paths
            .get(path)
            .and_then(|item| item.as_item()?.get.as_ref()?.tags.first())
            .unwrap_or_else(|| panic!("{path}: a tool's route has an OpenAPI tag"));
        let (_, titles) = groups
            .iter_mut()
            .find(|(name, _)| *name == tag.as_str())
            .unwrap_or_else(|| panic!("{path}: OpenAPI tag {tag} is declared"));
        titles.push(escape_html(&operation.title));
    }
    groups.insert(0, ("Search", designed::TOOLS.iter().map(|tool| escape_html(tool.title)).collect()));
    groups
        .into_iter()
        .filter(|(_, titles)| !titles.is_empty())
        .map(|(tag, titles)| {
            format!(
                r#"<section class="group"><h3>{} <span>{}</span></h3><ul><li>{}</li></ul></section>"#,
                escape_html(tag),
                titles.len(),
                titles.join("</li><li>")
            )
        })
        .collect()
}

/// Serves a rendered page: a second of reuse, then a cheap `304`. Its fonts, logo and answers come from the site's
/// origin, which the page's older address is not; its one script runs by its hash.
pub fn route(html: String, site_url: &str) -> MethodRouter {
    let script = html
        .split_once("<script type=\"module\">")
        .and_then(|(_, rest)| rest.split_once("</script>"))
        .expect("the page has one module script")
        .0;
    let script_hash = BASE64_STANDARD.encode(Sha256::digest(script));
    let policy = HeaderValue::try_from(format!(
        "default-src 'none'; style-src 'unsafe-inline'; font-src {site_url}; img-src {site_url}; connect-src {site_url}; script-src 'sha256-{script_hash}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    ))
    .expect("the site URL is a valid header value");
    document(
        Bytes::from(html),
        "text/html; charset=utf-8",
        bitview_http::REVALIDATE,
        vec![("content-security-policy", policy)],
    )
}

/// Serves a static document under a content ETag, with the given caching and extra headers.
pub fn document(
    body: Bytes,
    content_type: &'static str,
    cache_control: &'static str,
    extra_headers: Vec<(&'static str, HeaderValue)>,
) -> MethodRouter {
    let mut hasher = DefaultHasher::new();
    body.hash(&mut hasher);
    let tag = format!("{:x}", hasher.finish());
    let etag =
        HeaderValue::try_from(format!("\"{tag}\"")).expect("a hex ETag is a valid header value");
    get(move |request: HeaderMap| {
        let mut response = if bitview_http::if_none_match(&request, Some(tag.as_bytes())) {
            bitview_http::not_modified()
        } else {
            ([(CONTENT_TYPE, content_type)], body.clone()).into_response()
        };
        let headers = response.headers_mut();
        headers.insert(ETAG, etag.clone());
        headers.insert(CACHE_CONTROL, HeaderValue::from_static(cache_control));
        headers.insert(
            "x-content-type-options",
            HeaderValue::from_static("nosniff"),
        );
        for (name, value) in &extra_headers {
            headers.insert(*name, value.clone());
        }
        future::ready(response)
    })
}

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
        .replace('{', "&#123;")
        .replace('}', "&#125;")
}

fn render_template(values: &[(&str, &str)]) -> String {
    let mut output = String::with_capacity(HTML.len());
    let mut remaining = HTML;

    while let Some(start) = remaining.find("{{") {
        output.push_str(&remaining[..start]);
        let value_start = start + 2;
        let value_end = remaining[value_start..]
            .find("}}")
            .map(|end| value_start + end)
            .expect("page template placeholder should be closed");
        let key = &remaining[value_start..value_end];
        let value = values
            .iter()
            .find_map(|(candidate, value)| (*candidate == key).then_some(*value))
            .unwrap_or_else(|| panic!("unknown page template placeholder: {key}"));
        output.push_str(value);
        remaining = &remaining[value_end + 2..];
    }

    output.push_str(remaining);
    output
}
