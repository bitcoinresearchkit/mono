use derive_more::{From, Into};
#[cfg(feature = "schemars")]
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// Index of the output being spent in the previous transaction (coinbase inputs: 4294967295)
#[derive(
    Debug, Default, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Hash, From, Into,
)]
#[from(u16, u32)]
#[into(u32, u64)]
#[cfg_attr(feature = "schemars", derive(JsonSchema))]
#[cfg_attr(feature = "schemars", schemars(extend("examples" = [0, 1, 2, 5, 10])))]
pub struct Vout(u32);

impl Vout {
    pub const ZERO: Self = Vout(0);
    /// Also the protocol's coinbase vout.
    pub const MAX: Self = Vout(u32::MAX);

    pub fn is_zero(&self) -> bool {
        *self == Self::ZERO
    }
}

impl From<usize> for Vout {
    #[inline]
    fn from(value: usize) -> Self {
        debug_assert!(
            u32::try_from(value).is_ok(),
            "vout {value} does not fit a u32"
        );
        Self(value as u32)
    }
}

impl From<Vout> for usize {
    #[inline]
    fn from(value: Vout) -> Self {
        value.0 as usize
    }
}

crate::impl_int_format!(Vout);
