use bitcoin::{TxOut, secp256k1::PublicKey};
use brk_types::{OutputType, multisig_pushes, p2pk_push};

use crate::{TxFeatureFlags, processor::txout::ProcessedOutput};

/// The most the last output of a payload filling its outputs exactly may hold. Embeds burn their
/// sats, so keep them near dust: through block 978,022 none such holds over 1,000 an output,
/// while 90 of the 100 other matches of two outputs or more end above this.
const MAX_UNPADDED_EMBED_SATS: u64 = 10_000;

#[derive(Default)]
pub struct Scanner {
    p2wsh_count: usize,
    payload_size: usize,
}

/// The curve points written in a P2PK output or one shaped as a bare multisig, by encoding: each
/// parsed once, for its count and for the fake-key flag. A key is what consensus parses as one:
/// compressed, uncompressed or hybrid (65 bytes opening 0x06 or 0x07).
#[derive(Clone, Copy, Default)]
pub struct Keys {
    pub compressed: u32,
    pub uncompressed: u32,
}

impl Keys {
    /// Counts `bytes` if they are a key, and says whether they are.
    fn add(&mut self, bytes: &[u8]) -> bool {
        if PublicKey::from_slice(bytes).is_err() {
            return false;
        }
        *if bytes.len() == 33 {
            &mut self.compressed
        } else {
            &mut self.uncompressed
        } += 1;
        true
    }
}

impl Scanner {
    /// Flags `txout`'s features, and returns its keys.
    pub fn scan(
        &mut self,
        txout: &TxOut,
        output: &ProcessedOutput,
        flags: &mut TxFeatureFlags,
    ) -> Keys {
        flags.insert_type(output.output_type);
        let mut keys = Keys::default();

        match output.output_type {
            // Keys written in a script shaped as a P2PK or a multisig count whether or not Core
            // reads it as one.
            OutputType::P2PK33
            | OutputType::P2PK65
            | OutputType::P2MS
            | OutputType::UnknownScript => {
                let script = &txout.script_pubkey;
                if let Some(key) = p2pk_push(script) {
                    if !keys.add(key) {
                        flags.insert(TxFeatureFlags::FAKE_PUBKEY);
                    }
                } else {
                    for key in multisig_pushes(script).into_iter().flatten() {
                        if !keys.add(key) || is_burn_key(key) {
                            flags.insert(TxFeatureFlags::FAKE_PUBKEY);
                        }
                    }
                }
                self.p2wsh_count = 0;
            }
            OutputType::P2WSH => {
                let program = &txout.script_pubkey.as_bytes()[2..];
                if self.p2wsh_count == 0 {
                    self.payload_size = u16::from_be_bytes([program[0], program[1]]) as usize;
                }
                self.p2wsh_count += 1;

                let output_count = (self.payload_size + 33) / 32;
                if self.p2wsh_count == output_count {
                    let padding = output_count * 32 - self.payload_size - 2;
                    // Zero padding confirms the length prefix. With none, any hash opening
                    // with a fitting length would match, so the payload must take two outputs
                    // or more, the last holding little.
                    let embeds = match padding {
                        0 => output_count > 1 && txout.value.to_sat() <= MAX_UNPADDED_EMBED_SATS,
                        _ => program[32 - padding..].iter().all(|byte| *byte == 0),
                    };
                    if embeds {
                        flags.insert(TxFeatureFlags::FAKE_SCRIPTHASH);
                    }
                }
            }
            _ => self.p2wsh_count = 0,
        }
        keys
    }
}

fn is_burn_key(bytes: &[u8]) -> bool {
    bytes.len() == 33
        && matches!(
            bytes,
            [0x02, rest @ ..]
                if rest.iter().all(|byte| *byte == 0x02)
                    || rest.iter().all(|byte| *byte == 0x22)
        )
        || bytes.len() == 33
            && matches!(
                bytes,
                [0x03, rest @ ..]
                    if rest.iter().all(|byte| *byte == 0x03)
                        || rest.iter().all(|byte| *byte == 0x33)
            )
}
