# BRK PCO fork

This crate is a Bitview-only fork of PCO `v1.0.3-1` at commit
`0491110a7356fa59e35e9f38e5bb631bf35fa05c`. Upstream API and wire-feature
compatibility outside what Bitview reads and writes is not preserved; upstream
fixes are ported selectively by hand.

BRK's decompression patch threads `MaybeUninit<T>` through decompression and
exposes `read_uninit`. This lets `vecdb` decode transparent values directly
into a destination `Vec`'s spare capacity without first initializing or copying
the output buffer. The existing initialized `read` API remains available and
uses the same decoder.

Encoder and wire-format changes for Bitview:

- **Sound & reusable page dissection (`chunk_latent_compressor.rs`):** the four
  per-page buffers (`ans_vals`, `ans_bits`, `offsets`, `offset_bits`) live in a
  reused `wrapped::EncodeScratch` (`PageDissectedVar`) and are filled through
  their spare capacity as `MaybeUninit` in `dissect_page_into`, calling
  `set_len` only once every element is written. The ANS buffers stay empty when
  the latent variable needs no ANS.
- **`EncodeScratch` and `*_with_scratch` API (`wrapped::EncodeScratch`):**
  exposes `FileCompressor::chunk_compressor_with_scratch`,
  `ChunkCompressor::{n_pages, size_hint, write_meta_with_scratch,
  write_page_with_scratch}` so `vecdb` reuses training, ANS, dissection, and
  zero-maintained `BitWriter` buffers across chunks and pages without per-chunk
  allocation churn.
- **Removed unused `Dict` mode and `Conv1` delta encoding:** deleted
  `mode/dict.rs`, `delta/conv1.rs`, and public items `ModeSpec::TryDict`,
  `DeltaSpec::TryConv1`, `DeltaConv1Config`, `Mode::Dict`, and
  `DeltaEncoding::Conv1`. Bitview never writes them; wire tags `4` (`Dict`) and
  `3` (`Conv1`) are now rejected as corruption, so upstream PCO files using
  those modes no longer decode.
- **Flat `ans::Encoder` (`ans/encoding.rs`):** replaced the per-symbol nested
  `Vec<Vec<...>>` table with one flat `next_states` table reusing the decoder's
  `choose_stride` helper. Output bytes are identical.
- **`read_usize`/`write_usize` via `u32` (`bit_reader.rs`, `bit_writer.rs`):**
  every wire field read or written as `usize` is at most 24 bits; delegating to
  `u32` (8-byte I/O instead of 15-byte read / multi-`u64` write) keeps header
  accesses within `OVERSHOOT_PADDING` now that removing `Conv1` tightened
  `DeltaEncoding::MAX_BIT_SIZE` from `1102` to `14` bits.
- **Direct sample cost bidding (`wrapped/chunk_compressor.rs`):**
  sample bidding estimates meta and page byte costs directly from trained bins
  instead of constructing a full `ChunkCompressor` per candidate.
- **`describers.rs` deleted** along with `Number::get_latent_describers`:
  nothing in Bitview describes chunks. `Number` is implemented for every
  `NumberPriv`.

Upstream fixes kept small and local:

- `macros.rs`: `define_number_enum!` is no longer exported: dtype_dispatch's
  reference-enum constructors do not tie the input lifetime to the enum's, so
  outside code could keep a reference past its storage. The match macros stay
  exported.
- `wrapped/page_decompressor.rs`: page setup sizes each latent stream's body
  by its own delta encoding (it used the primary's for all), so a secondary
  stream without delta and without bins is rejected as corrupt instead of
  decoding zeros.
- `standalone/decompressor.rs`: `FileDecompressor::simple_decompress` is public
  so `with_max_prealloc` reaches a public entry point.
- `chunk_latent_decompressor.rs`: a latent variable with one bin and no offset
  bits (a constant page) requests no padded body reader, so its batches skip
  the 9 KiB zeroed end-of-input buffer (constant pages decode about 30%
  faster).
