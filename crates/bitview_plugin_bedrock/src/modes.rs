use bitview_primitives::{BoundedRatio, NullableCount};
use bitview_traversable::Traversable;

use super::{Measures, Percentiles};

#[derive(Clone, Copy, Default, Traversable)]
pub struct Modes<T> {
    /// Bedrock's awake mode weights each UTXO age range by wakefulness—the
    /// share of its accumulated coin days that has been consumed—and
    /// calibrates against the resulting weighted shares in loss.
    #[traversable(lead = "Awake mode: coins weighted by how much of their holding time has been spent.")]
    pub awake: T,
    /// Bedrock's mobile mode weights each UTXO age range by mobility—the
    /// estimated probability that UTXOs of that age will ever be spent—and
    /// calibrates against the resulting weighted shares in loss.
    #[traversable(lead = "Mobile mode: coins weighted by how likely they are to be spent.")]
    pub mobile: T,
    /// Bedrock's unweighted mode gives every unspent satoshi equal weight and
    /// calibrates against the shares of all-chain supply and capital whose creation price
    /// exceeds spot.
    #[traversable(lead = "Unweighted mode: every coin counts the same.")]
    pub unweighted: T,
}

collection!(
    /// A Bedrock mode: the distribution weighted by wakefulness (Cointime) or mobility
    /// (Coinflow), or, last, the unweighted one they improve on.
    ModeId for Modes {
        Awake => awake,
        Mobile => mobile,
        Unweighted => unweighted,
    }
);

pub const MODE_COUNT: usize = ModeId::ALL.len();

impl ModeId {
    /// The mode's name in its ids: `bedrock_awake`.
    pub fn id(self) -> String {
        format!("bedrock_{}", self.name())
    }
}

/// A version's calibration at a block, by its loss share against the earlier blocks' since the
/// first halving, "at or beyond" counting ties.
#[derive(Clone, Copy)]
pub struct Calibrated {
    /// The loss-share thresholds as published: all undefined (NaN) before an earlier block's share.
    pub thresholds: Percentiles<BoundedRatio>,
    /// The earlier blocks at or beyond each threshold; undefined where it is.
    pub block_counts: Percentiles<NullableCount>,
    /// How many thresholds the block's share is at or beyond, 0 to 7: in the rock from 1.
    /// Undefined without the 95th percentile's.
    pub depth: NullableCount,
}

impl Calibrated {
    pub fn undefined() -> Self {
        Self {
            thresholds: Percentiles::undefined(),
            block_counts: Percentiles::from_fn(|_| NullableCount::NAN),
            depth: NullableCount::NAN,
        }
    }
}

/// Each version's calibration at a block.
pub type Calibrations = Modes<Measures<Calibrated>>;
