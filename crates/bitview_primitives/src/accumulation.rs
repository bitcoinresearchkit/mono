use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// How a series' values combine over time.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Accumulation {
    /// An amount per block or transaction, and at a time-period index, where the series has one,
    /// the period's total (a block's fees, a day's): sum it over any other window.
    Flow,
    /// A state at each point (a price, the supply held, a ratio): read it at a point.
    Level,
    /// Already a running total since the start of the chain: its flow over a window is its difference across it.
    Cumulative,
}

impl Accumulation {
    /// A series no declaration covers is read at a point: the families that sum a base (per
    /// block, cumulative, rolling) declare theirs where they're defined, so every use carries it.
    pub const UNDECLARED: Self = Self::Level;

    /// What a flow or running total answers at a time-period index, for its description: said
    /// here once, for every such series, where its fields would each say it (or forget to). A
    /// level has no one answer: most take the period's last block, some are kept a day at a time.
    pub const fn at_periods(self) -> Option<&'static str> {
        match self {
            Self::Flow => Some("At time-period indexes, the total over the period."),
            Self::Cumulative => Some(
                "At time-period indexes, the value at the last block at or before the period's end.",
            ),
            Self::Level => None,
        }
    }
}
