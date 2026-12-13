use derive_more::From;
use vecdb::Formattable;

use crate::{Bitcoin as FloatBitcoin, Sats};

/// A bitcoin amount held as its satoshis, for the BTC views of block amounts and their sums: written
/// from the integer, so every satoshi shows. An `f64` keeps 1-sat steps only below 2^26 BTC, which
/// cumulative and window sums pass.
///
/// Named `Bitcoin` (crate-wide `ExactBitcoin`) because a series' short type name is its value type on the
/// wire: to clients it is the `f64`-held [`FloatBitcoin`], same schema and nullability.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, From)]
pub struct Bitcoin(Sats);

impl From<Bitcoin> for f64 {
    /// The `f64` amount [`FloatBitcoin`] holds, for computing.
    #[inline]
    fn from(value: Bitcoin) -> Self {
        f64::from(FloatBitcoin::from(value.0))
    }
}

#[cfg(feature = "schemars")]
impl schemars::JsonSchema for Bitcoin {
    fn inline_schema() -> bool {
        FloatBitcoin::inline_schema()
    }

    fn schema_name() -> std::borrow::Cow<'static, str> {
        FloatBitcoin::schema_name()
    }

    fn schema_id() -> std::borrow::Cow<'static, str> {
        FloatBitcoin::schema_id()
    }

    fn json_schema(generator: &mut schemars::SchemaGenerator) -> schemars::Schema {
        FloatBitcoin::json_schema(generator)
    }
}

impl Formattable for Bitcoin {
    /// Never undefined, but one value type with [`FloatBitcoin`], which can be (NaN).
    const UNDEFINED: bool = true;

    /// A decimal with a fraction, `.0` for a whole amount, as [`FloatBitcoin`] writes one.
    fn write_to(&self, buf: &mut Vec<u8>) {
        let sats = u64::from(self.0);
        let mut whole = itoa::Buffer::new();
        buf.extend_from_slice(whole.format(sats / Sats::ONE_BTC_U64).as_bytes());
        buf.push(b'.');
        // One BTC plus the fraction keeps the fraction's leading zeros: drop the leading 1.
        let mut fraction = itoa::Buffer::new();
        let digits = fraction.format(Sats::ONE_BTC_U64 + sats % Sats::ONE_BTC_U64)[1..]
            .trim_end_matches('0');
        buf.extend_from_slice(if digits.is_empty() { b"0" } else { digits.as_bytes() });
    }
}
