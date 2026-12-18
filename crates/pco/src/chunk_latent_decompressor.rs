use crate::ans::{self, AnsState, Symbol};
use crate::constants::{Bitlen, Weight, MAX_BATCH_LATENT_VAR_SIZE};
use crate::data_types::Latent;
use crate::dyn_slices::DynLatentSlice;
use crate::errors::{PcoError, PcoResult};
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
  pub state_lowers: Vec<L>,
  pub n_bins: usize,
  pub decoder: ans::Decoder,
  pub scratch: ChunkLatentDecompressorScratch<L>,
}

impl<L: Latent> ChunkLatentDecompressor<L> {
  pub fn new(
    ans_size_log: Bitlen,
    bins: &[Bin<L>],
    delta_encoding: LatentVarDeltaEncoding,
  ) -> PcoResult<Box<Self>> {
    let bytes_per_offset = read_write_uint::calc_max_bytes(bins::max_offset_bits(bins));
    let table_size = 1usize << ans_size_log;

    let (state_lowers, nodes) = if bins.is_empty() {
      if table_size != 1 {
        return Err(PcoError::corruption(format!(
          "table size log of {} does not agree with total weight of 1",
          ans_size_log,
        )));
      }
      (
        vec![L::ZERO],
        vec![ans::Node {
          next_state_idx_base: 0,
          offset_bits: 0,
          bits_to_read: 0,
        }],
      )
    } else {
      // At vecdb's compression level 6, tables have <= 256 states and <= 64 bins, so safe
      // zeroed stack scratch handles every vecdb chunk without heap allocation.
      const STACK_STATES: usize = 256;
      let mut stack_syms = [0 as Symbol; STACK_STATES];
      let mut heap_syms = Vec::new();
      let state_symbols: &mut [Symbol] = if table_size <= STACK_STATES {
        &mut stack_syms[..table_size]
      } else {
        heap_syms.resize(table_size, 0);
        &mut heap_syms
      };
      ans::spread_state_symbols_into(ans_size_log, bins.iter().map(|b| b.weight), state_symbols)?;

      const STACK_BINS: usize = 256;
      let mut stack_xs = [0 as Weight; STACK_BINS];
      let mut heap_xs = Vec::new();
      let symbol_x_s: &mut [Weight] = if bins.len() <= STACK_BINS {
        &mut stack_xs[..bins.len()]
      } else {
        heap_xs.resize(bins.len(), 0);
        &mut heap_xs
      };
      for (dst, bin) in symbol_x_s.iter_mut().zip(bins.iter()) {
        *dst = bin.weight;
      }

      let mut state_lowers = Vec::with_capacity(table_size);
      let mut nodes = Vec::with_capacity(table_size);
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
      (state_lowers, nodes)
    };
    let decoder = ans::Decoder { nodes };

    let only_bin = if bins.len() == 1 { Some(bins[0]) } else { None };

    let mut offset_bits_csum = ScratchArray([0; FULL_BATCH_N]);
    let mut offset_bits = ScratchArray([0; FULL_BATCH_N]);
    let mut latents = ScratchArray([L::ZERO; FULL_BATCH_N]);

    if let Some(bin) = &only_bin {
      // we optimize performance by setting state once and never again
      let mut csum = 0;
      for i in 0..FULL_BATCH_N {
        offset_bits[i] = bin.offset_bits;
        offset_bits_csum[i] = csum;
        latents[i] = bin.lower;
        csum += bin.offset_bits;
      }
    }

    Ok(Box::new(Self {
      bytes_per_offset,
      state_lowers,
      n_bins: bins.len(),
      decoder,
      delta_encoding,
      scratch: ChunkLatentDecompressorScratch {
        offset_bits_csum,
        offset_bits,
        latents,
      },
    }))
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
  ) -> PcoResult<DynChunkLatentDecompressor> {
    let res = match_latent_enum!(
      &latent_var.bins,
      DynBins<L>(bins) => {
        let inner = ChunkLatentDecompressor::new(
          latent_var.ans_size_log,
          bins,
          delta_encoding,
        )?;
        DynChunkLatentDecompressor::new(inner)
      }
    );
    Ok(res)
  }

  /// Body bytes a batch read may touch. A single bin without offset bits
  /// (e.g. a constant page) reads nothing, so it needs no padded reader.
  pub fn batch_read_size(&self) -> usize {
    match_latent_enum!(
      self,
      DynChunkLatentDecompressor<L>(inner) => {
        if inner.n_bins <= 1 && inner.bytes_per_offset == 0 {
          0
        } else {
          MAX_BATCH_LATENT_VAR_SIZE
        }
      }
    )
  }

  pub fn latents<'a>(&'a mut self) -> DynLatentSlice<'a> {
    match_latent_enum!(
      self,
      DynChunkLatentDecompressor<L>(inner) => {
        DynLatentSlice::new(&*inner.scratch.latents)
      }
    )
  }
}
