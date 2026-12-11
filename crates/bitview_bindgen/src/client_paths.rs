//! The typed series paths each generated client exposes.

use bitview_catalog::{SeriesAlias, TreeNode};
use bitview_primitives::Index;

use crate::{js_field_name, python_field_name, rust_field_name};

/// One series leaf as reached through the typed tree of each client, e.g.
/// `market.ath.days_since` (Rust, Python) and `market.ath.daysSince` (JavaScript).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClientPath {
    pub series: String,
    pub indexes: Vec<Index>,
    pub rust: String,
    pub javascript: String,
    pub python: String,
}

/// Every leaf's typed path, in catalog order, then each alias's at its released place (deprecated
/// in the clients), named exactly as the generators name fields.
pub fn client_paths(catalog: &TreeNode, aliases: &[SeriesAlias]) -> Vec<ClientPath> {
    let mut paths = Vec::new();
    collect(catalog, &mut Vec::new(), &mut paths);
    for alias in aliases {
        let target = (paths.iter().find(|path| path.series == alias.target))
            .unwrap_or_else(|| panic!("series alias {}: no series {}", alias.name, alias.target));
        let keys: Vec<&str> = alias.path.iter().map(String::as_str).collect();
        paths.push(ClientPath::new(
            alias.name.clone(),
            target.indexes.clone(),
            &keys,
        ));
    }
    paths
}

fn collect<'a>(node: &'a TreeNode, keys: &mut Vec<&'a str>, paths: &mut Vec<ClientPath>) {
    match node {
        TreeNode::Branch(branch) => {
            for (key, child) in branch.iter() {
                keys.push(key);
                collect(child, keys, paths);
                keys.pop();
            }
        }
        TreeNode::Leaf(leaf) => paths.push(ClientPath::new(
            leaf.leaf.name.clone(),
            leaf.leaf.indexes.iter().copied().collect(),
            keys,
        )),
    }
}

impl ClientPath {
    fn new(series: String, indexes: Vec<Index>, keys: &[&str]) -> Self {
        let join = |name: fn(&str) -> String| {
            keys.iter()
                .map(|key| name(key))
                .collect::<Vec<_>>()
                .join(".")
        };
        Self {
            series,
            indexes,
            rust: join(rust_field_name),
            javascript: join(js_field_name),
            python: join(python_field_name),
        }
    }
}
