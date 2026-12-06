//! Post-quantum scripts: scripts built to a hash-based scheme (the Binohash family: QSB, PQB, the
//! Binohash proof of concept; and PQSB), recognized by structure with mempool.space's rule
//! (mempool/mempool#7035, `isPostQuantumScript`), so both mark the same scripts: a bare output's,
//! and the witness, redeem or tapleaf script a spend of a wrapped one reveals. A match means built
//! to the scheme, not that the coins are safe.

use std::sync::LazyLock;

use bitcoin::{
    Opcode, Script,
    opcodes::all::{
        OP_CHECKMULTISIG, OP_CHECKMULTISIGVERIFY, OP_CHECKSIG, OP_CHECKSIGVERIFY, OP_CODESEPARATOR,
        OP_EQUALVERIFY, OP_HASH160, OP_HASH256, OP_OVER, OP_PICK, OP_PUSHNUM_1, OP_PUSHNUM_16,
        OP_RETURN, OP_RIPEMD160, OP_SHA1, OP_SHA256, OP_SIZE,
    },
    script::Instruction,
};
use memchr::memmem::Finder;

const MIN_POOL: usize = 50;
const MIN_COMMITMENTS: usize = 8;
const DUMMY_BYTES: std::ops::RangeInclusive<usize> = 9..=12;
const BINOHASH_MIN_BYTES: usize = MIN_POOL * 9;
const PUZZLE_REACH: usize = 3;
const COMMITMENT_BYTES: usize = 20;
const HASH_OPS: [Opcode; 5] = [OP_RIPEMD160, OP_SHA1, OP_SHA256, OP_HASH160, OP_HASH256];
/// OVER CHECKSIGVERIFY CODESEPARATOR CHECKSIGVERIFY CHECKSIGVERIFY: the end of a PQSB round, a
/// byte pre-filter before parsing.
const PQSB_ROUND_TAIL: [u8; 5] = [0x78, 0xad, 0xab, 0xad, 0xad];
/// A SIMD search: measured faster than a plain byte scan over real blocks' revealed scripts.
static PQSB_ROUND_TAIL_FINDER: LazyLock<Finder<'static>> =
    LazyLock::new(|| Finder::new(&PQSB_ROUND_TAIL));
/// A PQSB round; `None` is a small number.
const PQSB_ROUND: [Option<Opcode>; 14] = [
    Some(OP_OVER),
    None,
    Some(OP_PICK),
    Some(OP_CHECKSIGVERIFY),
    None,
    Some(OP_PICK),
    Some(OP_SIZE),
    None,
    Some(OP_EQUALVERIFY),
    Some(OP_OVER),
    Some(OP_CHECKSIGVERIFY),
    Some(OP_CODESEPARATOR),
    Some(OP_CHECKSIGVERIFY),
    Some(OP_CHECKSIGVERIFY),
];
const PQSB_MIN_STRUCTURAL_BYTES: usize = 1000;
const PQSB_MIN_COMMITMENTS: usize = 20;

/// Whether a script is built to a post-quantum scheme.
pub fn is_post_quantum_script(script: &Script) -> bool {
    let bytes = script.as_bytes();
    if bytes.len() < PQSB_ROUND.len() || bytes[0] == OP_RETURN.to_u8() {
        return false;
    }
    // Most scripts a spend reveals are short, too short for the Binohash or the structural shape:
    // a round's tail, found without parsing, is then the only way in.
    if bytes.len() < BINOHASH_MIN_BYTES {
        return PQSB_ROUND_TAIL_FINDER.find(bytes).is_some()
            && has_pqsb_round(&instructions(script));
    }
    // A long script is parsed whatever its bytes: its round, if any, is found among the opcodes,
    // never by a byte scan of the large pushes an inscription carries.
    let ops = instructions(script);
    is_binohash(&ops)
        || has_pqsb_round(&ops)
        || (bytes.len() >= PQSB_MIN_STRUCTURAL_BYTES && is_pqsb_structural(&ops))
}

/// As mempool's parser, a truncated push ends the script.
fn instructions(script: &Script) -> Vec<Instruction<'_>> {
    script.instructions().map_while(Result::ok).collect()
}

/// A pool of dummy signatures, a CHECKMULTISIG digest round, hash commitments and a puzzle.
fn is_binohash(ops: &[Instruction]) -> bool {
    let (mut pool, mut run) = (0, 0);
    for op in ops {
        if data(op).is_some_and(is_dummy_signature) {
            run += 1;
        } else if !(is_commitment(op) || is(Some(op), OP_PUSHNUM_1)) {
            if run >= MIN_POOL / 2 {
                pool += run;
            }
            run = 0;
        }
    }
    if run >= MIN_POOL / 2 {
        pool += run;
    }
    if pool < MIN_POOL {
        return false;
    }
    let (mut digest_round, mut commitments, mut puzzle) = (false, 0, false);
    for (i, op) in ops.iter().enumerate() {
        let Instruction::Op(code) = *op else {
            continue;
        };
        if code == OP_CHECKMULTISIG || code == OP_CHECKMULTISIGVERIFY {
            let count = i.checked_sub(1).and_then(|previous| small_number(ops.get(previous), 1));
            digest_round |= count.is_some_and(|n| n >= 2);
        } else if HASH_OPS.contains(&code) {
            commitments += usize::from(is(ops.get(i + 1), OP_EQUALVERIFY));
            puzzle |= ops[i + 1..]
                .iter()
                .take(PUZZLE_REACH)
                .any(|t| is(Some(t), OP_CHECKSIG) || is(Some(t), OP_CHECKSIGVERIFY));
        } else if code == OP_SIZE {
            puzzle |= ops.get(i + 1).and_then(data).is_some() && is(ops.get(i + 2), OP_EQUALVERIFY);
        }
    }
    digest_round && commitments >= MIN_COMMITMENTS && puzzle
}

fn has_pqsb_round(ops: &[Instruction]) -> bool {
    ops.windows(PQSB_ROUND.len()).any(|window| {
        window.iter().zip(PQSB_ROUND).all(|(op, step)| match step {
            Some(code) => is(Some(op), code),
            None => small_number(Some(op), 2).is_some(),
        })
    })
}

/// Hash commitments, a code separator, a signature-size check and a signature check.
fn is_pqsb_structural(ops: &[Instruction]) -> bool {
    let mut commitments = 0;
    let (mut separator, mut size_check, mut sig_check) = (false, false, false);
    for (i, op) in ops.iter().enumerate() {
        match *op {
            Instruction::PushBytes(_) => commitments += usize::from(is_commitment(op)),
            Instruction::Op(OP_CODESEPARATOR) => separator = true,
            Instruction::Op(OP_CHECKSIGVERIFY | OP_CHECKMULTISIGVERIFY) => sig_check = true,
            Instruction::Op(OP_SIZE) => {
                size_check |= small_number(ops.get(i + 1), 2).is_some()
                    && is(ops.get(i + 2), OP_EQUALVERIFY);
            }
            Instruction::Op(_) => {}
        }
    }
    commitments >= PQSB_MIN_COMMITMENTS && separator && size_check && sig_check
}

/// A push's bytes; OP_0 counts as an opcode, as in mempool's parser.
fn data<'a>(op: &Instruction<'a>) -> Option<&'a [u8]> {
    match *op {
        Instruction::PushBytes(bytes) if !bytes.is_empty() => Some(bytes.as_bytes()),
        _ => None,
    }
}

fn is(op: Option<&Instruction>, code: Opcode) -> bool {
    matches!(op, Some(Instruction::Op(op)) if *op == code)
}

fn is_commitment(op: &Instruction) -> bool {
    data(op).is_some_and(|bytes| bytes.len() == COMMITMENT_BYTES)
}

/// A minimal DER-shaped dummy signature: SEQUENCE of the rest's length, then an INTEGER.
fn is_dummy_signature(bytes: &[u8]) -> bool {
    DUMMY_BYTES.contains(&bytes.len())
        && bytes[0] == 0x30
        && usize::from(bytes[1]) == bytes.len() - 3
        && bytes[2] == 0x02
}

/// OP_1..OP_16, or a push of 1 to `max_push` bytes read little-endian and unsigned (as mempool).
fn small_number(op: Option<&Instruction>, max_push: usize) -> Option<u32> {
    match *op? {
        Instruction::Op(code) => {
            let (code, first) = (code.to_u8(), OP_PUSHNUM_1.to_u8());
            (first..=OP_PUSHNUM_16.to_u8())
                .contains(&code)
                .then(|| u32::from(code - first + 1))
        }
        Instruction::PushBytes(bytes) => {
            let bytes = bytes.as_bytes();
            (1..=max_push)
                .contains(&bytes.len())
                .then(|| bytes.iter().rev().fold(0, |n, &b| n << 8 | u32::from(b)))
        }
    }
}
