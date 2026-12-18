pub use decoding::{Decoder, Node};
pub use encoding::{quantize_weights, Encoder};

mod decoding;
mod encoding;

// must be u16 or larger
// should not be exposed in public API
pub(crate) type AnsState = u32;
// must be u16 or larger
// should not be exposed in public API
pub(crate) type Symbol = u32;

// Relatively prime (odd) stride near 3/5 of `table_size`, shared between
// encoder and decoder so both spread symbols identically.
pub(crate) fn choose_stride(table_size: usize) -> usize {
  let mut res = (3 * table_size) / 5;
  if res.is_multiple_of(2) {
    res += 1;
  }
  res
}
