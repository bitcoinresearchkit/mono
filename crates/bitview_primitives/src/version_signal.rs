use std::{fmt, ops::RangeInclusive};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::BlockVersion;

/// What a block sets in its version to signal for a deployment.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum VersionSignal {
    /// A BIP-9 bit: the version's top three bits are 001 and this bit is 1.
    Bit(u8),
    /// A version number: the version, read as a signed integer, is this number or more, as Bitcoin
    /// Core's `IsSuperMajority` counted it.
    Version(i32),
}

impl VersionSignal {
    /// The bits a deployment can signal with: BIP-320 leaves bits 13 to 28 to version rolling.
    pub const BITS: RangeInclusive<u8> = 0..=12;
    /// The version numbers the upgrades before BIP-9 signalled with: 2 (BIP-34), 3 (BIP-66) and
    /// 4 (BIP-65).
    pub const VERSIONS: RangeInclusive<i32> = 2..=4;
}

/// The signal's key in the series tree: `bit4`, `v2`.
impl fmt::Display for VersionSignal {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Bit(bit) => write!(f, "bit{bit}"),
            Self::Version(number) => write!(f, "v{number}"),
        }
    }
}

impl BlockVersion {
    /// Whether it signals `signal`.
    pub fn signals(self, signal: VersionSignal) -> bool {
        let version = u32::from(self) as i32;
        match signal {
            VersionSignal::Bit(bit) => {
                bitcoin::block::Version::from_consensus(version).is_signalling_soft_fork(bit)
            }
            VersionSignal::Version(number) => version >= number,
        }
    }
}
