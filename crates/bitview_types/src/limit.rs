use std::fmt;

use derive_more::{Deref, From};
use schemars::JsonSchema;
use serde::Deserialize;

/// Maximum number of results to return; each parameter states what omitting it means.
#[derive(Debug, Clone, Copy, Deref, From, Deserialize, JsonSchema)]
#[serde(transparent)]
#[allow(clippy::duplicated_attributes)]
#[schemars(extend("examples" = [1, 10, 100]))]
pub struct Limit(usize);

impl fmt::Display for Limit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}
