use std::str::FromStr;

use bitcoin::{
    Address, Network, ScriptBuf, address::AddressData, hashes::Hash as _, opcodes, script::Builder,
};
use brk_error::Error;
use derive_more::From;

use crate::{bytes::parse_hex, output_type::is_valid_pubkey_size};

use super::{
    OutputType, P2ABytes, P2PK33Bytes, P2PK65Bytes, P2PKHBytes, P2SHBytes, P2TRBytes, P2WPKHBytes,
    P2WSHBytes,
};

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, From)]
pub enum AddressBytes {
    P2PK65(P2PK65Bytes), // 65
    P2PK33(P2PK33Bytes), // 33
    P2PKH(P2PKHBytes),   // 20
    P2SH(P2SHBytes),     // 20
    P2WPKH(P2WPKHBytes), // 20
    P2WSH(P2WSHBytes),   // 32
    P2TR(P2TRBytes),     // 32
    P2A(P2ABytes),       // 2
}

impl AddressBytes {
    pub fn as_slice(&self) -> &[u8] {
        match self {
            AddressBytes::P2PK65(bytes) => &bytes[..],
            AddressBytes::P2PK33(bytes) => &bytes[..],
            AddressBytes::P2PKH(bytes) => &bytes[..],
            AddressBytes::P2SH(bytes) => &bytes[..],
            AddressBytes::P2WPKH(bytes) => &bytes[..],
            AddressBytes::P2WSH(bytes) => &bytes[..],
            AddressBytes::P2TR(bytes) => &bytes[..],
            AddressBytes::P2A(bytes) => &bytes[..],
        }
    }

    /// The address payload inside `script` (what `AddressBytes` and address hashes cover).
    pub fn script_payload(script: &ScriptBuf, output_type: OutputType) -> Result<&[u8], Error> {
        let bytes = script.as_bytes();
        match output_type {
            OutputType::P2PK65 => match bytes.len() {
                67 => Ok(&bytes[1..66]),
                received => Err(Error::WrongLength {
                    expected: 67,
                    received,
                }),
            },
            OutputType::P2PK33 => match bytes.len() {
                35 => Ok(&bytes[1..34]),
                received => Err(Error::WrongLength {
                    expected: 35,
                    received,
                }),
            },
            OutputType::P2PKH => Ok(&bytes[3..23]),
            OutputType::P2SH => Ok(&bytes[2..22]),
            OutputType::P2WPKH | OutputType::P2WSH | OutputType::P2TR | OutputType::P2A => {
                Ok(&bytes[2..])
            }
            OutputType::P2MS
            | OutputType::UnknownScript
            | OutputType::EmptyScript
            | OutputType::OpReturn => Err(Error::WrongAddrType),
        }
    }

    pub fn to_script_pubkey(&self) -> ScriptBuf {
        match self {
            AddressBytes::P2PK65(b) => Builder::new()
                .push_slice(**b)
                .push_opcode(opcodes::all::OP_CHECKSIG)
                .into_script(),
            AddressBytes::P2PK33(b) => Builder::new()
                .push_slice(**b)
                .push_opcode(opcodes::all::OP_CHECKSIG)
                .into_script(),
            AddressBytes::P2PKH(b) => Builder::new()
                .push_opcode(opcodes::all::OP_DUP)
                .push_opcode(opcodes::all::OP_HASH160)
                .push_slice(**b)
                .push_opcode(opcodes::all::OP_EQUALVERIFY)
                .push_opcode(opcodes::all::OP_CHECKSIG)
                .into_script(),
            AddressBytes::P2SH(b) => Builder::new()
                .push_opcode(opcodes::all::OP_HASH160)
                .push_slice(**b)
                .push_opcode(opcodes::all::OP_EQUAL)
                .into_script(),
            AddressBytes::P2WPKH(b) => Builder::new().push_int(0).push_slice(**b).into_script(),
            AddressBytes::P2WSH(b) => Builder::new().push_int(0).push_slice(**b).into_script(),
            AddressBytes::P2TR(b) => Builder::new().push_int(1).push_slice(**b).into_script(),
            AddressBytes::P2A(b) => Builder::new().push_int(1).push_slice(**b).into_script(),
        }
    }

    /// Parse an address string for `network`. A P2PK "address" is its 33- or 65-byte key in hex,
    /// as the index keeps it: of the size its first byte says, not necessarily a point on the curve.
    pub fn parse_for_network(addr: &str, network: Network) -> Result<Self, Error> {
        Self::parse(addr, Some(network))
    }

    pub(crate) fn parse(addr: &str, network: Option<Network>) -> Result<Self, Error> {
        if let Ok(addr) = Address::from_str(addr) {
            if network.is_some_and(|network| !addr.is_valid_for_network(network)) {
                return Err(Error::InvalidNetwork);
            }
            return match addr.assume_checked().to_address_data() {
                AddressData::P2pkh { pubkey_hash } => {
                    Ok(Self::P2PKH(P2PKHBytes::from(pubkey_hash.to_byte_array())))
                }
                AddressData::P2sh { script_hash } => {
                    Ok(Self::P2SH(P2SHBytes::from(script_hash.to_byte_array())))
                }
                AddressData::Segwit { witness_program } => {
                    let bytes = witness_program.program().as_bytes();
                    if witness_program.is_p2wpkh() {
                        Ok(Self::P2WPKH(P2WPKHBytes::from(bytes)))
                    } else if witness_program.is_p2wsh() {
                        Ok(Self::P2WSH(P2WSHBytes::from(bytes)))
                    } else if witness_program.is_p2tr() {
                        Ok(Self::P2TR(P2TRBytes::from(bytes)))
                    } else if witness_program.is_p2a() {
                        Ok(Self::P2A(P2ABytes::from(bytes)))
                    } else {
                        Err(Error::WrongAddrType)
                    }
                }
                _ => Err(Error::WrongAddrType),
            };
        }
        parse_p2pk(addr).ok_or(Error::InvalidAddress)
    }
}

impl TryFrom<&ScriptBuf> for AddressBytes {
    type Error = Error;
    fn try_from(script: &ScriptBuf) -> Result<Self, Self::Error> {
        Self::try_from((script, OutputType::from(script)))
    }
}

impl TryFrom<(&ScriptBuf, OutputType)> for AddressBytes {
    type Error = Error;
    fn try_from(tuple: (&ScriptBuf, OutputType)) -> Result<Self, Self::Error> {
        let (script, output_type) = tuple;
        let bytes = Self::script_payload(script, output_type)?;

        Ok(match output_type {
            OutputType::P2PK65 => Self::P2PK65(P2PK65Bytes::from(bytes)),
            OutputType::P2PK33 => Self::P2PK33(P2PK33Bytes::from(bytes)),
            OutputType::P2PKH => Self::P2PKH(P2PKHBytes::from(bytes)),
            OutputType::P2SH => Self::P2SH(P2SHBytes::from(bytes)),
            OutputType::P2WPKH => Self::P2WPKH(P2WPKHBytes::from(bytes)),
            OutputType::P2WSH => Self::P2WSH(P2WSHBytes::from(bytes)),
            OutputType::P2TR => Self::P2TR(P2TRBytes::from(bytes)),
            OutputType::P2A => Self::P2A(P2ABytes::from(bytes)),
            OutputType::P2MS
            | OutputType::UnknownScript
            | OutputType::EmptyScript
            | OutputType::OpReturn => {
                unreachable!()
            }
        })
    }
}

impl FromStr for AddressBytes {
    type Err = Error;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        Self::parse(s, None)
    }
}

/// A P2PK key in hex, `None` unless it is 33 or 65 bytes as its first byte says.
fn parse_p2pk(hex: &str) -> Option<AddressBytes> {
    match hex.len() {
        66 => parse_hex::<33>(hex)
            .filter(|key| is_valid_pubkey_size(key))
            .map(|key| AddressBytes::P2PK33(P2PK33Bytes::from(key))),
        130 => parse_hex::<65>(hex)
            .filter(|key| is_valid_pubkey_size(key))
            .map(|key| AddressBytes::P2PK65(P2PK65Bytes::from(key))),
        _ => None,
    }
}
