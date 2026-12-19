use crate::bit_writer::BitWriter;
use crate::chunk_config::DeltaSpec;
use crate::chunk_latent_compressor::{ChunkLatentCompressor, DynChunkLatentCompressor};
use crate::compression_intermediates::{
  choose_winning_bid, BinCompressionInfo, PageDissectedVar, PageInfo, PageInfoVar, TrainedBins,
};
use crate::constants::{
  Bitlen, Weight, ANS_INTERLEAVING, BITS_TO_ENCODE_ANS_SIZE_LOG, BITS_TO_ENCODE_N_BINS,
  LIMITED_UNOPTIMIZED_BINS_LOG, MAX_BATCH_LATENT_VAR_SIZE, MAX_COMPRESSION_LEVEL,
  MAX_CONSECUTIVE_DELTA_ORDER, MAX_ENTRIES, OVERSHOOT_PADDING,
};
use crate::data_types::number_priv::NumberPriv;
use crate::data_types::{Latent, LatentType, SplitLatents};
use crate::delta::DeltaState;
use crate::dyn_slices::DynNumberSlice;
use crate::errors::{PcoError, PcoResult};
use crate::histograms::histogram;
use crate::macros::{match_latent_enum, match_number_enum};
use crate::metadata::chunk_latent_var::ChunkLatentVarMeta;
use crate::metadata::dyn_bins::DynBins;
use crate::metadata::dyn_latents::DynLatents;
use crate::metadata::per_latent_var::{LatentVarKey, PerLatentVar, PerLatentVarBuilder};
use crate::metadata::{bins, Bin, ChunkMeta, DeltaEncoding, Mode};
use crate::mode::classic;
use crate::wrapped::guarantee;
use crate::{ans, bin_optimization, delta, ChunkConfig, PagingSpec, FULL_BATCH_N};
use std::any;
use std::cmp::min;
use std::io::Write;
use std::mem;

// if it looks like the average page of size n will use k bits, hint that it
// will be PAGE_SIZE_OVERESTIMATION * k bits.
const PAGE_SIZE_OVERESTIMATION: f64 = 1.2;
const N_PER_EXTRA_DELTA_GROUP: usize = 10000;
const DELTA_GROUP_SIZE: usize = 200;
const LOOKBACK_REQUIRED_BYTE_SAVINGS_PER_N: f32 = 0.25;

// returns table size log
fn quantize_weights<L: Latent>(
  infos: &mut [BinCompressionInfo<L>],
  counts: &[Weight],
  n_latents: usize,
  estimated_ans_size_log: Bitlen,
) -> Bitlen {
  let (ans_size_log, weights) = ans::quantize_weights(counts, n_latents, estimated_ans_size_log);

  for (i, weight) in weights.into_iter().enumerate() {
    infos[i].weight = weight;
  }
  ans_size_log
}

fn train_infos<L: Latent>(latents: &mut [L], unoptimized_bins_log: Bitlen) -> TrainedBins<L> {
  if latents.is_empty() {
    return TrainedBins::default();
  }

  let n_latents = latents.len();
  let unoptimized_bins = histogram(latents, unoptimized_bins_log);

  let n_log_ceil = if n_latents <= 1 {
    0
  } else {
    (n_latents - 1).ilog2() + 1
  };
  // We cap the ANS table size so that it fits into L1 (or at least L2) cache
  // and has predictably small bitlengths for fast decompression.
  // Maybe in the future we could extend this to MAX_ANS_BITS (14) if the user
  // enables something. We should definitely quantize more aggressively if we
  // do that.
  let estimated_ans_size_log = min(
    min(
      unoptimized_bins_log + 2,
      MAX_COMPRESSION_LEVEL as Bitlen,
    ),
    n_log_ceil,
  );

  let mut optimized_infos =
    bin_optimization::optimize_bins(&unoptimized_bins, estimated_ans_size_log);

  let counts = optimized_infos
    .iter()
    .map(|info| info.weight)
    .collect::<Vec<_>>();
  let ans_size_log = quantize_weights(
    &mut optimized_infos,
    &counts,
    n_latents,
    estimated_ans_size_log,
  );

  TrainedBins {
    infos: optimized_infos,
    ans_size_log,
    counts,
  }
}

/// Reusable scratch buffers for compressing chunks and writing pages without
/// per-page or per-chunk heap churn.
#[derive(Clone, Debug)]
pub struct EncodeScratch {
  write_buf: Vec<u8>,
  train_buf: DynLatents,
  ans_weights: Vec<Weight>,
  ans_state_symbols: Vec<u16>,
  dissected_delta: PageDissectedVar,
  dissected_primary: PageDissectedVar,
  dissected_secondary: PageDissectedVar,
}

impl Default for EncodeScratch {
  fn default() -> Self {
    Self {
      write_buf: Vec::new(),
      train_buf: DynLatents::U64(Vec::new()),
      ans_weights: Vec::new(),
      ans_state_symbols: Vec::new(),
      dissected_delta: PageDissectedVar::default(),
      dissected_primary: PageDissectedVar::default(),
      dissected_secondary: PageDissectedVar::default(),
    }
  }
}

impl EncodeScratch {
  fn train_buf_mut<L: Latent>(&mut self) -> &mut Vec<L> {
    if self.train_buf.downcast_ref::<L>().is_none() {
      self.train_buf = DynLatents::new(Vec::<L>::new());
    }
    let buf = self.train_buf.downcast_mut::<L>().unwrap();
    buf.clear();
    buf
  }

  fn dissected_for(&self, key: LatentVarKey) -> &PageDissectedVar {
    match key {
      LatentVarKey::Delta => &self.dissected_delta,
      LatentVarKey::Primary => &self.dissected_primary,
      LatentVarKey::Secondary => &self.dissected_secondary,
    }
  }

  fn dissected_for_mut(&mut self, key: LatentVarKey) -> &mut PageDissectedVar {
    match key {
      LatentVarKey::Delta => &mut self.dissected_delta,
      LatentVarKey::Primary => &mut self.dissected_primary,
      LatentVarKey::Secondary => &mut self.dissected_secondary,
    }
  }
}

/// Holds metadata about a chunk and supports compression.
#[derive(Clone, Debug)]
pub struct ChunkCompressor {
  meta: ChunkMeta,
  chunk_latent_compressors: PerLatentVar<DynChunkLatentCompressor>,
  page_infos: Vec<PageInfo>,
}

fn bins_from_compression_infos<L: Latent>(infos: &[BinCompressionInfo<L>]) -> Vec<Bin<L>> {
  infos.iter().cloned().map(Bin::from).collect()
}

fn validate_chunk_size(n: usize) -> PcoResult<()> {
  if n == 0 {
    return Err(PcoError::invalid_argument(
      "cannot compress empty chunk",
    ));
  }
  if n > MAX_ENTRIES {
    return Err(PcoError::invalid_argument(format!(
      "count may not exceed {} per chunk (was {})",
      MAX_ENTRIES, n,
    )));
  }

  Ok(())
}

fn collect_contiguous_latents_into<L: Latent>(
  latents: &[L],
  page_infos: &[PageInfo],
  latent_var_key: LatentVarKey,
  dst: &mut Vec<L>,
) {
  dst.clear();
  dst.reserve(latents.len());
  for page in page_infos {
    let range = page.range_for_latent_var(latent_var_key);
    dst.extend_from_slice(&latents[range]);
  }
}

fn delta_encode_and_build_page_infos(
  delta_encoding: &DeltaEncoding,
  n_per_page: &[usize],
  latents: SplitLatents,
) -> (PerLatentVar<DynLatents>, Vec<PageInfo>) {
  let n = latents.primary.len();
  let mut latents = PerLatentVar {
    delta: None,
    primary: latents.primary,
    secondary: latents.secondary,
  };
  let n_pages = n_per_page.len();
  let mut page_infos = Vec::with_capacity(n_pages);

  // delta encoding
  let mut start_idx = 0;
  let mut delta_latents = delta_encoding.latent_type().map(|ltype| {
    match_latent_enum!(
      ltype,
      LatentType<L> => { DynLatents::new(Vec::<L>::with_capacity(n)) }
    )
  });
  for &page_n in n_per_page {
    let end_idx = start_idx + page_n;

    let page_delta_latents = delta::compute_delta_latent_var(
      delta_encoding,
      &mut latents.primary,
      start_idx..end_idx,
    );

    let mut per_latent_var = latents.as_mut().map(|key, mut var_latents| {
      let encoding_for_var = delta_encoding.for_latent_var(key);
      let delta_state = match_latent_enum!(
        &mut var_latents,
        DynLatents<L>(var_latents) => {
          DynLatents::new(delta::encode_in_place(
            &encoding_for_var,
            page_delta_latents.as_ref(),
            &mut var_latents[start_idx..end_idx],
          ))
        }
      );
      // delta encoding in place leaves junk in the first n_latents_per_state
      let stored_start_idx = min(
        start_idx + encoding_for_var.n_latents_per_state(),
        end_idx,
      );
      let range = stored_start_idx..end_idx;
      PageInfoVar { delta_state, range }
    });

    if let Some(delta_latents) = delta_latents.as_mut() {
      match_latent_enum!(
        delta_latents,
        DynLatents<L>(delta_latents) => {
          let page_delta_latents = page_delta_latents.unwrap().downcast::<L>().unwrap();
          let delta_state = DeltaState::new(Vec::<L>::new());
          let range = delta_latents.len()..delta_latents.len() + page_delta_latents.len();
          per_latent_var.delta = Some(PageInfoVar { delta_state, range });
          delta_latents.extend(&page_delta_latents);
        }
      )
    }

    page_infos.push(PageInfo {
      page_n,
      per_latent_var,
    });

    start_idx = end_idx;
  }
  latents.delta = delta_latents;

  (latents, page_infos)
}

fn new_candidate(
  latents: SplitLatents, // start out plain, gets delta encoded in place
  paging_spec: &PagingSpec,
  mode: Mode,
  delta_encoding: DeltaEncoding,
  unoptimized_bins_log: Bitlen,
  scratch: &mut EncodeScratch,
) -> PcoResult<(ChunkCompressor, PerLatentVar<Vec<Weight>>)> {
  let chunk_n = latents.primary.len();
  let n_per_page = paging_spec.n_per_page(chunk_n)?;

  // delta encoding
  let (latents, page_infos) =
    delta_encode_and_build_page_infos(&delta_encoding, &n_per_page, latents);

  // training bins
  let mut var_metas = PerLatentVarBuilder::default();
  let mut chunk_latent_compressors = PerLatentVarBuilder::default();
  let mut bin_countss = PerLatentVarBuilder::default();
  for (key, latents) in latents.enumerated() {
    let unoptimized_bins_log = match key {
      // primary latents are generally the most important to compress, and
      // delta latents typically have a small number of discrete values, so
      // aren't slow to optimize anyway
      LatentVarKey::Delta | LatentVarKey::Primary => unoptimized_bins_log,
      // secondary latents should be compressed faster
      LatentVarKey::Secondary => min(
        unoptimized_bins_log,
        LIMITED_UNOPTIMIZED_BINS_LOG,
      ),
    };

    let (var_meta, clc, bin_counts) = match_latent_enum!(
      latents,
      DynLatents<L>(latents) => {
        let contiguous_deltas = scratch.train_buf_mut::<L>();
        collect_contiguous_latents_into(&latents, &page_infos, key, contiguous_deltas);
        let TrainedBins {
          infos,
          ans_size_log,
          counts: bin_counts,
        } = train_infos(contiguous_deltas, unoptimized_bins_log);

        let bins = bins_from_compression_infos(&infos);
        let clc = DynChunkLatentCompressor::new(
          ChunkLatentCompressor::new(
            infos,
            ans_size_log,
            &bins,
            latents,
            &mut scratch.ans_weights,
            &mut scratch.ans_state_symbols,
          )?
        );
        let var_meta = ChunkLatentVarMeta {
          bins: DynBins::new(bins),
          ans_size_log,
        };
        (var_meta, clc, bin_counts)
      }
    );
    var_metas.set(key, var_meta);
    chunk_latent_compressors.set(key, clc);
    bin_countss.set(key, bin_counts);
  }

  let var_metas = var_metas.into();
  let chunk_latent_compressors = chunk_latent_compressors.into();
  let bin_countss = bin_countss.into();

  let meta = ChunkMeta::new(mode, delta_encoding, var_metas)?;
  let chunk_compressor = ChunkCompressor {
    meta,
    chunk_latent_compressors,
    page_infos,
  };

  Ok((chunk_compressor, bin_countss))
}

fn choose_delta_sample<L: Latent>(
  primary_latents: &[L],
  group_size: usize,
  n_extra_groups: usize,
) -> Vec<L> {
  let n = primary_latents.len();
  let nominal_sample_size = (n_extra_groups + 1) * group_size;
  let group_padding = n
    .saturating_sub(nominal_sample_size)
    .checked_div(n_extra_groups)
    .unwrap_or(0);

  let mut i = group_size;
  let mut sample = Vec::with_capacity(nominal_sample_size);
  sample.extend(primary_latents.iter().copied().take(group_size));
  for _ in 0..n_extra_groups {
    i += group_padding;
    sample.extend(primary_latents.iter().copied().skip(i).take(group_size));
    i += group_size;
  }
  sample
}

fn estimate_var_cost<L: Latent>(
  latents: &mut [L],
  unoptimized_bins_log: Bitlen,
  n_latents_per_state: usize,
) -> (usize, usize, usize) {
  let n_stored = latents.len();
  let (n_bins, ans_size_log, avg_bits) = if latents.is_empty() {
    (0, 0, 0.0)
  } else {
    let trained = train_infos(latents, unoptimized_bins_log);
    let avg_bits = bins::avg_bits_per_latent(&trained.infos, trained.ans_size_log);
    (trained.infos.len(), trained.ans_size_log, avg_bits)
  };
  let meta_bits = BITS_TO_ENCODE_ANS_SIZE_LOG as usize
    + BITS_TO_ENCODE_N_BINS as usize
    + n_bins * Bin::<L>::exact_bit_size(ans_size_log) as usize;
  let page_meta_bits =
    ans_size_log as usize * ANS_INTERLEAVING + L::BITS as usize * n_latents_per_state;
  let body_bits = (n_stored as f64 * avg_bits).ceil() as usize;
  (meta_bits, page_meta_bits, body_bits)
}

fn combine_sample_cost(meta_bits: usize, page_meta_bits: usize, body_bits: usize) -> f32 {
  let meta_size =
    (Mode::Classic.max_bit_size() + DeltaEncoding::MAX_BIT_SIZE + meta_bits).div_ceil(8);
  let page_size = page_meta_bits.div_ceil(8) + body_bits.div_ceil(8);
  (meta_size + page_size) as f32
}

#[inline(never)]
fn choose_auto_delta_encoding_typed<L: Latent>(
  primary_latents: &[L],
  unoptimized_bins_log: Bitlen,
  work: &mut Vec<L>,
) -> DeltaEncoding {
  let n = primary_latents.len();
  let sample = choose_delta_sample(
    primary_latents,
    DELTA_GROUP_SIZE,
    1 + n / N_PER_EXTRA_DELTA_GROUP,
  );
  let sample_n = sample.len();

  let mut best_encoding = DeltaEncoding::NoOp;
  work.clear();
  work.extend_from_slice(&sample);
  let (m, pm, b) = estimate_var_cost(work, unoptimized_bins_log, 0);
  let mut best_cost = combine_sample_cost(m, pm, b);

  let lookback_penalty = LOOKBACK_REQUIRED_BYTE_SAVINGS_PER_N * sample_n as f32;
  if best_cost > lookback_penalty {
    let DeltaEncoding::Lookback { config, .. } = delta::new_lookback(sample_n) else {
      unreachable!();
    };
    work.clear();
    work.extend_from_slice(&sample);
    let mut delta_latents = delta::choose_lookbacks(config, work);
    delta::encode_lookback_deltas_in_place(config, &delta_latents, work);
    let (dm, dpm, db) = estimate_var_cost(&mut delta_latents, unoptimized_bins_log, 0);
    let state_n = config.state_n();
    let stored_start = min(state_n, sample_n);
    let (pm_bits, ppm_bits, pb_bits) =
      estimate_var_cost(&mut work[stored_start..], unoptimized_bins_log, state_n);
    let lookback_cost =
      combine_sample_cost(dm + pm_bits, dpm + ppm_bits, db + pb_bits) + lookback_penalty;
    if lookback_cost < best_cost {
      best_encoding = delta::new_lookback(n);
      best_cost = lookback_cost;
    }
  }

  for delta_encoding_order in 1..MAX_CONSECUTIVE_DELTA_ORDER + 1 {
    let encoding = DeltaEncoding::Consecutive {
      order: delta_encoding_order,
      secondary_uses_delta: false,
    };
    work.clear();
    work.extend_from_slice(&sample);
    delta::encode_consecutive_deltas_in_place(delta_encoding_order, work);
    let stored_start = min(delta_encoding_order, sample_n);
    let (m, pm, b) = estimate_var_cost(
      &mut work[stored_start..],
      unoptimized_bins_log,
      delta_encoding_order,
    );
    let cost = combine_sample_cost(m, pm, b);
    if cost < best_cost {
      best_encoding = encoding;
      best_cost = cost;
    } else {
      // it's almost always convex
      break;
    }
  }

  best_encoding
}

fn choose_auto_delta_encoding(
  primary_latents: &DynLatents,
  unoptimized_bins_log: Bitlen,
  scratch: &mut EncodeScratch,
) -> DeltaEncoding {
  match_latent_enum!(
    primary_latents,
    DynLatents<L>(primary_latents) => {
      let work = scratch.train_buf_mut::<L>();
      choose_auto_delta_encoding_typed(primary_latents, unoptimized_bins_log, work)
    }
  )
}

fn choose_unoptimized_bins_log(compression_level: usize, n: usize) -> Bitlen {
  let compression_level = compression_level as Bitlen;
  let log_n = (n as f64).log2().floor() as Bitlen;
  let fast_unoptimized_bins_log = log_n.saturating_sub(4);
  if compression_level <= fast_unoptimized_bins_log {
    compression_level
  } else {
    fast_unoptimized_bins_log + compression_level.saturating_sub(fast_unoptimized_bins_log) / 2
  }
}

fn choose_delta_encoding(
  latents: &SplitLatents,
  config: &ChunkConfig,
  unoptimized_bins_log: Bitlen,
  scratch: &mut EncodeScratch,
) -> DeltaEncoding {
  let n = latents.primary.len();
  match config.delta_spec {
    DeltaSpec::Auto => choose_auto_delta_encoding(&latents.primary, unoptimized_bins_log, scratch),
    DeltaSpec::NoOp | DeltaSpec::TryConsecutive(0) => DeltaEncoding::NoOp,
    DeltaSpec::TryConsecutive(order) => DeltaEncoding::Consecutive {
      order,
      secondary_uses_delta: false,
    },
    DeltaSpec::TryLookback => delta::new_lookback(n),
  }
}

fn fallback_chunk_compressor(
  latents: SplitLatents,
  config: &ChunkConfig,
  scratch: &mut EncodeScratch,
) -> PcoResult<ChunkCompressor> {
  let n = latents.primary.len();
  let n_per_page = config.paging_spec.n_per_page(n)?;
  let (latents, page_infos) =
    delta_encode_and_build_page_infos(&DeltaEncoding::NoOp, &n_per_page, latents);

  let (meta, clc) = match_latent_enum!(
    latents.primary,
    DynLatents<L>(latents) => {
      let infos = vec![BinCompressionInfo::<L> {
        weight: 1,
        symbol: 0,
        ..Default::default()
      }];
      let meta = guarantee::baseline_chunk_meta::<L>();
      let latent_var_meta = &meta.per_latent_var.primary;

      let clc = ChunkLatentCompressor::new(
        infos,
        0,
        latent_var_meta.bins.downcast_ref::<L>().unwrap(),
        latents,
        &mut scratch.ans_weights,
        &mut scratch.ans_state_symbols,
      )?;
      (meta, DynChunkLatentCompressor::new(clc))
    }
  );

  Ok(ChunkCompressor {
    meta,
    chunk_latent_compressors: PerLatentVar {
      delta: None,
      primary: clc,
      secondary: None,
    },
    page_infos,
  })
}

impl ChunkCompressor {
  // This is where the bulk of compression happens.
  pub(crate) fn new(
    nums: DynNumberSlice,
    config: &ChunkConfig,
    scratch: &mut EncodeScratch,
  ) -> PcoResult<Self> {
    let latent_type = match_number_enum!(
      &nums,
      DynNumberSlice<T>(_inner) => {
        LatentType::new::<<T as NumberPriv>::L>()
      }
    );
    config.validate(latent_type)?;
    let n = nums.len();
    validate_chunk_size(n)?;

    // 1. choose mode and split the latents
    // TODO in a later PR: validate mode on initialization of Mode or maybe ChunkMeta
    let (mode, latents) = match_number_enum!(
      nums,
      DynNumberSlice<T>(nums) => {
        let bid = choose_winning_bid(T::choose_mode_bids(nums, config)?);
        if !T::mode_is_valid(&bid.mode) {
          return Err(PcoError::invalid_argument(format!(
            "The chosen mode of {:?} was invalid for type {}. \
            This is most likely due to an invalid argument, but if using Auto mode \
            spec, it could also be a bug in pco.",
            bid.mode,
            any::type_name::<T>(),
          )));
        }
        let latents = (bid.split_fn)(nums);
        (bid.mode, latents)
      }
    );

    // 2. choose delta encoding
    let unoptimized_bins_log = choose_unoptimized_bins_log(config.compression_level, n);
    let delta_encoding = choose_delta_encoding(&latents, config, unoptimized_bins_log, scratch);

    // 3. apply the delta encoding and choose bins
    // These steps are together because it's convenient; they both do logic per
    // page and in a latent-type-specialized way.
    let (candidate, bin_counts) = new_candidate(
      latents,
      &config.paging_spec,
      mode,
      delta_encoding,
      unoptimized_bins_log,
      scratch,
    )?;

    // 4. check that our compressed size meets guarantees and fall back if not
    if candidate.should_fallback(latent_type, n, bin_counts) {
      let split_latents = match_number_enum!(
        nums,
        DynNumberSlice<T>(nums) => {
          classic::split_latents(nums)
        }
      );
      return fallback_chunk_compressor(split_latents, config, scratch);
    }

    Ok(candidate)
  }

  fn should_fallback(
    &self,
    latent_type: LatentType,
    n: usize,
    bin_counts_per_latent_var: PerLatentVar<Vec<Weight>>,
  ) -> bool {
    let meta = &self.meta;
    if matches!(meta.delta_encoding, DeltaEncoding::NoOp) && matches!(meta.mode, Mode::Classic) {
      // we already have a size guarantee in this case
      return false;
    }

    let n_pages = self.page_infos.len();

    // worst case trailing bits after bit packing
    let mut worst_case_body_bit_size = 7 * n_pages;
    for (_, (latent_var_meta, bin_counts)) in meta
      .per_latent_var
      .as_ref()
      .zip_exact(bin_counts_per_latent_var.as_ref())
      .enumerated()
    {
      match_latent_enum!(&latent_var_meta.bins, DynBins<L>(bins) => {
        for (bin, &count) in bins.iter().zip(bin_counts) {
          worst_case_body_bit_size +=
            count as usize * bin.worst_case_bits_per_latent(latent_var_meta.ans_size_log) as usize;
        }
      });
    }

    let worst_case_size = meta.max_size()
      + n_pages * meta.exact_page_meta_size()
      + worst_case_body_bit_size.div_ceil(8);

    let baseline_size = match_latent_enum!(
      latent_type,
      LatentType<L> => { guarantee::chunk_size::<L>(n) }
    );
    worst_case_size > baseline_size
  }

  /// Returns the count of pages in this chunk.
  pub fn n_pages(&self) -> usize {
    self.page_infos.len()
  }

  /// Returns the count of numbers in a specific page.
  pub(crate) fn page_n(&self, page_idx: usize) -> usize {
    self.page_infos[page_idx].page_n
  }

  /// Returns the count of numbers this chunk will contain in each page.
  pub fn n_per_page(&self) -> Vec<usize> {
    self.page_infos.iter().map(|page| page.page_n).collect()
  }

  /// Returns pre-computed information about the chunk.
  pub fn meta(&self) -> &ChunkMeta {
    &self.meta
  }

  /// Returns an estimate of the overall byte size of the chunk (meta + pages).
  pub fn size_hint(&self) -> usize {
    self.meta_size_hint()
      + (0..self.page_infos.len())
        .map(|i| self.page_size_hint(i))
        .sum::<usize>()
  }

  /// Returns an estimate of the overall size of the chunk.
  ///
  /// This can be useful when building the file as a `Vec<u8>` in memory;
  /// you can `.reserve()` ahead of time.
  fn meta_size_hint(&self) -> usize {
    self.meta.max_size()
  }

  /// Writes the chunk metadata to the destination.
  ///
  /// Will return an error if the provided `Write` errors.
  pub fn write_meta<W: Write>(&self, dst: W) -> PcoResult<W> {
    let mut writer = BitWriter::new(dst, self.meta.max_size() + OVERSHOOT_PADDING);
    unsafe { self.meta.write_to(&mut writer)? };
    Ok(writer.into_inner())
  }

  /// Writes the chunk metadata using reusable scratch buffers.
  pub fn write_meta_with_scratch<W: Write>(
    &self,
    dst: W,
    scratch: &mut EncodeScratch,
  ) -> PcoResult<W> {
    let mut writer = BitWriter::with_buf(
      dst,
      mem::take(&mut scratch.write_buf),
      self.meta.max_size() + OVERSHOOT_PADDING,
    );
    // SAFETY: `writer` has a zeroed buffer of at least `self.meta.max_size() + OVERSHOOT_PADDING`
    // bytes, covering every bit written by `ChunkMeta::write_to` plus the maximum
    // `BitWriter::write_uint` overshoot (<= 7 B past the written end, within `OVERSHOOT_PADDING`).
    let res = unsafe { self.meta.write_to(&mut writer) };
    if res.is_err() {
      writer.clear_pending();
    }
    let (dst, write_buf) = writer.into_parts();
    scratch.write_buf = write_buf;
    res?;
    Ok(dst)
  }

  fn dissect_page(&mut self, page_idx: usize, scratch: &mut EncodeScratch) {
    let Self {
      chunk_latent_compressors,
      page_infos,
      ..
    } = self;

    let page_info = &page_infos[page_idx];

    for (key, clc) in chunk_latent_compressors.as_mut().enumerated() {
      let range = page_info.range_for_latent_var(key);
      let dst = scratch.dissected_for_mut(key);
      match_latent_enum!(
        clc,
        DynChunkLatentCompressor<L>(inner) => {
          inner.dissect_page_into(range, dst);
        }
      );
    }
  }

  /// Returns an estimate of the overall size of a specific page.
  ///
  /// This can be useful when building the file as a `Vec<u8>` in memory;
  /// you can `.reserve(chunk_compressor.size_hint())` ahead of time.
  fn page_size_hint(&self, page_idx: usize) -> usize {
    let page_info = &self.page_infos[page_idx];
    let mut body_bit_size = 0;
    for (_, (clc, page_info_var)) in self
      .chunk_latent_compressors
      .as_ref()
      .zip_exact(page_info.per_latent_var.as_ref())
      .enumerated()
    {
      let n_stored_latents = page_info_var.range.len();
      let avg_bits_per_latent = match_latent_enum!(
        clc,
        DynChunkLatentCompressor<L>(inner) => { inner.avg_bits_per_latent }
      );
      let nums_bit_size = n_stored_latents as f64 * avg_bits_per_latent;
      body_bit_size += (nums_bit_size * PAGE_SIZE_OVERESTIMATION).ceil() as usize;
    }
    self.meta.exact_page_meta_size() + body_bit_size.div_ceil(8)
  }

  #[inline(never)]
  fn write_dissected_page<W: Write>(
    &self,
    page_n: usize,
    scratch: &EncodeScratch,
    writer: &mut BitWriter<W>,
  ) -> PcoResult<()> {
    let mut batch_start = 0;
    while batch_start < page_n {
      let batch_end = min(batch_start + FULL_BATCH_N, page_n);
      for (key, clc) in self.chunk_latent_compressors.as_ref().enumerated() {
        let page_dissected_var = scratch.dissected_for(key);
        match_latent_enum!(
          clc,
          DynChunkLatentCompressor<L>(inner) => {
            inner.write_dissected_batch(page_dissected_var, batch_start, writer)?;
          }
        );
      }
      batch_start = batch_end;
    }
    Ok(())
  }

  /// Writes a page to the destination.
  ///
  /// Will return an error if the provided `Write` errors.
  ///
  /// Even though this takes `&mut self`, it only mutates scratch buffers and
  /// has no effect on the compression of later pages.
  pub fn write_page<W: Write>(&mut self, page_idx: usize, dst: W) -> PcoResult<W> {
    let mut scratch = EncodeScratch::default();
    self.write_page_with_scratch(page_idx, dst, &mut scratch)
  }

  /// Writes a page using reusable scratch buffers.
  pub fn write_page_with_scratch<W: Write>(
    &mut self,
    page_idx: usize,
    dst: W,
    scratch: &mut EncodeScratch,
  ) -> PcoResult<W> {
    let n_pages = self.page_infos.len();
    if page_idx >= n_pages {
      return Err(PcoError::invalid_argument(format!(
        "page idx exceeds num pages ({} >= {})",
        page_idx, n_pages,
      )));
    }

    self.dissect_page(page_idx, scratch);

    let mut writer = BitWriter::with_buf(
      dst,
      mem::take(&mut scratch.write_buf),
      MAX_BATCH_LATENT_VAR_SIZE,
    );
    let page_info = &self.page_infos[page_idx];
    let res = (|| -> PcoResult<()> {
      for (key, (page_info_var, clc)) in page_info
        .per_latent_var
        .as_ref()
        .zip_exact(self.chunk_latent_compressors.as_ref())
        .enumerated()
      {
        let (ans_default_state, ans_size_log) = match_latent_enum!(
          clc,
          DynChunkLatentCompressor<L>(inner) => {
            (inner.encoder.default_state(), inner.encoder.size_log())
          }
        );
        let dissected = scratch.dissected_for(key);
        // SAFETY: `writer` has a zeroed buffer of at least `MAX_BATCH_LATENT_VAR_SIZE` (2,569 B).
        // Across up to 3 latent vars, the page header writes at most
        // `MAX_CONSECUTIVE_DELTA_ORDER` (7) 8-byte states for Consecutive or 1 state for Lookback
        // (`delta::new_lookback` always emits `state_n_log = 0`), plus `ANS_INTERLEAVING` (4)
        // `MAX_ANS_BITS`-bit (14-bit) ANS states per var (<= 189 B + `OVERSHOOT_PADDING`).
        unsafe {
          page_info_var.delta_state.write_uncompressed_to(&mut writer);
          for state in dissected.ans_final_states {
            writer.write_uint(state - ans_default_state, ans_size_log);
          }
        }
      }
      writer.finish_byte();

      self.write_dissected_page(page_info.page_n, scratch, &mut writer)?;

      writer.finish_byte();
      writer.flush()?;
      Ok(())
    })();
    if res.is_err() {
      writer.clear_pending();
    }
    let (dst, write_buf) = writer.into_parts();
    scratch.write_buf = write_buf;
    res?;
    Ok(dst)
  }
}
