use brk_types::Transaction;
use schemars::JsonSchema;
use serde::Deserialize;

/// A range of one kind's transactions, numbered from the oldest
#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct KindTxs {
    /// The first transaction's number, from 0
    #[schemars(example = 671)]
    pub start: usize,
    /// The number after the last transaction's
    #[schemars(example = 696)]
    pub end: usize,
    /// Oldest first
    pub txs: Vec<Transaction>,
}
