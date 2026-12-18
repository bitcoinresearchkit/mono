use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Whether an address's public key is on show, and the first reason it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AddressExposed {
    /// `true` when the chain or the mempool shows the key. `false` says only that they don't: not
    /// that the key is safe, which no address can promise.
    pub exposed: bool,

    /// The first reason that applies, `null` when not exposed.
    pub by: Option<ExposedBy>,
}

impl AddressExposed {
    pub const HIDDEN: Self = Self {
        exposed: false,
        by: None,
    };

    pub const fn by(by: ExposedBy) -> Self {
        Self {
            exposed: true,
            by: Some(by),
        }
    }
}

/// Why an address's public key is on show, in the order the reasons are tried.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum ExposedBy {
    /// Its type holds the key: `p2pk33`, `p2pk65` or `p2tr`.
    Type,
    /// A confirmed transaction spent from it.
    Spent,
    /// A transaction in the mempool spends from it.
    Pending,
    /// Another address of the same key shows it.
    Sibling,
}
