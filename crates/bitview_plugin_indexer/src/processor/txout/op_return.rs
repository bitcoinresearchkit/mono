use bitcoin::{Script, opcodes::all::OP_PUSHNUM_13, script::Instruction};
use bitview_primitives::{Bytes32, OpReturnKind};
use brk_types::Height;

#[derive(Debug, Clone, Copy)]
pub struct Facts {
    pub kind: OpReturnKind,
    pub post_op_return_bytes: Bytes32,
}

/// The Runes protocol's activation (ord's `first_rune_height` on mainnet, the fourth halving): an
/// earlier `OP_RETURN OP_13` output is no Runestone.
const FIRST_RUNE_HEIGHT: Height = Height::new(840_000);

pub fn analyze(script: &Script, height: Height) -> Facts {
    let data = &script.as_bytes()[1..];
    let kind = if height >= FIRST_RUNE_HEIGHT
        && data.first().copied() == Some(OP_PUSHNUM_13.to_u8())
    {
        OpReturnKind::Runes
    } else {
        classify(data, first_push(script))
    };
    Facts {
        kind,
        post_op_return_bytes: Bytes32::from(data.len()),
    }
}

/// BIP141: a 36-byte push of `aa21a9ed` and the 32-byte commitment, right after `OP_RETURN`.
const WITNESS_COMMITMENT_HEADER: [u8; 5] = [0x24, 0xaa, 0x21, 0xa9, 0xed];

fn classify(data: &[u8], prefix: Option<&[u8]>) -> OpReturnKind {
    if data.len() >= 37 && data.starts_with(&WITNESS_COMMITMENT_HEADER) {
        return OpReturnKind::WitnessCommitment;
    }
    let Some(prefix) = prefix else {
        return OpReturnKind::Empty;
    };

    if prefix.starts_with(b"omni") {
        OpReturnKind::Omni
    } else if prefix.starts_with(b"X2") || prefix.starts_with(b"X1") {
        OpReturnKind::Stacks
    } else if prefix.starts_with(b"id") {
        OpReturnKind::Blockstack
    } else if prefix.starts_with(b"CC") {
        OpReturnKind::Colu
    } else if prefix.starts_with(b"OA\x01\x00") {
        OpReturnKind::OpenAssets
    } else if prefix.starts_with(b"SPK") {
        OpReturnKind::Coinspark
    } else if prefix.starts_with(b"POET") {
        OpReturnKind::Poet
    } else if prefix.starts_with(b"DOCPROOF") {
        OpReturnKind::Docproof
    } else if prefix.len() == 40 && prefix.starts_with(b"Fa") {
        OpReturnKind::Factom
    } else if prefix.starts_with(b"EW") {
        OpReturnKind::EternityWall
    } else if is_memo(prefix) {
        OpReturnKind::Memo
    } else if prefix.starts_with(b"BP") {
        OpReturnKind::Bitproof
    } else if prefix.starts_with(b"ASCRIBESPOOL") {
        OpReturnKind::Ascribe
    } else if is_stampery(prefix) {
        OpReturnKind::Stampery
    } else if is_bip47_payment_code(data) {
        OpReturnKind::Bip47
    } else if data.len() == 82 {
        OpReturnKind::Veriblock
    } else if (36..=38).contains(&data.len()) {
        OpReturnKind::Komodo
    } else if matches!(prefix.len(), 20 | 32) {
        OpReturnKind::BareHash
    } else if is_text(prefix) {
        OpReturnKind::Text
    } else {
        OpReturnKind::Unknown
    }
}

/// The first push after `OP_RETURN` that holds any bytes.
fn first_push(script: &Script) -> Option<&[u8]> {
    script.instructions().skip(1).find_map(|instruction| match instruction {
        Ok(Instruction::PushBytes(bytes)) if !bytes.is_empty() => Some(bytes.as_bytes()),
        _ => None,
    })
}

/// A Stampery anchor (its BTA whitepaper): `S`, a version digit, an optional 2-byte server
/// identifier, and a 32- or 64-byte hash.
fn is_stampery(prefix: &[u8]) -> bool {
    matches!(prefix, [b'S', b'1'..=b'9', ..]) && matches!(prefix.len(), 34 | 36 | 66 | 68)
}

/// A BIP-47 notification: `OP_PUSHDATA1 80` and an 80-byte payment code, its reserved last 13
/// bytes zero.
fn is_bip47_payment_code(data: &[u8]) -> bool {
    let [0x4c, 80, payload @ ..] = data else {
        return false;
    };
    payload.len() == 80
        && matches!(payload[0], 1 | 2)
        && matches!(payload[2], 2 | 3)
        && payload[3..35].iter().any(|&byte| byte != 0)
        && payload[35..67].iter().any(|&byte| byte != 0)
        && payload[67..].iter().all(|&byte| byte == 0)
}

fn is_memo(prefix: &[u8]) -> bool {
    prefix.len() >= 2
        && prefix[0] == 0x6d
        && (matches!(prefix[1], 0x01..=0x07) || prefix[1] == 0x0c)
}

fn is_text(prefix: &[u8]) -> bool {
    prefix.len() >= 4
        && prefix
            .iter()
            .filter(|byte| byte.is_ascii_graphic() || **byte == b' ')
            .count()
            * 10
            >= prefix.len() * 9
}
