use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value, from_str, to_string};

mod http_operation;
mod operation;
mod parameter;

pub use http_operation::HttpOperation;
pub use operation::Operation;
pub use parameter::{Parameter, ParameterLocation};

use super::designed;

const MANIFEST_JSON: &str = include_str!("../../mcp/manifest.json");

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    schema_version: u32,
    instructions: String,
    skill: Skill,
    operations: Vec<ManifestOperation>,
}

/// The skill served over the skills extension, as bindgen wrote it: frontmatter, and each file with its digest and
/// size.
#[derive(Debug, Deserialize)]
pub struct Skill {
    pub frontmatter: Map<String, Value>,
    /// The sentence the 2026-07-28 instructions point at the skill with, naming its URI.
    pub pointer: String,
    pub files: Vec<SkillFile>,
}

#[derive(Debug, Deserialize)]
pub struct SkillFile {
    pub path: String,
    pub digest: String,
    pub size: usize,
    pub text: String,
}

#[derive(Debug, Deserialize)]
struct ManifestOperation {
    tool: Map<String, Value>,
    http: HttpOperation,
}

#[derive(Debug)]
pub struct Catalog {
    instructions: String,
    skill: Skill,
    /// Every tool as one compact JSON array, written once: `tools/list` sends it as it is.
    tools_json: String,
    operations: BTreeMap<String, Operation>,
}

impl Catalog {
    /// The manifest is generated and checked by bitview_bindgen; here it is only indexed.
    pub fn embedded() -> Self {
        let manifest: Manifest =
            from_str(MANIFEST_JSON).expect("generated LLM manifest is valid; run `cargo bindgen`");
        debug_assert_eq!(manifest.schema_version, 3);
        debug_assert!(!manifest.operations.is_empty());

        // `Mcp-Param-*` headers are not checked: no tool may ask for one.
        debug_assert!(!MANIFEST_JSON.contains("x-mcp-header"));
        let names = manifest
            .operations
            .iter()
            .map(|operation| operation.tool["name"].as_str().expect("a tool has a name"))
            .collect::<Vec<_>>();
        debug_assert!(names.is_sorted(), "generated tools are sorted by name");
        // The designed tools join the generated ones, the list kept in name order.
        let mut tools = manifest
            .operations
            .iter()
            .map(|operation| Value::Object(operation.tool.clone()))
            .chain(designed::TOOLS.iter().map(designed::Tool::json))
            .collect::<Vec<_>>();
        tools.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
        let tools_json = to_string(&tools).expect("a JSON value serializes");
        let tool_count = tools.len() - designed::TOOLS.len();
        let operations = manifest
            .operations
            .into_iter()
            .map(|ManifestOperation { tool, http }| {
                let name = tool["name"].as_str().unwrap().to_owned();
                let title = tool["title"].as_str().expect("a tool has a title").to_owned();
                (name.clone(), Operation { name, title, http })
            })
            .collect::<BTreeMap<_, _>>();
        debug_assert_eq!(operations.len(), tool_count, "duplicate generated tool name");
        debug_assert!(
            designed::TOOLS.iter().all(|tool| !operations.contains_key(tool.name)),
            "a designed tool shares a generated tool's name"
        );

        Self {
            instructions: manifest.instructions,
            skill: manifest.skill,
            tools_json,
            operations,
        }
    }

    /// The server's instructions, generated with the skill and llms.txt from one series flow.
    pub fn instructions(&self) -> &str {
        &self.instructions
    }

    pub fn skill(&self) -> &Skill {
        &self.skill
    }

    pub fn tools_json(&self) -> &str {
        &self.tools_json
    }

    /// Generated and designed.
    pub fn tool_count(&self) -> usize {
        self.operations.len() + designed::TOOLS.len()
    }

    pub fn operation(&self, name: &str) -> Option<&Operation> {
        self.operations.get(name)
    }

    /// Every tool, by name.
    pub fn operations(&self) -> impl Iterator<Item = &Operation> {
        self.operations.values()
    }
}
