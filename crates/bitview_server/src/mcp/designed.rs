//! The tools designed for assistants rather than generated from one route: `search` and `fetch`, in the shape
//! ChatGPT cites from (it links a source only from the `url` these two return), read from this server's own API.

use serde_json::{Map, Value, json};

use super::{
    AppState,
    cite::{chart_url, grouped},
    tools::encode_component,
};

pub struct Tool {
    pub name: &'static str,
    pub title: &'static str,
    description: &'static str,
    /// The one argument, a string, and what it takes.
    argument: (&'static str, &'static str),
    kind: Kind,
}

enum Kind {
    Search,
    Fetch,
}

/// By name, as `tools/list` sends them.
pub const TOOLS: [Tool; 2] = [
    Tool {
        name: "fetch",
        title: "Fetch a search result",
        description: "Bitcoin: Read one result `search` returned, by its id: a series' meaning, unit and latest value \
                      with the block it is as of, or a block, transaction or address. Each result has a bitview.space \
                      `url` to cite. For a series' history, use `get_series`.",
        argument: (
            "id",
            "An id from `search`: `series:<id>`, `block:<height or hash>`, `tx:<txid>` or `address:<address>`",
        ),
        kind: Kind::Fetch,
    },
    Tool {
        name: "search",
        title: "Search Bitview",
        description: "Bitcoin: Find on-chain metrics by plain words (MVRV, realized price, supply held by long-term \
                      holders, hashrate, fees), or a block, transaction or address by its height, hash, txid or \
                      address. Returns ids to pass to `fetch`, each with a title and a bitview.space `url` to cite.",
        argument: (
            "query",
            "Plain words (`realized price`), a block height or hash, a txid or an address",
        ),
        kind: Kind::Search,
    },
];

/// The most series one search returns.
const SERIES_RESULTS: usize = 8;
/// The longest title a result carries.
const MAX_TITLE_CHARS: usize = 160;

pub fn find(name: &str) -> Option<&'static Tool> {
    TOOLS.iter().find(|tool| tool.name == name)
}

impl Tool {
    /// The tool as `tools/list` lists it.
    pub fn json(&self) -> Value {
        let (argument, description) = self.argument;
        json!({
            "name": self.name,
            "title": self.title,
            "description": self.description,
            "inputSchema": {
                "type": "object",
                "properties": { argument: { "type": "string", "description": description } },
                "additionalProperties": false,
                "required": [argument],
            },
            "annotations": { "readOnlyHint": true },
        })
    }

    /// The JSON text this call answers with, or what to fix.
    pub async fn call(&self, state: &AppState, arguments: &Map<String, Value>) -> Result<String, String> {
        let (argument, _) = self.argument;
        let name = self.name;
        if let Some(unknown) = arguments.keys().find(|key| *key != argument) {
            return Err(format!(
                "{name} has no argument `{unknown}`: its one argument is `{argument}`"
            ));
        }
        let Some(value) = arguments
            .get(argument)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
        else {
            return Err(format!("{name} needs `{argument}`, a string"));
        };
        let answer = match self.kind {
            Kind::Search => search(state, value).await?,
            Kind::Fetch => fetch(state, value).await?,
        };
        Ok(answer.to_string())
    }
}

/// `{results: [{id, title, url}]}`: the block, transaction or address `query` names, else the series its words find.
async fn search(state: &AppState, query: &str) -> Result<Value, String> {
    if let Some(result) = on_chain(state, query).await? {
        return Ok(json!({ "results": [result] }));
    }
    let encoded = encode_component(query);
    let ids = state
        .json(&format!("/api/series/search?q={encoded}&limit={SERIES_RESULTS}"))
        .await?;
    let mut results = Vec::new();
    for id in ids
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
        .iter()
        .filter_map(Value::as_str)
    {
        let info = state.series_info(id).await?;
        let kind = info["type"].as_str().unwrap_or("");
        let gist = info["description"].as_str().map_or("", first_sentence);
        results.push(json!({
            "id": format!("series:{id}"),
            "title": clipped(&format!("{id} ({kind}): {gist}")),
            "url": chart_url(&state.site_url, &[id.to_owned()]),
        }));
    }
    Ok(json!({ "results": results }))
}

/// The search result for the block (by height or hash), transaction or address `query` is, if it is one.
async fn on_chain(state: &AppState, query: &str) -> Result<Option<Value>, String> {
    let site = &state.site_url;
    let block = |hash: &str, height: u32| {
        json!({
            "id": format!("block:{hash}"),
            "title": format!("Block {}", grouped(height)),
            "url": format!("{site}/explorer/block/{hash}"),
        })
    };
    if let Ok(height) = query.parse::<u32>() {
        let Some(got) = state.found(&format!("/api/block-height/{height}")).await? else {
            return Ok(None);
        };
        let hash = String::from_utf8(got.body).map_err(|_| "Bitview API returned a block hash that isn't UTF-8")?;
        return Ok(Some(block(hash.trim(), height)));
    }
    if query.len() == 64 && query.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        let status = state.json(&format!("/api/block/{query}/status")).await?;
        if status["in_best_chain"] == true
            && let Some(height) = status["height"].as_u64().and_then(|height| u32::try_from(height).ok())
        {
            return Ok(Some(block(query, height)));
        }
        if state.found(&format!("/api/tx/{query}")).await?.is_some() {
            return Ok(Some(json!({
                "id": format!("tx:{query}"),
                "title": format!("Transaction {query}"),
                "url": format!("{site}/explorer/tx/{query}"),
            })));
        }
        return Ok(None);
    }
    if query.contains(char::is_whitespace) {
        return Ok(None);
    }
    // A word that isn't an address's form (a series id like `tx_count`) is a 400 here: no address, so series search.
    let Some(got) = state
        .found(&format!("/api/v1/validate-address/{}", encode_component(query)))
        .await?
    else {
        return Ok(None);
    };
    let validity = parse_json(&got.body)?;
    Ok((validity["isvalid"] == true).then(|| {
        json!({
            "id": format!("address:{query}"),
            "title": format!("Address {query}"),
            "url": format!("{site}/explorer/address/{}", encode_component(query)),
        })
    }))
}

/// `{id, title, text, url, metadata}` for an id `search` returned.
async fn fetch(state: &AppState, id: &str) -> Result<Value, String> {
    let site = &state.site_url;
    let (kind, key) = id
        .split_once(':')
        .filter(|(_, key)| !key.is_empty())
        .ok_or_else(|| wrong_id(id))?;
    let encoded = encode_component(key).to_string();
    let (title, text, url, metadata) = match kind {
        "series" => {
            let info = state.series_info(key).await?;
            let indexes = info["indexes"].as_array().map(Vec::as_slice).unwrap_or_default();
            let index = indexes
                .iter()
                .filter_map(Value::as_str)
                .find(|&index| index == "height")
                .or_else(|| indexes.first()?.as_str())
                .ok_or_else(|| format!("Series {key} lists no index"))?;
            let kind = info["type"].as_str().unwrap_or("");
            let unit = info["unit"].as_str().unwrap_or("");
            let description = info["description"].as_str().unwrap_or("");
            let data = format!("/api/series/{encoded}/{index}/latest");
            let latest = state.get(&data).await;
            let mut text = format!("{description}\n\nUnit: {unit}");
            let mut metadata = json!({ "type": kind, "unit": unit, "indexes": indexes });
            match latest {
                Ok(got) => {
                    let value = String::from_utf8_lossy(&got.body).into_owned();
                    text.push_str(&format!("\n\nLatest value: {value} ({kind}), at {index}"));
                    if let Some(height) = got.as_of {
                        text.push_str(&format!(", as of block {}", grouped(height)));
                        metadata["height"] = height.into();
                    }
                    text.push('.');
                    // As written, so every digit stays.
                    metadata["value"] = value.into();
                    metadata["index"] = index.into();
                    metadata["data"] = format!("{site}{data}").into();
                }
                Err(error) => text.push_str(&format!("\n\nNo latest value: {error}")),
            }
            (
                clipped(&format!("{key} ({kind}): {}", first_sentence(description))),
                text,
                chart_url(site, &[key.to_owned()]),
                metadata,
            )
        }
        "block" => {
            let hash = if key.bytes().all(|byte| byte.is_ascii_digit()) {
                String::from_utf8_lossy(&state.get(&format!("/api/block-height/{encoded}")).await?.body).into_owned()
            } else {
                key.to_owned()
            };
            let text = state
                .text(&format!("/api/v1/block/{}", encode_component(&hash)))
                .await?;
            let height = serde_json::from_str::<Value>(&text)
                .ok()
                .and_then(|block| block["height"].as_u64());
            let title = height.and_then(|height| u32::try_from(height).ok()).map_or_else(
                || format!("Block {hash}"),
                |height| format!("Block {}", grouped(height)),
            );
            let url = format!("{site}/explorer/block/{hash}");
            (title, text, url, json!({ "hash": hash, "height": height }))
        }
        "tx" => {
            let text = state.text(&format!("/api/tx/{encoded}")).await?;
            (
                format!("Transaction {key}"),
                text,
                format!("{site}/explorer/tx/{encoded}"),
                json!({ "txid": key }),
            )
        }
        "address" => {
            let text = state.text(&format!("/api/address/{encoded}")).await?;
            (
                format!("Address {key}"),
                text,
                format!("{site}/explorer/address/{encoded}"),
                json!({ "address": key }),
            )
        }
        _ => return Err(wrong_id(id)),
    };
    Ok(json!({ "id": id, "title": title, "text": text, "url": url, "metadata": metadata }))
}

fn wrong_id(id: &str) -> String {
    format!(
        "fetch takes an id from `search`: `series:<id>`, `block:<height or hash>`, `tx:<txid>` or \
         `address:<address>`, not `{id}`"
    )
}

/// A description's opening sentence: what the series is.
fn first_sentence(text: &str) -> &str {
    let end = text
        .find(". ")
        .map_or(text.find('\n').unwrap_or(text.len()), |end| end + 1);
    text[..end].lines().next().unwrap_or("")
}

fn clipped(title: &str) -> String {
    match title.char_indices().nth(MAX_TITLE_CHARS) {
        Some((end, _)) => format!("{}…", &title[..end]),
        None => title.to_owned(),
    }
}

impl AppState {
    async fn text(&self, path: &str) -> Result<String, String> {
        String::from_utf8(self.get(path).await?.body).map_err(|_| "Bitview API returned invalid UTF-8 text".to_owned())
    }

    async fn json(&self, path: &str) -> Result<Value, String> {
        parse_json(&self.get(path).await?.body)
    }

    /// A series' description, indexes, type and unit.
    async fn series_info(&self, id: &str) -> Result<Value, String> {
        self.json(&format!("/api/series/{}", encode_component(id))).await
    }

    /// The id `id` answers as now (an earlier id names its current one) and its value type (`Dollars`, `Multiple`).
    pub(super) async fn series_cited(&self, id: &str) -> Result<(String, Option<String>), String> {
        let got = self.get(&format!("/api/series/{}", encode_component(id))).await?;
        let current = got
            .canonical
            .as_deref()
            .and_then(|link| link.strip_prefix("/api/series/"))
            .unwrap_or(id);
        let info = parse_json(&got.body)?;
        Ok((current.to_owned(), info["type"].as_str().map(str::to_owned)))
    }
}

/// An API answer's body as JSON.
fn parse_json(body: &[u8]) -> Result<Value, String> {
    serde_json::from_slice(body).map_err(|error| format!("Bitview API returned invalid JSON: {error}"))
}
