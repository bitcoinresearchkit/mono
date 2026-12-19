use std::{fmt, str::FromStr};

use bitcoin::{Script, ScriptBuf, bech32};
use brk_error::Error;
use derive_more::{Deref, From};
#[cfg(feature = "schemars")]
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::OutputType;
use crate::{AddressBytes, sha256d};

#[cfg(feature = "storage")]
use vecdb::Formattable;

/// Bitcoin address, or the hex public key of a P2PK output.
#[derive(Debug, Clone, PartialEq, Eq, Deref, Serialize, Deserialize, From)]
#[cfg_attr(feature = "schemars", derive(JsonSchema))]
#[serde(transparent)]
#[cfg_attr(feature = "schemars", schemars(
    example = &"04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f",
    example = &"1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    example = &"bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"
))]
pub struct Address(String);

impl TryFrom<&ScriptBuf> for Address {
    type Error = Error;
    fn try_from(script: &ScriptBuf) -> Result<Self, Self::Error> {
        Self::try_from((script, OutputType::from(script)))
    }
}

impl TryFrom<(&ScriptBuf, OutputType)> for Address {
    type Error = Error;
    fn try_from((script, output_type): (&ScriptBuf, OutputType)) -> Result<Self, Self::Error> {
        if matches!(output_type, OutputType::P2PK65 | OutputType::P2PK33) {
            // P2PK has no standard address encoding, use raw pubkey hex
            let bytes = AddressBytes::try_from((script, output_type))?;
            return Ok(Self(bytes_to_hex(bytes.as_slice())));
        }
        let mut buf = Vec::with_capacity(64);
        if write_address(script, output_type, &mut buf) {
            Ok(Self(String::from_utf8(buf).expect("address is ASCII")))
        } else {
            Err(Error::InvalidAddress)
        }
    }
}

impl TryFrom<&AddressBytes> for Address {
    type Error = Error;
    fn try_from(bytes: &AddressBytes) -> Result<Self, Self::Error> {
        Self::try_from(&bytes.to_script_pubkey())
    }
}

const BASE58: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/// 58^5, the largest power of 58 below 2^32: one division by it yields five digits.
const BASE58_POW5: u64 = 58 * 58 * 58 * 58 * 58;

/// Base58Check of a version byte and a 20-byte hash, written directly into `out` through stack
/// buffers (zero heap allocation). Divides 32-bit limbs by 58^5 and hashes with the CPU's SHA
/// instructions ([`sha256d`]).
fn write_base58check(version: u8, hash: &[u8], out: &mut Vec<u8>) {
    let mut bytes = [0; 25];
    bytes[0] = version;
    bytes[1..21].copy_from_slice(hash);
    let checksum = sha256d(&bytes[..21]);
    bytes[21..].copy_from_slice(&checksum[..4]);
    // The 25 bytes as seven big-endian 32-bit limbs, the first holding the version byte only.
    let mut limbs = [0u32; 7];
    limbs[0] = u32::from(version);
    for (limb, chunk) in limbs[1..].iter_mut().zip(bytes[1..].as_chunks::<4>().0) {
        *limb = u32::from_be_bytes(*chunk);
    }
    // 2^200 < 58^35: seven divisions give every digit, least significant first.
    let mut digits = [0u8; 35];
    for five in digits.as_chunks_mut::<5>().0 {
        let mut rem = 0;
        for limb in &mut limbs {
            let acc = (rem << 32) | u64::from(*limb);
            *limb = (acc / BASE58_POW5) as u32;
            rem = acc % BASE58_POW5;
        }
        for digit in five {
            *digit = (rem % 58) as u8;
            rem /= 58;
        }
    }
    let zeros = bytes.iter().take_while(|&&byte| byte == 0).count();
    let len = digits
        .iter()
        .rposition(|&digit| digit != 0)
        .map_or(0, |i| i + 1);
    let mut encoded = [0u8; 35];
    encoded[..zeros].fill(b'1');
    for (slot, &digit) in encoded[zeros..zeros + len]
        .iter_mut()
        .zip(digits[..len].iter().rev())
    {
        *slot = BASE58[usize::from(digit)];
    }
    out.extend_from_slice(&encoded[..zeros + len]);
}

/// Appends the standard address string (P2PKH, P2SH, P2WPKH, P2WSH, P2TR, P2A) into `out` via
/// stack buffers and returns `true`, or leaves `out` untouched and returns `false` for P2PK and
/// non-address scripts.
fn write_address(script: &Script, output_type: OutputType, out: &mut Vec<u8>) -> bool {
    let bytes = script.as_bytes();
    let chain = crate::chain();
    match (output_type, bytes.len()) {
        (OutputType::P2PKH, 25) => {
            write_base58check(chain.base58.0, &bytes[3..23], out);
            true
        }
        (OutputType::P2SH, 23) => {
            write_base58check(chain.base58.1, &bytes[2..22], out);
            true
        }
        (OutputType::P2WPKH, 22)
        | (OutputType::P2WSH, 34)
        | (OutputType::P2TR, 34)
        | (OutputType::P2A, 4) => {
            let version = if matches!(output_type, OutputType::P2WPKH | OutputType::P2WSH) {
                bech32::segwit::VERSION_0
            } else {
                bech32::segwit::VERSION_1
            };
            bech32::segwit::encode_lower_to_writer_unchecked(out, chain.hrp, version, &bytes[2..])
                .expect("writing to a Vec cannot fail");
            true
        }
        _ => false,
    }
}

/// Appends `,"scriptpubkey_address":"<addr>"` directly into `out` for standard address scripts
/// (excluding P2PK, which Esplora omits here).
pub(crate) fn write_script_address_field(
    script: &Script,
    output_type: OutputType,
    out: &mut Vec<u8>,
) {
    let start = out.len();
    out.extend_from_slice(b",\"scriptpubkey_address\":\"");
    if write_address(script, output_type, out) {
        out.push(b'"');
    } else {
        out.truncate(start);
    }
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    let mut hex = Vec::new();
    crate::bytes::push_hex(bytes, &mut hex);
    String::from_utf8(hex).expect("hex is ASCII")
}

impl FromStr for Address {
    type Err = Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match AddressBytes::parse(s, None) {
            Ok(_) | Err(Error::WrongAddrType) => Ok(Self(s.to_string())),
            Err(error) => Err(error),
        }
    }
}

#[cfg(feature = "storage")]
impl Formattable for Address {
    fn write_to(&self, buf: &mut Vec<u8>) {
        buf.extend_from_slice(self.0.as_bytes());
    }

    fn fmt_json(&self, buf: &mut Vec<u8>) {
        buf.push(b'"');
        self.write_to(buf);
        buf.push(b'"');
    }
}

impl fmt::Display for Address {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
