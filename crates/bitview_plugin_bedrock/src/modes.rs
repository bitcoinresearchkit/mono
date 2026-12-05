use bitview_primitives::BoundedRatio;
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

/// Each version's historical loss-share thresholds as published: undefined (NaN) until it has
/// enough history.
pub type Thresholds = Modes<Measures<Percentiles<BoundedRatio>>>;
