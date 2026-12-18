use std::{
    collections::BTreeSet,
    fmt::Write,
    io,
    path::Path,
};

use bitview_catalog::TreeNode;
use serde_json::{Value, json, to_string_pretty};

use super::{reading_rules, sha256_hex, write_if_changed};
use crate::{
    ClientOutputPaths, Endpoint, ResponseKind, Ty, TypeSchemas, collect_schema_refs, model::Model,
    openapi::{Info, Spec},
};

mod manifest;
mod skill;

const BASE_URL: &str = "https://bitview.space";
const MCP_URL: &str = "https://bitview.space/mcp";
const DEFINITION: &str = "Bitview is a free, open-source Bitcoin data server: on-chain metrics, blocks, mempool and mining data, with charts and an API, at bitview.space or beside your own Bitcoin Core node.";
/// What an agent can ask Bitview: the skill's trigger and the MCP instructions' opening.
const SCOPE: &str = "on-chain metrics (MVRV, realized price, SOPR, holder cohorts, supply by age), blocks, transactions, addresses, mempool and fees, mining and difficulty, and the BTC/USD price, computed from the chain since 2015";
const ACCESS: &str = "Free and read-only, with no API key.";
/// What anyone may do with the data and the code, in one line; the terms page says it in full.
const LICENSES: &str = "Data and charts: CC BY 4.0; republishing charts or substantial data needs credit to \"Bitview (bitview.space)\", quoting a few numbers doesn't. Code: MIT.";
/// The series flow, written once: each step and the operations it calls, named for each
/// [`Surface`].
const SERIES_FLOW: [(&str, &[&str]); 3] = [
    (
        "search by meaning with plain words; it returns series ids",
        &["search_series"],
    ),
    (
        "read a returned id's description, supported indexes, value type, unit (what the values measure), accumulation (how its values combine over time), and the indexes whose values can be null (missing or undefined)",
        &["get_series_info"],
    ),
    (
        "pick one of those indexes and fetch its values (`start` inclusive, `end` exclusive), the latest value alone, or several comma-separated series at once",
        &["get_series", "get_series_latest", "get_series_bulk"],
    ),
];
const SERIES_RULE: &str = "Never invent a series id: only ids the API returned exist.";
/// What else agents get wrong reading series.
const AGENT_RULES: [&str; 4] = [
    "Index names are exact (`day1`, not `day`); a wrong one is rejected with the valid list.",
    "The latest value is the newest one only, never a past one.",
    "Convert values only as asked.",
    "Compute derived numbers at full precision; round only the final answer, if at all.",
];
const SKILL: &str = "bitview";
/// What the MCP instructions say of the skill: one sentence, naming the URI the server serves it at.
fn skill_pointer() -> String {
    format!(
        "The skill skill://{SKILL}/SKILL.md holds the whole workflow, every index and the tools by topic: load it before a series question."
    )
}
/// Where a site serves its skills: the agent-skills discovery RFC's convention (v0.2.0).
const SKILLS_PATH: &str = ".well-known/agent-skills";
/// The workspace's `package.repository`, read from Cargo, not copied.
const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");

pub(crate) fn generate_llm_clients(
    catalog: &TreeNode,
    model: &Model,
    spec: &Spec,
    endpoints: &[Endpoint],
    schemas: &TypeSchemas,
    paths: &ClientOutputPaths,
) -> io::Result<()> {
    // The sentence the skill and the MCP instructions use to point at the terms and support pages.
    let terms_and_help = format!(
        "Use of Bitview is under the terms at {}; help is at {}.",
        spec.info.terms, spec.info.support
    );
    let (roots, plugins) = (&paths.llm, &paths.plugin);
    if !plugins.is_empty() || !roots.is_empty() {
        let generated = endpoints
            .iter()
            // (What assistants read documents the read API only, as the MCP serves it: Bitview is read-only to them.)
            .filter(|endpoint| endpoint.should_generate() && endpoint.method == "GET")
            .collect::<Vec<_>>();
        let flow = render_series_flow(&generated, Surface::Https)?;
        let metric_count = count_metrics(catalog);
        let skill = skill::render(
            catalog,
            model,
            &generated,
            &spec.tags,
            metric_count,
            &terms_and_help,
        )?;
        let plugin = render_plugin(&spec.info)?;
        for root in plugins {
            write_skill(&root.join("skills").join(SKILL), &skill)?;
            write_if_changed(&root.join(".claude-plugin/plugin.json"), &plugin)?;
        }
        let index = render_skill_index(&skill[0].1)?;
        let llms = render_llms(
            &spec.info,
            metric_count,
            &generated,
            &flow,
        );
        let llms_full = render_llms_full(
            &spec.info,
            metric_count,
            &generated,
            &spec.tags,
            schemas,
        );
        for root in roots {
            write_if_changed(&root.join("llms.txt"), &llms)?;
            write_if_changed(&root.join("llms-full.txt"), &llms_full)?;
            let skills = root.join(SKILLS_PATH);
            write_if_changed(&skills.join("index.json"), &index)?;
            write_skill(&skills.join(SKILL), &skill)?;
        }
    }
    if let Some(path) = &paths.llm_manifest {
        let tools = endpoints
            .iter()
            .filter(|endpoint| !endpoint.deprecated && !endpoint.mcp_ignored)
            .collect::<Vec<_>>();
        let skill = skill::render_mcp(&tools, &spec.tags, count_metrics(catalog), &terms_and_help)?;
        manifest::generate_tool_manifest(
            &tools,
            schemas,
            &render_mcp_instructions(&tools, &terms_and_help)?,
            &skill,
            path,
        )?;
    }
    Ok(())
}

/// The traps for the skill and the MCP instructions: the reading rules, then the agents' own.
pub(super) fn render_traps() -> String {
    reading_rules::markdown()
        .chain(AGENT_RULES.iter().map(|rule| format!("- {rule}\n")))
        .collect()
}

/// Distinct series ids: a series reached through several typed paths counts once.
fn count_metrics(node: &TreeNode) -> usize {
    let mut names = BTreeSet::new();
    node.for_each_leaf(&mut |leaf| {
        names.insert(&leaf.leaf.name);
    });
    names.len()
}

fn write_skill(folder: &Path, files: &skill::Files) -> io::Result<()> {
    for (path, content) in files {
        write_if_changed(&folder.join(path), content)?;
    }
    Ok(())
}

/// The operation `id` among those offered: one renamed or removed fails generation.
fn find<'a>(endpoints: &[&'a Endpoint], id: &str) -> io::Result<&'a Endpoint> {
    endpoints
        .iter()
        .copied()
        .find(|endpoint| endpoint.operation_id == id)
        .ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidData,
                format!("the LLM references name a missing operation: {id}"),
            )
        })
}

/// Where an agent reads Bitview: over HTTPS (llms.txt and the site's skill), or through the MCP
/// server's tools (its instructions and the skill it serves).
#[derive(Clone, Copy)]
pub(super) enum Surface {
    Https,
    Mcp,
}

impl Surface {
    /// An operation as this surface names it: its route, or its tool.
    fn name(self, endpoint: &Endpoint) -> String {
        match self {
            Self::Https => route(endpoint),
            Self::Mcp => endpoint.operation_id.clone(),
        }
    }
}

/// The series flow as a numbered list, each step naming its operations as `surface` does.
fn render_series_flow(endpoints: &[&Endpoint], surface: Surface) -> io::Result<String> {
    let mut output = String::new();
    for (step, (text, operations)) in SERIES_FLOW.iter().enumerate() {
        let names = operations
            .iter()
            .map(|id| Ok(format!("`{}`", surface.name(find(endpoints, id)?))))
            .collect::<io::Result<Vec<_>>>()?;
        writeln!(output, "{}. {}: {text}.", step + 1, names.join(", ")).unwrap();
    }
    Ok(output)
}

/// `GET /api/series/search?q=<q>`: the route with its required query parameters.
fn route(endpoint: &Endpoint) -> String {
    let query = endpoint
        .query_params
        .iter()
        .filter(|parameter| parameter.required)
        .map(|parameter| format!("{0}=<{0}>", parameter.name))
        .collect::<Vec<_>>();
    if query.is_empty() {
        format!("{} {}", endpoint.method, endpoint.path)
    } else {
        format!("{} {}?{}", endpoint.method, endpoint.path, query.join("&"))
    }
}

/// The site's skill index, per the agent-skills discovery RFC v0.2.0: the digest is of the
/// served SKILL.md's bytes, its url relative to the index.
fn render_skill_index(skill: &str) -> io::Result<String> {
    let digest = format!("sha256:{}", sha256_hex(skill.as_bytes()));
    pretty(&json!({
        "$schema": "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
        "skills": [{
            "name": SKILL,
            "type": "skill-md",
            "description": skill::description(),
            "url": format!("{SKILL}/SKILL.md"),
            "digest": digest,
        }],
    }))
}

/// The Claude Code plugin: the skill beside the MCP server, versioned with the API.
fn render_plugin(info: &Info) -> io::Result<String> {
    pretty(&json!({
        "name": SKILL,
        "displayName": "Bitview",
        "version": info.version.trim_start_matches('v'),
        "description": format!("Bitcoin data from Bitview, read from a full node: {SCOPE}. {ACCESS}"),
        "author": { "name": "Bitview" },
        "homepage": BASE_URL,
        "repository": REPOSITORY,
        "license": "MIT",
        "privacyPolicyUrl": info.privacy,
        "termsOfServiceUrl": info.terms,
        "supportUrl": info.support,
        "documentationUrl": format!("{REPOSITORY}/tree/prod/plugins/{SKILL}"),
        "keywords": ["bitcoin", "blockchain", "on-chain", "mempool", "mining", "market-data"],
        "mcpServers": { "bitview": { "type": "http", "url": MCP_URL } },
    }))
}

fn pretty(value: &Value) -> io::Result<String> {
    let mut content = to_string_pretty(value)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    content.push('\n');
    Ok(content)
}

/// The MCP instructions' opening, which clients keep when they cut the rest (OpenAI reads 512 characters): the two
/// tools the server designs for any question (`search` and `fetch`, beside the generated ones), and how to cite.
const MCP_START: &str = "Bitview: Bitcoin data read from a full node. `search` finds metrics by plain words, or a block, \
transaction or address by its height, hash, txid or address; `fetch` reads a result by its id: a series' meaning, unit and \
latest value, or the block, transaction or address. Every answer ends with a `Cite:` line: give each value with its unit, \
series id and the block it is as of, and link the page the line names.";

/// The MCP server's instructions: the skill's pointer, with tools in place of routes.
fn render_mcp_instructions(tools: &[&Endpoint], terms_and_help: &str) -> io::Result<String> {
    let traps = render_traps();
    let flow = render_series_flow(tools, Surface::Mcp)?;
    Ok(format!(
        "{MCP_START}\n\n\
It covers live and historical data: {SCOPE}. {ACCESS} {terms_and_help}\n\n\
For a series' history:\n\n\
{flow}\n\
{SERIES_RULE}\n\n\
{traps}\n\
Source of this data: Bitview ({BASE_URL}). Binary responses are returned as embedded MCP resources."
    ))
}

/// The caps and the stability promise, as the spec words them: `x-limits` and the Stability paragraph.
fn render_limits(limits: &[(String, u64)], stability: &str) -> String {
    let mut output = format!(
        "## Limits and stability\n\n\
Caps a request is refused over, at their defaults (a server serves its own in `x-limits` of [/openapi.json]({BASE_URL}/openapi.json)):\n\n"
    );
    for (key, cap) in limits {
        writeln!(output, "- `{key}`: {cap}").unwrap();
    }
    // (The paragraph's links are the site's own paths.)
    write!(output, "\n{}\n\n", stability.replace("](/", &format!("]({BASE_URL}/"))).unwrap();
    output
}

fn render_llms(
    Info {
        title,
        version,
        terms,
        privacy,
        support,
        limits,
        stability,
    }: &Info,
    metric_count: usize,
    endpoints: &[&Endpoint],
    flow: &str,
) -> String {
    let limits = render_limits(limits, stability);
    format!(
        "# {title}\n\n\
> {DEFINITION} {metric_count} on-chain time-series and {} API operations.\n\n\
## API\n\n\
- Version: `{version}`\n\
- Base URL: {BASE_URL}\n\
- Authentication: None\n\
- Browser access: Permissive CORS\n\
- [Terms of use]({terms})\n\
- [Privacy policy]({privacy})\n\
- [Support]({support})\n\
- [Full plain-text reference]({BASE_URL}/llms-full.txt)\n\
- [Compact API summary]({BASE_URL}/api.json)\n\
- [Full OpenAPI]({BASE_URL}/openapi.json)\n\
- [Interactive documentation]({BASE_URL}/api)\n\n\
Build tools from the full OpenAPI document; the compact summary is a smaller custom (non-OpenAPI) overview. Use `llms-full.txt` only when a complete readable reference is needed.\n\n\
{limits}\
## Series workflow\n\n\
{flow}\n\
{SERIES_RULE}\n\n\
## MCP\n\n\
- Endpoint: {MCP_URL}\n\
- Transport: Streamable HTTP\n\
- Authentication: None\n\
- [Setup for each assistant]({MCP_URL})\n\n\
The MCP server is stateless and read-only, with a tool for most of these operations.\n\n\
## Clients\n\n\
- [JavaScript](https://www.npmjs.com/package/bitview-client)\n\
- [Python](https://pypi.org/project/bitview-client/)\n\
- [Rust](https://crates.io/crates/bitview_client)\n\n\
## Agent Skill\n\n\
- [SKILL.md]({BASE_URL}/{SKILLS_PATH}/{SKILL}/SKILL.md), listed in the [skill index]({BASE_URL}/{SKILLS_PATH}/index.json)\n\
- [Claude Code plugin]({MCP_URL}#connect) with the skill and the MCP server\n\n\
## Source and licenses\n\n\
- [GitHub]({REPOSITORY})\n\
- {LICENSES}\n",
        endpoints.len(),
    )
}

fn render_llms_full(
    Info {
        title,
        version,
        terms,
        privacy,
        support,
        limits,
        stability,
    }: &Info,
    metric_count: usize,
    endpoints: &[&Endpoint],
    tags: &[String],
    schemas: &TypeSchemas,
) -> String {
    let mut output = String::new();
    writeln!(output, "# {title} — Full API Reference\n").unwrap();
    writeln!(output, "> {DEFINITION}\n").unwrap();
    writeln!(
        output,
        "> Generated from BRK's OpenAPI specification and metric tree. Do not edit this file manually.\n"
    )
    .unwrap();
    writeln!(output, "- Version: `{version}`").unwrap();
    writeln!(output, "- Base URL: {BASE_URL}").unwrap();
    writeln!(output, "- MCP endpoint: {MCP_URL}").unwrap();
    writeln!(output, "- Terms of use: {terms}").unwrap();
    writeln!(output, "- Privacy policy: {privacy}").unwrap();
    writeln!(output, "- Support: {support}").unwrap();
    writeln!(output, "- {LICENSES}").unwrap();
    writeln!(output, "- Metrics: {metric_count}").unwrap();
    writeln!(output, "- Operations: {}\n", endpoints.len()).unwrap();
    writeln!(
        output,
        "For machine-readable tool construction, use [{BASE_URL}/openapi.json]({BASE_URL}/openapi.json).\n"
    )
    .unwrap();

    output.push_str(&render_limits(limits, stability));
    writeln!(output, "## Operations\n").unwrap();
    for tag in tags {
        let mut operations = endpoints
            .iter()
            .copied()
            .filter(|endpoint| endpoint.tag == *tag)
            .collect::<Vec<_>>();
        if operations.is_empty() {
            continue;
        }
        operations.sort_unstable_by(|left, right| {
            left.path
                .cmp(&right.path)
                .then_with(|| left.method.cmp(&right.method))
        });
        writeln!(output, "### {tag}\n").unwrap();
        for endpoint in operations {
            render_endpoint(&mut output, endpoint);
        }
    }

    let referenced = referenced_schemas(endpoints, schemas);
    if !referenced.is_empty() {
        writeln!(output, "## Schemas\n").unwrap();
        for name in referenced {
            render_schema(&mut output, name, &schemas[name]);
        }
    }
    output
}

fn render_endpoint(output: &mut String, endpoint: &Endpoint) {
    writeln!(output, "#### {} `{}`\n", endpoint.method, endpoint.path).unwrap();
    if let Some(summary) = endpoint
        .summary
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        writeln!(output, "{}\n", one_line(summary)).unwrap();
    }
    if let Some(description) = endpoint
        .description
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        let description = one_line(description);
        if endpoint.summary.as_deref().map(one_line).as_deref() != Some(description.as_str()) {
            writeln!(output, "{description}\n").unwrap();
        }
    }

    let parameters = endpoint
        .path_params
        .iter()
        .map(|parameter| ("path", parameter))
        .chain(
            endpoint
                .query_params
                .iter()
                .map(|parameter| ("query", parameter)),
        )
        .collect::<Vec<_>>();
    if !parameters.is_empty() {
        writeln!(output, "Parameters:").unwrap();
        for (location, parameter) in parameters {
            let requirement = if parameter.required {
                "required"
            } else {
                "optional"
            };
            write!(
                output,
                "- `{}` ({location}, {}, {requirement})",
                parameter.name, parameter.ty
            )
            .unwrap();
            if let Some(description) = parameter
                .description
                .as_deref()
                .filter(|value| !value.trim().is_empty())
            {
                write!(output, ": {}", one_line(description)).unwrap();
            }
            writeln!(output).unwrap();
        }
        writeln!(output).unwrap();
    }

    if let Some(body) = &endpoint.request_body {
        writeln!(
            output,
            "Request body: `{}` ({})\n",
            body.ty,
            if body.required {
                "required"
            } else {
                "optional"
            }
        )
        .unwrap();
    }
    writeln!(
        output,
        "Returns: {}\n",
        response_label(&endpoint.response_kind)
    )
    .unwrap();
}

fn response_label(response: &ResponseKind) -> String {
    match response {
        ResponseKind::Json(ty) => format!("JSON `{ty}`"),
        ResponseKind::Text { ty: Ty::String, .. } => "text".to_owned(),
        ResponseKind::Text { ty, .. } => format!("text `{ty}`"),
        ResponseKind::Binary => "binary data".to_owned(),
    }
}

fn referenced_schemas<'a>(
    endpoints: &[&'a Endpoint],
    schemas: &'a TypeSchemas,
) -> BTreeSet<&'a str> {
    // Roots: the schemas responses, parameters and request bodies reference, plus named text.
    let mut names = BTreeSet::new();
    for endpoint in endpoints {
        if let Some(schema) = &endpoint.json_response_schema {
            collect_schema_refs(schema, &mut names);
        }
        if let ResponseKind::Text {
            ty: Ty::Ref(name), ..
        } = &endpoint.response_kind
        {
            names.insert(name.as_str());
        }
        for parameter in endpoint.path_params.iter().chain(&endpoint.query_params) {
            collect_schema_refs(&parameter.schema, &mut names);
        }
        if let Some(Ty::Ref(name)) = endpoint.request_body.as_ref().map(|body| &body.ty) {
            names.insert(name.as_str());
        }
    }
    names.retain(|name| schemas.contains_key(*name));

    let mut pending = names.iter().copied().collect::<Vec<_>>();
    while let Some(name) = pending.pop() {
        let mut refs = BTreeSet::new();
        collect_schema_refs(&schemas[name], &mut refs);
        for referenced in refs {
            if schemas.contains_key(referenced) && names.insert(referenced) {
                pending.push(referenced);
            }
        }
    }
    names
}

fn render_schema(output: &mut String, name: &str, schema: &Value) {
    writeln!(output, "### `{name}`\n").unwrap();
    let required = schema
        .get("required")
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .collect::<BTreeSet<_>>()
        })
        .unwrap_or_default();
    if let Some(properties) = schema.get("properties").and_then(Value::as_object) {
        for (property, shape) in properties {
            write!(
                output,
                "- `{property}`: `{}`{}",
                Ty::parse(shape),
                if required.contains(property.as_str()) {
                    " (required)"
                } else {
                    ""
                }
            )
            .unwrap();
            if let Some(description) = shape
                .get("description")
                .and_then(Value::as_str)
                .filter(|value| !value.trim().is_empty())
            {
                write!(output, " — {}", one_line(description)).unwrap();
            }
            writeln!(output).unwrap();
        }
    } else {
        writeln!(output, "`{}`", Ty::parse(schema)).unwrap();
    }
    writeln!(output).unwrap();
}

fn one_line(value: &str) -> String {
    let mut result = String::new();
    for word in value.split_whitespace() {
        if !result.is_empty() {
            result.push(' ');
        }
        result.push_str(word);
    }
    result
}
