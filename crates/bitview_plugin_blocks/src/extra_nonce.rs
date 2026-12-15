use bitview_primitives::Count;

/// The extra nonce after the coinbase's 4-byte `nBits` push: one push of 1 to 8 bytes, read as a
/// little-endian script number, none when the top byte sets the sign bit.
pub(crate) fn read(script_sig: &[u8]) -> Option<Count> {
    let [4, _, _, _, _, len @ 1..=8, rest @ ..] = script_sig else {
        return None;
    };
    let number = rest.get(..usize::from(*len))?;
    (number.last()? & 0x80 == 0).then(|| {
        let mut bytes = [0; 8];
        bytes[..number.len()].copy_from_slice(number);
        Count::from(u64::from_le_bytes(bytes))
    })
}
