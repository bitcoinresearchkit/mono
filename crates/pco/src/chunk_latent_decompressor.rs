use std::mem::MaybeUninit;

use crate::ans::{self, AnsState, Symbol};
use crate::constants::{Bitlen, Weight};
use crate::data_types::Latent;
use crate::dyn_slices::DynLatentSlice;
use crate::macros::{define_latent_enum, match_latent_enum};
use crate::metadata::delta_encoding::LatentVarDeltaEncoding;
use crate::metadata::{bins, Bin, ChunkLatentVarMeta, DynBins};
use crate::scratch_array::ScratchArray;
use crate::{read_write_uint, FULL_BATCH_N};

#[derive(Clone, Debug)]
pub struct ChunkLatentDecompressorScratch<L: Latent> {
  pub offset_bits_csum: ScratchArray<Bitlen>,
  pub offset_bits: ScratchArray<Bitlen>,
  pub latents: ScratchArray<L>,
}

#[derive(Clone, Debug)]
pub struct ChunkLatentDecompressor<L: Latent> {
  pub delta_encoding: LatentVarDeltaEncoding,
  pub bytes_per_offset: usize,
  pub max_bits_per_latent: usize,
  pub state_lowers: Vec<L>,
  pub n_bins: usize,
  pub decoder: ans::Decoder,
  pub scratch: ChunkLatentDecompressorScratch<L>,
}

fn populate_tables<L: Latent>(
  ans_size_log: Bitlen,
  bins: &[Bin<L>],
  state_lowers: &mut Vec<L>,
  nodes: &mut Vec<ans::Node>,
) {
  let table_size = 1usize << ans_size_log;

  if bins.is_empty() {
    debug_assert_eq!(table_size, 1);
    state_lowers.clear();
    state_lowers.push(L::ZERO);
    nodes.clear();
    nodes.push(ans::Node {
      next_state_idx_base: 0,
      offset_bits: 0,
      bits_to_read: 0,
    });
    return;
  }

  debug_assert_eq!(
    bins.iter().map(|b| b.weight).sum::<Weight>() as usize,
    table_size
  );

  let mut stride = (3 * table_size) / 5;
  if stride.is_multiple_of(2) {
    stride += 1;
  }
  let mask = table_size - 1;

  const STACK_STATES: usize = 2048;
  let mut stack_syms = [MaybeUninit::<Symbol>::uninit(); STACK_STATES];
  let mut heap_syms = Vec::new();
  let state_symbols: &mut [Symbol] = if table_size <= STACK_STATES {
    let mut step = 0usize;
    for (symbol, bin) in bins.iter().enumerate() {
      for _ in 0..bin.weight {
        stack_syms[(stride * step) & mask].write(symbol as Symbol);
        step += 1;
      }
    }
    // SAFETY: `stride` is odd so `(stride * step) & mask` is a bijection on `0..table_size`,
    // and `ChunkMeta::new` verified `total_weight == table_size`, so every element in
    // `0..table_size` was written.
    unsafe {
      std::slice::from_raw_parts_mut(stack_syms.as_mut_ptr().cast::<Symbol>(), table_size)
    }
  } else {
    heap_syms.resize(table_size, 0);
    let mut step = 0usize;
    for (symbol, bin) in bins.iter().enumerate() {
      for _ in 0..bin.weight {
        heap_syms[(stride * step) & mask] = symbol as Symbol;
        step += 1;
      }
    }
    &mut heap_syms
  };

  const STACK_BINS: usize = 256;
  let mut stack_xs = [MaybeUninit::<Weight>::uninit(); STACK_BINS];
  let mut heap_xs = Vec::new();
  let symbol_x_s: &mut [Weight] = if bins.len() <= STACK_BINS {
    for (i, bin) in bins.iter().enumerate() {
      stack_xs[i].write(bin.weight);
    }
    // SAFETY: initialized `0..bins.len()` immediately above.
    unsafe {
      std::slice::from_raw_parts_mut(stack_xs.as_mut_ptr().cast::<Weight>(), bins.len())
    }
  } else {
    heap_xs.extend(bins.iter().map(|b| b.weight));
    &mut heap_xs
  };

  state_lowers.clear();
  state_lowers.reserve(table_size);
  nodes.clear();
  nodes.reserve(table_size);
  let table_lz = (table_size as AnsState).leading_zeros();
  for &symbol in state_symbols.iter() {
    let sym = symbol as usize;
    let bin = &bins[sym];
    state_lowers.push(bin.lower);
    let next_state_base = symbol_x_s[sym] as AnsState;
    let bits_to_read = next_state_base.leading_zeros() - table_lz;
    let next_state_base = next_state_base << bits_to_read;
    nodes.push(ans::Node {
      next_state_idx_base: (next_state_base - table_size as AnsState) as u16,
      offset_bits: bin.offset_bits as u8,
      bits_to_read: bits_to_read as u8,
    });
    symbol_x_s[sym] += 1;
  }
}

fn max_bits_per_latent<L: Latent>(ans_size_log: Bitlen, bins: &[Bin<L>]) -> usize {
  bins
    .iter()
    .map(|bin| bin.worst_case_bits_per_latent(ans_size_log))
    .max()
    .unwrap_or(0) as usize
}

impl<L: Latent> ChunkLatentDecompressor<L> {
  fn init_single_bin_scratch(&mut self, bin: Bin<L>) {
    // we optimize performance by setting state once and never again
    let mut csum = 0;
    for i in 0..FULL_BATCH_N {
      self.scratch.offset_bits[i] = bin.offset_bits;
      self.scratch.offset_bits_csum[i] = csum;
      self.scratch.latents[i] = bin.lower;
      csum += bin.offset_bits;
    }
  }

  pub fn new(
    ans_size_log: Bitlen,
    bins: &[Bin<L>],
    delta_encoding: LatentVarDeltaEncoding,
  ) -> Box<Self> {
    let mut state_lowers = Vec::new();
    let mut nodes = Vec::new();
    populate_tables(ans_size_log, bins, &mut state_lowers, &mut nodes);

    let bytes_per_offset = read_write_uint::calc_max_bytes(bins::max_offset_bits(bins));
    let max_bits_per_latent = max_bits_per_latent(ans_size_log, bins);

    let mut cld = Box::new(Self {
      bytes_per_offset,
      max_bits_per_latent,
      state_lowers,
      n_bins: bins.len(),
      decoder: ans::Decoder { nodes },
      delta_encoding,
      scratch: ChunkLatentDecompressorScratch {
        offset_bits_csum: ScratchArray([0; FULL_BATCH_N]),
        offset_bits: ScratchArray([0; FULL_BATCH_N]),
        latents: ScratchArray([L::ZERO; FULL_BATCH_N]),
      },
    });
    if bins.len() == 1 {
      cld.init_single_bin_scratch(bins[0]);
    }
    cld
  }

  pub fn reset(
    &mut self,
    ans_size_log: Bitlen,
    bins: &[Bin<L>],
    delta_encoding: LatentVarDeltaEncoding,
  ) {
    populate_tables(
      ans_size_log,
      bins,
      &mut self.state_lowers,
      &mut self.decoder.nodes,
    );
    self.bytes_per_offset = read_write_uint::calc_max_bytes(bins::max_offset_bits(bins));
    self.max_bits_per_latent = max_bits_per_latent(ans_size_log, bins);
    self.n_bins = bins.len();
    self.delta_encoding = delta_encoding;
    if bins.len() == 1 {
      self.init_single_bin_scratch(bins[0]);
    }
  }
}

// we allocate these on the heap because they're enormous
type Boxed<L> = Box<ChunkLatentDecompressor<L>>;

define_latent_enum!(
  #[derive(Clone, Debug)]
  pub DynChunkLatentDecompressor(Boxed)
);

impl DynChunkLatentDecompressor {
  pub fn create(
    latent_var: &ChunkLatentVarMeta,
    delta_encoding: LatentVarDeltaEncoding,
  ) -> DynChunkLatentDecompressor {
    match_latent_enum!(
      &latent_var.bins,
      DynBins<L>(bins) => {
        let inner = ChunkLatentDecompressor::new(
          latent_var.ans_size_log,
          bins,
          delta_encoding,
        );
        DynChunkLatentDecompressor::new(inner)
      }
    )
  }

  pub fn reset_or_create(
    slot: &mut Self,
    latent_var: &ChunkLatentVarMeta,
    delta_encoding: LatentVarDeltaEncoding,
  ) {
    match (slot, &latent_var.bins) {
      (Self::U8(cld), DynBins::U8(bins)) => {
        cld.reset(latent_var.ans_size_log, bins, delta_encoding);
      }
      (Self::U16(cld), DynBins::U16(bins)) => {
        cld.reset(latent_var.ans_size_log, bins, delta_encoding);
      }
      (Self::U32(cld), DynBins::U32(bins)) => {
        cld.reset(latent_var.ans_size_log, bins, delta_encoding);
      }
      (Self::U64(cld), DynBins::U64(bins)) => {
        cld.reset(latent_var.ans_size_log, bins, delta_encoding);
      }
      (slot, _) => {
        *slot = Self::create(latent_var, delta_encoding);
      }
    }
  }

  pub fn n_latents_per_delta_state(&self) -> usize {
    match_latent_enum!(
      self,
      DynChunkLatentDecompressor<L>(inner) => {
        inner.delta_encoding.n_latents_per_state()
      }
    )
  }

  /// Body bytes a batch read of `n_pre_delta` latents may touch. A single bin
  /// without offset bits (e.g. a constant page) or an empty batch reads nothing,
  /// so it needs no padded reader.
  pub fn batch_read_size(&self, n_pre_delta: usize) -> usize {
    match_latent_enum!(
      self,
      DynChunkLatentDecompressor<L>(inner) => {
        if n_pre_delta == 0 || inner.max_bits_per_latent == 0 {
          0
        } else {
          let read_overshoot = if inner.bytes_per_offset > 8 { 15 } else { 8 };
          (n_pre_delta * inner.max_bits_per_latent).div_ceil(8) + 1 + read_overshoot
        }
      }
    )
  }

  pub fn latents(&self, len: usize) -> DynLatentSlice<'_> {
    match_latent_enum!(
      self,
      DynChunkLatentDecompressor<L>(inner) => {
        DynLatentSlice::new(&inner.scratch.latents[..len])
      }
    )
  }
}
