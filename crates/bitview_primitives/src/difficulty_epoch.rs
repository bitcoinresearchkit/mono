use brk_types::Height;
use derive_more::Into;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::FromCoarserIndex;

#[cfg(feature = "storage")]
use vecdb::Pco;

/// Index of a difficulty epoch on the active chain.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default, Serialize, Deserialize, JsonSchema, Into,
)]
#[into(f64)]
#[cfg_attr(feature = "storage", derive(Pco))]
pub struct DifficultyEpoch(u16);

brk_types::impl_integer_index!(DifficultyEpoch, u16);
brk_types::impl_index!(pub(crate) DifficultyEpoch, "difficulty_epoch");

impl From<Height> for DifficultyEpoch {
    #[inline]
    fn from(value: Height) -> Self {
        let epoch = u32::from(value) / brk_types::chain().difficulty_interval;
        Self(u16::try_from(epoch).expect("Block height exceeds 65,536 difficulty epochs"))
    }
}

impl From<f64> for DifficultyEpoch {
    #[inline]
    fn from(value: f64) -> Self {
        Self(value.round() as u16)
    }
}

impl FromCoarserIndex<DifficultyEpoch> for Height {
    fn max_from_unbounded(coarser: DifficultyEpoch) -> usize {
        (usize::from(coarser) + 1) * brk_types::chain().difficulty_interval as usize - 1
    }
}
