use bitcoin::{CompactTarget, Target};
use bitview_primitives::{Count, Difficulty};
use brk_types::{CoinbaseTag, Height};

/// `coinbase_extra_nonce` (its rule: `Vecs::coinbase_extra_nonce`). The indexer keeps each block's
/// difficulty, not its `nBits`, so the first push is matched through the difficulty it encodes:
/// distinct canonical targets have distinct difficulties (a 24-bit mantissa fits an f64 exactly).
pub(crate) fn read(_: Height, tag: CoinbaseTag, difficulty: Difficulty) -> Option<Count> {
    let [4, b0, b1, b2, b3, len @ 1..=8, rest @ ..] = tag.as_bytes() else {
        return None;
    };
    let bits = CompactTarget::from_consensus(u32::from_le_bytes([*b0, *b1, *b2, *b3]));
    if Target::from_compact(bits).difficulty_float() != f64::from(difficulty) {
        return None;
    }
    let number = rest.get(..usize::from(*len))?;
    if number.last()? & 0x80 != 0 {
        return None;
    }
    let mut bytes = [0; 8];
    bytes[..number.len()].copy_from_slice(number);
    Some(Count::from(u64::from_le_bytes(bytes)))
}
