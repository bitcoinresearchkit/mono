use bitcoin::{Script, script::Instruction};
use brk_types::{SigOpCount, is_multisig};

use super::super::scan::TxScan;

/// A script a spend reveals, a redeem or a witness script, from its one walk.
#[derive(Clone, Copy)]
pub struct Revealed {
    /// Its signature operations, counted accurately.
    pub sigops: usize,
    /// Whether it is [a multisig as Core reads one](is_multisig).
    pub multisig: bool,
}

impl Revealed {
    pub const NONE: Self = Self {
        sigops: 0,
        multisig: false,
    };

    /// `script`'s sigops and whether it is a multisig. `scan` is handed the script, and its opcodes
    /// and keys up to the first instruction that doesn't parse.
    pub fn of(script: &Script, scan: &mut TxScan<'_>) -> Self {
        scan.post_quantum_script(script);
        let mut sigops = SigOpCount::default();
        for instruction in script.instructions().map_while(Result::ok) {
            sigops.step(instruction);
            match instruction {
                Instruction::Op(op) => scan.opcode(op),
                Instruction::PushBytes(bytes) => scan.input_pubkey(bytes.as_bytes()),
            }
        }
        Self {
            sigops: sigops.accurate,
            multisig: is_multisig(script),
        }
    }
}
