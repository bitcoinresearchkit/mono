use std::{collections::BTreeSet, sync::Arc};

use bitview_primitives::{Accumulation, Index, SeriesName};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, JsonSchema)]
pub struct SeriesLeaf {
    #[schemars(with = "SeriesName")]
    pub name: String,
    /// The value type, by its schema's name (e.g., "Sats", "Ratio").
    pub kind: String,
    pub indexes: BTreeSet<Index>,
    /// Indexes whose values can be null: a missing value (e.g. a period before the first block) or an
    /// undefined one (e.g. NaN).
    pub nullable: BTreeSet<Index>,
    /// Human-readable metric definition, when documented.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<Arc<str>>,
    /// How its values combine over time: summed over a window, read at a point, or differenced
    /// across one.
    pub accumulation: Accumulation,
    /// What its values measure, when that isn't its value type's unit (e.g. dollars that are a
    /// price per bitcoin, not an amount).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<Arc<str>>,
}

impl SeriesLeaf {
    pub fn new(name: String, kind: String, indexes: BTreeSet<Index>) -> Self {
        Self {
            name,
            kind,
            indexes,
            nullable: BTreeSet::new(),
            description: None,
            // The series' own, set from its metadata when the registry is built, as is its unit.
            accumulation: Accumulation::UNDECLARED,
            unit: None,
        }
    }

    /// Two occurrences of a series agree unless both are described, differently.
    pub(crate) fn descriptions_agree(a: Option<&Arc<str>>, b: Option<&Arc<str>>) -> bool {
        a.zip(b).is_none_or(|(a, b)| a == b)
    }

    /// Merge compatible metadata for another occurrence of the same series: none unless both
    /// hold one value type and their descriptions agree.
    pub(crate) fn merge(&mut self, other: &Self) -> Option<()> {
        if self.kind != other.kind
            || !Self::descriptions_agree(self.description.as_ref(), other.description.as_ref())
        {
            return None;
        }
        if self.description.is_none() {
            self.description.clone_from(&other.description);
        }
        self.indexes.extend(other.indexes.iter().copied());
        self.nullable.extend(other.nullable.iter().copied());
        Some(())
    }
}
