//! The line every API tool's answer ends with: what to cite it by, and where a person sees it.

use serde_json::{Map, Value, json};

use super::{AppState, tools::encode_component};

/// The arguments naming something a page shows, most specific first: the argument, what the line calls it, and
/// the page's path before it.
const PAGES: [(&str, &str, &str); 5] = [
    ("txid", "transaction", "/explorer/tx/"),
    ("address", "address", "/explorer/address/"),
    ("slug", "pool", "/miners/"),
    ("hash", "block", "/explorer/block/"),
    ("height", "block", "/explorer/block/"),
];

/// `Cite: Bitview, series mvrv (Multiple) at day1, value 0.92, as of block 980,708. Chart: <url>. Data: <url>`:
/// the series by their current ids or the thing the call names, the answer's `value` when it is one, the block its
/// data is `as_of`, the page showing it, and the request itself.
pub async fn line(
    state: &AppState,
    arguments: &Map<String, Value>,
    path: &str,
    as_of: Option<u32>,
    value: Option<&str>,
) -> String {
    let site = &state.site_url;
    let mut line = String::from("Cite: Bitview");
    let mut page = None;
    let series = series_ids(arguments);
    if let Some(ids) = &series {
        let (mut current, mut named) = (Vec::with_capacity(ids.len()), Vec::with_capacity(ids.len()));
        for id in ids {
            // The call itself answered, so a failed lookup only leaves the id as asked, without its type.
            let (id, kind) = state.series_cited(id).await.unwrap_or_else(|_| (id.clone(), None));
            named.push(kind.map_or_else(|| id.clone(), |kind| format!("{id} ({kind})")));
            current.push(id);
        }
        line.push_str(", series ");
        line.push_str(&named.join(", "));
        if let Some(index) = arguments.get("index").and_then(Value::as_str) {
            line.push_str(" at ");
            line.push_str(index);
        }
        page = Some(("Chart", chart_url(site, &current)));
    } else if let Some((argument, noun, prefix)) = PAGES
        .iter()
        .find(|(argument, ..)| arguments.get(*argument).is_some_and(|value| !value.is_null()))
    {
        let named = scalar(&arguments[*argument]);
        line.push_str(&format!(", {noun} {named}"));
        let slash = if *argument == "slug" { "/" } else { "" };
        page = Some(("Page", format!("{site}{prefix}{}{slash}", encode_component(&named))));
    }
    // A series' value is one of its rows, which carry the height; a count or version of it isn't one.
    if let Some(value) = value.filter(|_| series.is_none() || as_of.is_some()) {
        line.push_str(", value ");
        line.push_str(value);
    }
    if let Some(height) = as_of {
        line.push_str(", as of block ");
        line.push_str(&grouped(height));
    }
    if let Some((label, url)) = page {
        line.push_str(&format!(". {label}: {url}"));
    }
    line.push_str(&format!(". Data: {site}{path}"));
    line
}

/// The series a call names, from its `series` argument: one id, several comma-separated, or a list.
fn series_ids(arguments: &Map<String, Value>) -> Option<Vec<String>> {
    let ids = match arguments.get("series")? {
        Value::Array(values) => values.iter().map(scalar).collect::<Vec<_>>(),
        value => scalar(value).split(',').map(|id| id.trim().to_owned()).collect(),
    };
    Some(ids.into_iter().filter(|id| !id.is_empty()).collect())
}

fn scalar(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// Studio's link to a chart of `ids`, one line each: its `#chart=` form, the one every chart link takes.
pub fn chart_url(site: &str, ids: &[String]) -> String {
    let layers = ids.iter().map(|id| json!({ "series": id })).collect::<Vec<_>>();
    let chart = json!({ "layers": layers }).to_string();
    format!("{site}/studio/#chart={}", encode_component(&chart))
}

/// `980708` as `980,708`.
pub fn grouped(number: u32) -> String {
    let digits = number.to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (position, digit) in digits.chars().enumerate() {
        if position > 0 && (digits.len() - position).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    grouped
}
