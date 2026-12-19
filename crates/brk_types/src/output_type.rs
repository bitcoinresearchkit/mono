use std::fmt;
#[cfg(feature = "storage")]
use std::mem;
#[cfg(feature = "storage")]
use vecdb::Error as VecdbError;
#[cfg(feature = "storage")]
use vecdb::Result as VecdbResult;

use bitcoin::{
    AddressType, Opcode, Script, ScriptBuf,
    opcodes::all::{
        OP_CHECKMULTISIG, OP_CHECKSIG, OP_DUP, OP_EQUAL, OP_EQUALVERIFY, OP_HASH160,
        OP_PUSHBYTES_0, OP_PUSHBYTES_1, OP_PUSHBYTES_2, OP_PUSHBYTES_20, OP_PUSHBYTES_32,
        OP_PUSHNUM_1, OP_PUSHNUM_16, OP_RETURN,
    },
    script::Instruction,
};
use brk_error::Error;
#[cfg(feature = "schemars")]
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::AddressBytes;

#[cfg(feature = "storage")]
use vecdb::{Bytes, Formattable, Pco};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Hash)]
#[cfg_attr(feature = "schemars", derive(JsonSchema))]
#[serde(rename_all = "lowercase")]
#[repr(u8)]
/// An output's script type (P2PKH, P2WPKH, P2SH, P2TR…).
pub enum OutputType {
    P2PK65,
    P2PK33,
    P2PKH,
    P2MS,
    P2SH,
    #[serde(rename = "op_return")]
    OpReturn,
    P2WPKH,
    P2WSH,
    P2TR,
    P2A,
    #[serde(rename = "empty_script")]
    EmptyScript,
    #[serde(rename = "unknown_script")]
    UnknownScript,
}

impl fmt::Display for OutputType {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        fmt::Display::fmt(
            match self {
                Self::P2PK65 => "p2pk65",
                Self::P2PK33 => "p2pk33",
                Self::P2PKH => "p2pkh",
                Self::P2MS => "p2ms",
                Self::P2SH => "p2sh",
                Self::OpReturn => "op_return",
                Self::P2WPKH => "p2wpkh",
                Self::P2WSH => "p2wsh",
                Self::P2TR => "p2tr",
                Self::P2A => "p2a",
                Self::EmptyScript => "empty_script",
                Self::UnknownScript => "unknown_script",
            },
            f,
        )
    }
}

/// Output type names used by Esplora and mempool.space: `as_str` holds them, for the JSON writer
/// and the schema alike.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum OutputTypeNormalized {
    P2PK,
    P2PKH,
    P2MS,
    P2SH,
    OpReturn,
    P2WPKH,
    P2WSH,
    P2TR,
    P2A,
    Empty,
    Unknown,
}

impl OutputTypeNormalized {
    #[cfg(feature = "schemars")]
    const ALL: [Self; 11] = [
        Self::P2PK,
        Self::P2PKH,
        Self::P2MS,
        Self::P2SH,
        Self::OpReturn,
        Self::P2WPKH,
        Self::P2WSH,
        Self::P2TR,
        Self::P2A,
        Self::Empty,
        Self::Unknown,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::P2PK => "p2pk",
            Self::P2PKH => "p2pkh",
            Self::P2MS => "multisig",
            Self::P2SH => "p2sh",
            Self::OpReturn => "op_return",
            Self::P2WPKH => "v0_p2wpkh",
            Self::P2WSH => "v0_p2wsh",
            Self::P2TR => "v1_p2tr",
            Self::P2A => "anchor",
            Self::Empty => "empty",
            Self::Unknown => "unknown",
        }
    }
}

impl fmt::Display for OutputTypeNormalized {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.pad(self.as_str())
    }
}

#[cfg(feature = "schemars")]
impl JsonSchema for OutputTypeNormalized {
    fn schema_name() -> std::borrow::Cow<'static, str> {
        "OutputTypeNormalized".into()
    }

    fn json_schema(_: &mut schemars::SchemaGenerator) -> schemars::Schema {
        schemars::json_schema!({
            "description": "Output type names used by Esplora and mempool.space.",
            "type": "string",
            "enum": Self::ALL.map(Self::as_str),
        })
    }
}

impl OutputType {
    pub const COUNT: usize = Self::UnknownScript as usize + 1;

    #[cfg(feature = "storage")]
    fn is_valid(value: u8) -> bool {
        value <= Self::UnknownScript as u8
    }

    pub fn is_addr(&self) -> bool {
        !matches!(
            self,
            Self::P2MS | Self::OpReturn | Self::EmptyScript | Self::UnknownScript
        )
    }

    pub fn is_not_addr(&self) -> bool {
        !self.is_addr()
    }

    pub(crate) const fn normalized(self) -> OutputTypeNormalized {
        match self {
            Self::P2PK65 | Self::P2PK33 => OutputTypeNormalized::P2PK,
            Self::P2PKH => OutputTypeNormalized::P2PKH,
            Self::P2MS => OutputTypeNormalized::P2MS,
            Self::P2SH => OutputTypeNormalized::P2SH,
            Self::OpReturn => OutputTypeNormalized::OpReturn,
            Self::P2WPKH => OutputTypeNormalized::P2WPKH,
            Self::P2WSH => OutputTypeNormalized::P2WSH,
            Self::P2TR => OutputTypeNormalized::P2TR,
            Self::P2A => OutputTypeNormalized::P2A,
            Self::EmptyScript => OutputTypeNormalized::Empty,
            Self::UnknownScript => OutputTypeNormalized::Unknown,
        }
    }

    /// Whether the address type's public key is revealed at funding time (vs. only at spending
    /// time): P2PK33/P2PK65 carry the pubkey in the locking script, P2TR its tweaked output key.
    /// The hash-based types reveal it when spent; P2A has no key.
    pub fn pubkey_exposed_at_funding(&self) -> bool {
        matches!(self, Self::P2PK65 | Self::P2PK33 | Self::P2TR)
    }

    /// Whether the address type hides its public key behind a hash until the address first spends:
    /// the address types [`Self::pubkey_exposed_at_funding`] leaves, P2A aside.
    pub fn pubkey_exposed_by_spending(&self) -> bool {
        matches!(self, Self::P2PKH | Self::P2SH | Self::P2WPKH | Self::P2WSH)
    }
}

/// Bitcoin Core's `Solver` (`src/script/solver.cpp`), with its `WITNESS_UNKNOWN` and
/// `NONSTANDARD` both `UnknownScript`, and the empty script, nonstandard to Core, apart as
/// `EmptyScript`.
impl From<&Script> for OutputType {
    #[inline]
    fn from(script: &Script) -> Self {
        let bytes = script.as_bytes();

        match bytes.len() {
            0 => Self::EmptyScript,
            4 if bytes == [OP_PUSHNUM_1.to_u8(), OP_PUSHBYTES_2.to_u8(), 78, 115] => Self::P2A,
            22 if bytes[0] == OP_PUSHBYTES_0.to_u8() && bytes[1] == OP_PUSHBYTES_20.to_u8() => {
                Self::P2WPKH
            }
            23 if bytes[0] == OP_HASH160.to_u8()
                && bytes[1] == OP_PUSHBYTES_20.to_u8()
                && bytes[22] == OP_EQUAL.to_u8() =>
            {
                Self::P2SH
            }
            25 if bytes[0] == OP_DUP.to_u8()
                && bytes[1] == OP_HASH160.to_u8()
                && bytes[2] == OP_PUSHBYTES_20.to_u8()
                && bytes[23] == OP_EQUALVERIFY.to_u8()
                && bytes[24] == OP_CHECKSIG.to_u8() =>
            {
                Self::P2PKH
            }
            34 if bytes[0] == OP_PUSHBYTES_0.to_u8() && bytes[1] == OP_PUSHBYTES_32.to_u8() => {
                Self::P2WSH
            }
            34 if bytes[0] == OP_PUSHNUM_1.to_u8() && bytes[1] == OP_PUSHBYTES_32.to_u8() => {
                Self::P2TR
            }
            35 if p2pk_push(script).is_some_and(is_valid_pubkey_size) => Self::P2PK33,
            67 if p2pk_push(script).is_some_and(is_valid_pubkey_size) => Self::P2PK65,
            // Core's `TX_NULL_DATA`: after `OP_RETURN`, only what Core's `IsPushOnly` takes (opcodes
            // up to `OP_16`, pushes whole).
            _ if bytes[0] == OP_RETURN.to_u8()
                && Script::from_bytes(&bytes[1..]).is_push_only() =>
            {
                Self::OpReturn
            }
            _ if is_multisig(script) => Self::P2MS,
            _ => Self::UnknownScript,
        }
    }
}

impl From<&ScriptBuf> for OutputType {
    #[inline]
    fn from(script: &ScriptBuf) -> Self {
        Self::from(script.as_script())
    }
}

/// The number `OP_1` to `OP_16` pushes (Core's `CScript::DecodeOP_N`), `None` for another opcode.
#[inline]
pub fn decode_op_n(opcode: Opcode) -> Option<u8> {
    let (code, one) = (opcode.to_u8(), OP_PUSHNUM_1.to_u8());
    (one..=OP_PUSHNUM_16.to_u8())
        .contains(&code)
        .then(|| code - one + 1)
}

/// The push where a P2PK output's key goes, when `script` is shaped as one: a 33- or 65-byte push,
/// then `OP_CHECKSIG`. Whether it is a key is not asked.
pub fn p2pk_push(script: &Script) -> Option<&[u8]> {
    match script.as_bytes() {
        [first, key @ .., last]
            if *last == OP_CHECKSIG.to_u8()
                && matches!(key.len(), 33 | 65)
                && usize::from(*first) == key.len() =>
        {
            Some(key)
        }
        _ => None,
    }
}

/// Core's `CPubKey::ValidSize` (`src/pubkey.h`): a compressed (0x02, 0x03) or uncompressed
/// (0x04, 0x06, 0x07) key of the length its first byte says. Not a curve check.
pub(crate) fn is_valid_pubkey_size(key: &[u8]) -> bool {
    match key.first() {
        Some(0x02 | 0x03) => key.len() == 33,
        Some(0x04 | 0x06 | 0x07) => key.len() == 65,
        _ => false,
    }
}

/// Walks `script` as a bare multisig's shape: `m`, data pushes, `n` counting them,
/// `OP_CHECKMULTISIG` and nothing after, with 1 <= m <= n <= 20. Hands `push` each push where a
/// key goes and returns how many there are; `None` when the shape isn't there, whatever `push` saw.
fn walk_multisig<'a>(script: &'a Script, mut push: impl FnMut(&'a [u8])) -> Option<usize> {
    let bytes = script.as_bytes();
    if bytes.last() != Some(&OP_CHECKMULTISIG.to_u8()) {
        return None;
    }
    // Core's `GetScriptNumber`: `OP_1` to `OP_16`, or 17 to 20 as a one-byte push, the minimal one.
    let number = |at: usize, instruction: Instruction| match instruction {
        Instruction::Op(op) => decode_op_n(op).map(usize::from),
        Instruction::PushBytes(data) => match data.as_bytes() {
            &[n @ 17..=20] if bytes[at] == OP_PUSHBYTES_1.to_u8() => Some(usize::from(n)),
            _ => None,
        },
    };
    // A truncated push ends the walk, as in Core.
    let mut instructions = script.instruction_indices().map_while(Result::ok);
    let required = instructions
        .next()
        .and_then(|(at, first)| number(at, first))?;
    let mut pushes = 0;
    let total = loop {
        let (at, instruction) = instructions.next()?;
        if let Some(total) = number(at, instruction) {
            break total;
        }
        let Instruction::PushBytes(data) = instruction else {
            return None;
        };
        push(data.as_bytes());
        pushes += 1;
    };
    // The last byte is `OP_CHECKMULTISIG`, so the instruction there is it.
    let ends = matches!(instructions.next(), Some((at, _)) if at == bytes.len() - 1);
    (ends && total == pushes && required <= pushes).then_some(pushes)
}

/// The pushes where a bare multisig's keys go, when `script` is shaped as one: `m`, the pushes, `n`
/// counting them and `OP_CHECKMULTISIG`. Whether they are keys is not asked.
pub fn multisig_pushes(script: &Script) -> Option<impl Iterator<Item = &[u8]>> {
    let pushes = walk_multisig(script, |_| {})?;
    Some(
        script
            .instructions()
            .skip(1)
            .take(pushes)
            .map(|instruction| match instruction {
                Ok(Instruction::PushBytes(data)) => data.as_bytes(),
                _ => unreachable!("the walk read each of these as a push"),
            }),
    )
}

/// Multisig as Core's `MatchMultisig` reads it, bare or in a revealed script: `m`, keys, `n`
/// counting them and `OP_CHECKMULTISIG`, every key of a size its first byte says. rust-bitcoin's
/// `Script::is_multisig` checks no key and takes no `m` or `n` over 16.
pub fn is_multisig(script: &Script) -> bool {
    let mut keys = true;
    walk_multisig(script, |push| keys &= is_valid_pubkey_size(push)).is_some() && keys
}

impl From<AddressType> for OutputType {
    #[inline]
    fn from(value: AddressType) -> Self {
        match value {
            AddressType::P2a => Self::P2A,
            AddressType::P2pkh => Self::P2PKH,
            AddressType::P2sh => Self::P2SH,
            AddressType::P2tr => Self::P2TR,
            AddressType::P2wpkh => Self::P2WPKH,
            AddressType::P2wsh => Self::P2WSH,
            _ => unreachable!(),
        }
    }
}

impl From<&AddressBytes> for OutputType {
    #[inline]
    fn from(bytes: &AddressBytes) -> Self {
        match bytes {
            AddressBytes::P2PK65(_) => Self::P2PK65,
            AddressBytes::P2PK33(_) => Self::P2PK33,
            AddressBytes::P2PKH(_) => Self::P2PKH,
            AddressBytes::P2SH(_) => Self::P2SH,
            AddressBytes::P2WPKH(_) => Self::P2WPKH,
            AddressBytes::P2WSH(_) => Self::P2WSH,
            AddressBytes::P2TR(_) => Self::P2TR,
            AddressBytes::P2A(_) => Self::P2A,
        }
    }
}

impl TryFrom<OutputType> for AddressType {
    type Error = Error;
    fn try_from(value: OutputType) -> Result<Self, Self::Error> {
        Ok(match value {
            OutputType::P2A => Self::P2a,
            OutputType::P2PKH => Self::P2pkh,
            OutputType::P2SH => Self::P2sh,
            OutputType::P2TR => Self::P2tr,
            OutputType::P2WPKH => Self::P2wpkh,
            OutputType::P2WSH => Self::P2wsh,
            _ => return Err(Error::UnsupportedType(format!("{:?}", value))),
        })
    }
}

#[cfg(feature = "storage")]
impl Formattable for OutputType {
    fn write_to(&self, buf: &mut Vec<u8>) {
        use std::io::Write;
        write!(buf, "{self}").unwrap();
    }

    fn fmt_json(&self, buf: &mut Vec<u8>) {
        buf.push(b'"');
        self.write_to(buf);
        buf.push(b'"');
    }
}

#[cfg(feature = "storage")]
// SAFETY: `Array` is `[u8; size_of::<Self>()]`, so `to_bytes` returns exactly the bytes per
// value the contract requires; the values are encoded, not in native layout.
unsafe impl Bytes for OutputType {
    type Array = [u8; size_of::<Self>()];

    #[inline]
    fn to_bytes(&self) -> Self::Array {
        [*self as u8]
    }

    #[inline]
    fn from_bytes(bytes: &[u8]) -> VecdbResult<Self> {
        if bytes.len() != size_of::<Self>() {
            return Err(VecdbError::WrongLength {
                expected: size_of::<Self>(),
                received: bytes.len(),
            });
        };
        let value = bytes[0];
        if !Self::is_valid(value) {
            return Err(VecdbError::InvalidArgument("invalid OutputType"));
        }
        // SAFETY: We validated that value is a valid variant
        Ok(unsafe { mem::transmute::<u8, Self>(value) })
    }
}

// SAFETY: The non-transparent conversion validates every decoded discriminant.
#[cfg(feature = "storage")]
unsafe impl Pco for OutputType {
    type NumberType = u8;

    #[inline(always)]
    fn to_number(self) -> Self::NumberType {
        self as u8
    }

    #[inline(always)]
    fn from_number(value: Self::NumberType) -> VecdbResult<Self> {
        Self::from_bytes(&[value])
    }
}
