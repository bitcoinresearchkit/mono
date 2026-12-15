use std::{
    collections::{BTreeSet, btree_map::Entry},
    io,
    path::PathBuf,
};

use bitview_catalog::{SeriesAlias, TreeNode};
use serde_json::Value;

/// Where each output goes. Rust, CLI, JavaScript, Python and the MCP tool manifest
/// (`llm_manifest`) take a file path; each `llm` call adds a root directory for `llms.txt` and
/// `llms-full.txt` and the site's Agent Skill index, each `plugin` call a Claude Code plugin folder
/// (its manifest and the skill). Missing parent directories are created.
#[derive(Debug, Clone, Default)]
pub struct ClientOutputPaths {
    rust: Option<PathBuf>,
    cli: Option<PathBuf>,
    javascript: Option<PathBuf>,
    python: Option<PathBuf>,
    llm: Vec<PathBuf>,
    plugin: Vec<PathBuf>,
    llm_manifest: Option<PathBuf>,
}

impl ClientOutputPaths {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn rust(mut self, path: impl Into<PathBuf>) -> Self {
        self.rust = Some(path.into());
        self
    }

    pub fn cli(mut self, path: impl Into<PathBuf>) -> Self {
        self.cli = Some(path.into());
        self
    }

    pub fn javascript(mut self, path: impl Into<PathBuf>) -> Self {
        self.javascript = Some(path.into());
        self
    }

    pub fn python(mut self, path: impl Into<PathBuf>) -> Self {
        self.python = Some(path.into());
        self
    }

    pub fn llm(mut self, root: impl Into<PathBuf>) -> Self {
        self.llm.push(root.into());
        self
    }

    pub fn plugin(mut self, root: impl Into<PathBuf>) -> Self {
        self.plugin.push(root.into());
        self
    }

    pub fn llm_manifest(mut self, path: impl Into<PathBuf>) -> Self {
        self.llm_manifest = Some(path.into());
        self
    }
}

mod client_paths;
mod constants;
mod generators;
mod model;
mod openapi;
mod site_pages;
#[cfg(test)]
mod tests;
mod topological;
mod types;

pub use client_paths::*;
pub use generators::write_if_changed;
pub(crate) use generators::*;
pub(crate) use openapi::*;
pub use site_pages::fill_site_pages;
pub use types::*;

use constants::*;

pub(crate) const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Names the clients and their languages define, which series-tree shapes must not take (schema
/// type names and type-parameter letters are reserved as well).
const RUNTIME_TYPE_NAMES: &[&str] = &[
    // Client runtimes.
    "AnyDateSeriesData",
    "AnyDateSeriesEndpoint",
    "AnySeriesData",
    "AnySeriesEndpoint",
    "AnySeriesPattern",
    "BitviewClient",
    "BitviewClientBase",
    "BitviewClientOptions",
    "BitviewError",
    "ClientFetchOptions",
    "DateIndex",
    "DateRangeBuilder",
    "DateSeriesData",
    "DateSeriesDataExtras",
    "DateSeriesEndpoint",
    "DateSeriesFetchArg",
    "DateSkippedBuilder",
    "DateThenable",
    "LazyNode",
    "Node",
    "RangeBuilder",
    "SeriesData",
    "SeriesDataBase",
    "SeriesEndpoint",
    "SeriesFetchArg",
    "SeriesPattern",
    "SeriesValue",
    "SkippedBuilder",
    "Thenable",
    // JavaScript globals and the TypeScript utility types the client's JSDoc uses.
    "AbortSignal",
    "Array",
    "ArrayBuffer",
    "BigInt",
    "Boolean",
    "Date",
    "Error",
    "Iterable",
    "Map",
    "Number",
    "Object",
    "Partial",
    "Promise",
    "PromiseLike",
    "Readonly",
    "Record",
    "RequestInit",
    "Response",
    "Set",
    "Symbol",
    "URL",
    "URLSearchParams",
    "Uint8Array",
    // Python keywords and imports.
    "Any",
    "Callable",
    "Dict",
    "False",
    "Generic",
    "HTTPConnection",
    "HTTPException",
    "HTTPSConnection",
    "Iterator",
    "List",
    "Literal",
    "None",
    "Optional",
    "Protocol",
    "T",
    "True",
    "Tuple",
    "TypeVar",
    "TypedDict",
    "Union",
    // Rust keywords, prelude and imports.
    "Arc",
    "Box",
    "Err",
    "FnMut",
    "Ok",
    "OnceLock",
    "Option",
    "Result",
    "Self",
    "Send",
    "Some",
    "String",
    "Sync",
    "Vec",
];

/// Generate every output that `output_paths` gives a location, from a series catalog, its series
/// aliases (the clients keep them at their released places, deprecated) and the OpenAPI JSON.
///
/// ```ignore
/// let paths = ClientOutputPaths::new()
///     .rust("crates/bitview_client/src/generated.rs")
///     .llm("website");
/// generate_clients(&catalog, &aliases, &openapi_json, &paths)?;
/// ```
pub fn generate_clients(
    catalog: &TreeNode,
    aliases: &[SeriesAlias],
    openapi_json: &str,
    output_paths: &ClientOutputPaths,
) -> io::Result<()> {
    let (spec, mut schemas) = parse_openapi_json(openapi_json)?;
    let endpoints = extract_endpoints(&spec, &schemas)?;
    collect_leaf_type_schemas(catalog, &mut schemas);
    let schema_values: Vec<_> = schemas.values().cloned().collect();
    for schema in &schema_values {
        collect_schema_definitions(schema, &mut schemas);
    }
    let used = used_schemas(openapi_json, catalog, &schemas)?;
    schemas.retain(|name, _| used.contains(name));

    // Every client renders the series tree from one model, with the same shape names.
    let accessors = detect_index_patterns(catalog);
    let model = model::Model::build(catalog, aliases);
    let reserved = schemas
        .keys()
        .cloned()
        .chain(RUNTIME_TYPE_NAMES.iter().map(|&name| name.to_owned()))
        .chain(accessors.iter().map(|pattern| pattern.name.clone()))
        .collect();
    let shape_names = model.shape_names(&reserved);
    let value_types = value_types(catalog);

    if let Some(rust_path) = &output_paths.rust {
        generate_rust_client(
            &model,
            &shape_names,
            &accessors,
            &value_types,
            &endpoints,
            rust_path,
        )?;
    }

    if let Some(cli_path) = &output_paths.cli {
        generate_cli(&endpoints, cli_path)?;
    }

    if let Some(js_path) = &output_paths.javascript {
        generate_javascript_client(
            &model,
            &shape_names,
            &accessors,
            &value_types.undefined,
            &endpoints,
            &schemas,
            js_path,
        )?;
    }

    if let Some(python_path) = &output_paths.python {
        generate_python_client(
            &model,
            &shape_names,
            &accessors,
            &value_types.undefined,
            &endpoints,
            &schemas,
            python_path,
        )?;
    }

    generate_llm_clients(catalog, &model, &spec, &endpoints, &schemas, output_paths)?;

    Ok(())
}

/// Client type names a release published that now name no type, each with the current type that
/// has every field it had (and maybe more). The clients keep each as a deprecated alias of it, as
/// the series aliases keep released ids, so code naming it still compiles. Renaming the current
/// type re-points its released names here. A released name whose fields went away isn't kept, and
/// one kept whose field changed type keeps its other fields: either break goes in the changelog.
const RELEASED_TYPES: &[(&str, &str)] = &[
    ("Exposed", "Reuse"),
    ("AddressesReuseEvents", "ReusedEvents"),
    ("EntrySupply", "AwakeEntrySupply"),
    ("EntryCapital", "AwakeEntryCapital"),
    ("AwakeEntrySupplyBelowP99_9Floor", "AwakeEntrySupplyBetweenP95AndP98Floors"),
    ("MobileEntrySupplyBelowP99_9Floor", "MobileEntrySupplyBetweenP95AndP98Floors"),
    ("UnweightedEntrySupplyBelowP99_9Floor", "UnweightedEntrySupplyBetweenP95AndP98Floors"),
];

/// Each released type name with its current shape, checked: the current one is a shape's name and
/// the released one is none.
pub(crate) fn released_types(shape_names: &[String]) -> Vec<(&'static str, usize)> {
    let shape = |name: &str| shape_names.iter().position(|shape| shape == name);
    (RELEASED_TYPES.iter())
        .map(|&(released, current)| {
            assert!(
                shape(released).is_none(),
                "released type {released} names a type again"
            );
            let shape = shape(current)
                .unwrap_or_else(|| panic!("released type {released}: no type {current}"));
            (released, shape)
        })
        .collect()
}

/// The deprecation note on a released type name.
fn released_type_note(current: &str) -> String {
    format!("Use `{current}`: the same type under its current name, with every field it had.")
}

/// Add each leaf's value-type schema and the definitions it references (such as `Bitcoin` in
/// `Close<Bitcoin>`); OpenAPI schemas take precedence.
/// The schemas the clients use: those the API's operations reference (a request extractor's struct,
/// which aide spreads into parameters, isn't one), the series' value types, and what those
/// reference in turn.
fn used_schemas(
    openapi_json: &str,
    catalog: &TreeNode,
    schemas: &TypeSchemas,
) -> io::Result<BTreeSet<String>> {
    let spec: Value = serde_json::from_str(openapi_json)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let mut refs = BTreeSet::new();
    collect_schema_refs(&spec["paths"], &mut refs);
    let mut used: BTreeSet<String> = refs.into_iter().map(str::to_owned).collect();
    catalog.for_each_leaf(&mut |leaf| {
        used.insert(inner_type(&leaf.leaf.kind).to_owned());
        let mut refs = BTreeSet::new();
        collect_schema_refs(&leaf.schema, &mut refs);
        used.extend(refs.into_iter().map(str::to_owned));
    });
    let mut pending: Vec<String> = used.iter().cloned().collect();
    while let Some(name) = pending.pop() {
        let Some(schema) = schemas.get(&name) else {
            continue;
        };
        let mut refs = BTreeSet::new();
        collect_schema_refs(schema, &mut refs);
        for reference in refs {
            if used.insert(reference.to_owned()) {
                pending.push(reference.to_owned());
            }
        }
    }
    Ok(used)
}

fn collect_leaf_type_schemas(node: &TreeNode, schemas: &mut TypeSchemas) {
    node.for_each_leaf(&mut |leaf| {
        collect_schema_definitions(&leaf.schema, schemas);

        let type_name = inner_type(&leaf.leaf.kind).to_owned();
        if let Entry::Vacant(e) = schemas.entry(type_name) {
            let schema = unwrap_allof(&leaf.schema);
            let has_type = schema.get("type").is_some();
            let has_properties = schema.get("properties").is_some();
            let has_enum = schema.get("enum").is_some() || schema.get("oneOf").is_some();
            let is_ref = schema.get("$ref").is_some();

            if has_type || has_properties || has_enum || is_ref {
                e.insert(schema.clone());
            }
        }
    });
}

/// Add the referenced schemas a schemars schema carries in `definitions` (draft-07) or `$defs`
/// (2019-09+), keeping existing entries.
fn collect_schema_definitions(schema: &Value, schemas: &mut TypeSchemas) {
    for key in ["definitions", "$defs"] {
        if let Some(defs) = schema.get(key).and_then(Value::as_object) {
            for (name, def_schema) in defs {
                schemas
                    .entry(name.clone())
                    .or_insert_with(|| def_schema.clone());
            }
        }
    }
}
