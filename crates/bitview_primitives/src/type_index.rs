use std::{
    fmt::{Display, Formatter, Result},
    ops::Add,
};

use derive_more::{Deref, DerefMut, From, Into};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[cfg(feature = "storage")]
use vecdb::{Formattable, Pco};

/// An index within its type (0 for the first P2WPKH address).
#[derive(
    Debug,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Clone,
    Copy,
    Default,
    Serialize,
    Deserialize,
    JsonSchema,
    Hash,
    From,
    Into,
)]
#[into(u32, u64)]
#[cfg_attr(feature = "storage", derive(Pco))]
pub struct TypeIndex(u32);

impl TypeIndex {
    pub const COINBASE: Self = Self(u32::MAX);

    pub fn new(i: u32) -> Self {
        Self(i)
    }

    pub fn increment(&mut self) {
        self.0 += 1;
    }

    pub fn copy_then_increment(&mut self) -> Self {
        let i = *self;
        self.increment();
        i
    }
}

impl From<u64> for TypeIndex {
    #[inline]
    fn from(value: u64) -> Self {
        Self(value as u32)
    }
}

impl From<usize> for TypeIndex {
    #[inline]
    fn from(value: usize) -> Self {
        Self(value as u32)
    }
}
impl From<TypeIndex> for usize {
    #[inline]
    fn from(value: TypeIndex) -> Self {
        value.0 as usize
    }
}

impl Add<u32> for TypeIndex {
    type Output = Self;
    fn add(self, rhs: u32) -> Self::Output {
        Self(self.0 + rhs)
    }
}
impl Add<usize> for TypeIndex {
    type Output = Self;
    fn add(self, rhs: usize) -> Self::Output {
        Self(self.0 + rhs as u32)
    }
}

impl Add<TypeIndex> for TypeIndex {
    type Output = Self;
    fn add(self, rhs: TypeIndex) -> Self::Output {
        Self(self.0 + rhs.0)
    }
}

brk_types::impl_store_value!(TypeIndex, u32);

brk_types::impl_checked_sub!(TypeIndex);

brk_types::impl_int_format!(TypeIndex);

/// A [`TypeIndex`] newtype for one script type's entities, with its `Index` name and initial vec
/// capacity.
macro_rules! typed_index {
    ($(#[$meta:meta])* $name:ident, $index_name:literal, $capacity:expr) => {
        $(#[$meta])*
        #[derive(
            Debug,
            PartialEq,
            Eq,
            PartialOrd,
            Ord,
            Clone,
            Copy,
            Deref,
            DerefMut,
            Default,
            Serialize,
            Deserialize,
            JsonSchema,
            From,
            Into,
        )]
        #[from(TypeIndex, u32)]
        #[into(TypeIndex, u32, u64)]
        #[cfg_attr(feature = "storage", derive(Pco))]
        pub struct $name(TypeIndex);

        impl From<usize> for $name {
            #[inline]
            fn from(value: usize) -> Self {
                Self(TypeIndex::from(value))
            }
        }

        impl From<$name> for usize {
            #[inline]
            fn from(value: $name) -> Self {
                Self::from(value.0)
            }
        }

        impl Add<usize> for $name {
            type Output = Self;
            #[inline]
            fn add(self, rhs: usize) -> Self::Output {
                Self(self.0 + rhs)
            }
        }

        brk_types::impl_checked_sub!($name);
        brk_types::impl_index!(pub(crate) $name, $index_name, capacity = $capacity);

        impl Display for $name {
            fn fmt(&self, f: &mut Formatter<'_>) -> Result {
                self.0.fmt(f)
            }
        }

        #[cfg(feature = "storage")]
        impl Formattable for $name {
            #[inline(always)]
            fn write_to(&self, buf: &mut Vec<u8>) {
                self.0.write_to(buf);
            }
        }
    };
}

typed_index!(
    /// Index of a P2PK address with an uncompressed (65-byte) public key.
    P2PK65AddressIndex, "p2pk65_address_index", 250_000
);
typed_index!(
    /// Index of a P2PK address with a compressed (33-byte) public key.
    P2PK33AddressIndex, "p2pk33_address_index", 40_000
);
typed_index!(
    /// Index of a P2PKH address.
    P2PKHAddressIndex, "p2pkh_address_index", 750_000_000
);
typed_index!(
    /// Index of a P2SH address.
    P2SHAddressIndex, "p2sh_address_index", 500_000_000
);
typed_index!(
    /// Index of a P2WPKH address.
    P2WPKHAddressIndex, "p2wpkh_address_index", 500_000_000
);
typed_index!(
    /// Index of a P2WSH address.
    P2WSHAddressIndex, "p2wsh_address_index", 50_000_000
);
typed_index!(
    /// Index of a P2TR (taproot) address.
    P2TRAddressIndex, "p2tr_address_index", 100_000_000
);
typed_index!(
    /// Index of a P2A (pay-to-anchor) address.
    P2AAddressIndex, "p2a_address_index", 1_000_000
);
typed_index!(
    /// Index of a P2MS (bare multisig) output.
    P2MSOutputIndex, "p2ms_output_index", 4_000_000
);
typed_index!(
    /// Index of an OP_RETURN output.
    OpReturnOutputIndex, "op_return_output_index", 0
);
typed_index!(
    /// Index of an output with an empty script.
    EmptyScriptOutputIndex, "empty_script_output_index", 0
);
typed_index!(
    /// Index of an output with an unrecognized script.
    UnknownScriptOutputIndex, "unknown_script_output_index", 200_000
);
typed_index!(
    /// Index into the addresses plugin's sidecar of funded-address records.
    FundedAddressIndex, "funded_address_index", 70_000_000
);
typed_index!(
    /// Index into the addresses plugin's sidecar of empty-address records that do not fit inline.
    ExtendedEmptyAddressIndex, "extended_empty_address_index", 1 << 30
);
