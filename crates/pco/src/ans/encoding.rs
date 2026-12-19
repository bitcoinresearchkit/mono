use std::cmp::max;

use crate::ans::{choose_stride, AnsState, Symbol};
use crate::constants::{Bitlen, Weight};
use crate::errors::{PcoError, PcoResult};

#[derive(Clone, Copy, Debug)]
struct SymbolInfo {
  renorm_bit_cutoff: AnsState,
  min_renorm_bits: Bitlen,
  // `offset.wrapping_sub(weight)` so `next_state_base.wrapping_add(x_s)` yields
  // `offset + (x_s - weight)` for `x_s` in `[weight, 2 * weight)`.
  next_state_base: u32,
}

#[derive(Clone, Debug)]
pub struct Encoder {
  symbol_infos: Vec<SymbolInfo>,
  next_states: Vec<u16>,
  size_log: Bitlen,
}

impl Encoder {
  pub fn from_weights(
    size_log: Bitlen,
    weights: &[Weight],
    state_symbols: &mut Vec<u16>,
  ) -> PcoResult<Self> {
    let one = [1];
    let weights = if weights.is_empty() { &one[..] } else { weights };

    let table_size = 1usize << size_log;
    let total_weight: Weight = weights.iter().sum();
    if total_weight as usize != table_size {
      return Err(PcoError::corruption(format!(
        "table size log of {} does not agree with total weight of {}",
        size_log, total_weight,
      )));
    }
    debug_assert!(weights.len() <= u16::MAX as usize);
    debug_assert!(table_size * 2 <= u16::MAX as usize);

    let stride = choose_stride(table_size);
    let mask = table_size - 1;
    state_symbols.resize(table_size, 0);

    let mut step = 0usize;
    let mut symbol_infos = Vec::with_capacity(weights.len());
    let mut offset = 0u32;
    for (symbol, &weight) in weights.iter().enumerate() {
      for _ in 0..weight {
        state_symbols[(stride * step) & mask] = symbol as u16;
        step += 1;
      }

      // e.g. If the symbol count is 3 and table size is 16, so the x_s values
      // are in [3, 6).
      // We find the power of 2 in this range (4), then compare its log to 16
      // to find the min renormalization bits (4 - 2 = 2).
      // Finally we choose the cutoff as 2 * 3 * 2 ^ renorm_bits = 24.
      let max_x_s = 2 * weight - 1;
      let min_renorm_bits = size_log - max_x_s.ilog2() as Bitlen;
      let renorm_bit_cutoff = (2 * weight * (1 << min_renorm_bits)) as AnsState;
      symbol_infos.push(SymbolInfo {
        renorm_bit_cutoff,
        min_renorm_bits,
        // Temporarily used as the write cursor into `next_states`.
        next_state_base: offset,
      });
      offset += weight;
    }

    let mut next_states = vec![0u16; table_size];
    for (state_idx, &symbol) in state_symbols[..table_size].iter().enumerate() {
      let info = &mut symbol_infos[symbol as usize];
      next_states[info.next_state_base as usize] = (table_size + state_idx) as u16;
      info.next_state_base += 1;
    }

    // Each cursor advanced from `offset` to `offset + weight`; shift back by
    // `2 * weight` to get `offset.wrapping_sub(weight)`.
    for (info, &weight) in symbol_infos.iter_mut().zip(weights) {
      info.next_state_base = info.next_state_base.wrapping_sub(2 * weight);
    }

    Ok(Self {
      // We choose the initial state from [table_size, 2 * table_size)
      // to be the minimum as this tends to require fewer bits to encode
      // the first symbol.
      symbol_infos,
      next_states,
      size_log,
    })
  }

  // Returns the new state, and how many bits of the existing state to write.
  // The value of those bits may contain larger significant bits that must be
  // ignored.
  // We don't write to a BitWriter directly because ANS operates in a LIFO
  // manner. We need to write these in reverse order.
  #[inline]
  pub fn encode(&self, state: AnsState, symbol: Symbol) -> (AnsState, Bitlen) {
    let symbol_info = &self.symbol_infos[symbol as usize];
    let renorm_bits = if state >= symbol_info.renorm_bit_cutoff {
      symbol_info.min_renorm_bits + 1
    } else {
      symbol_info.min_renorm_bits
    };
    let idx = symbol_info
      .next_state_base
      .wrapping_add(state >> renorm_bits) as usize;
    (self.next_states[idx] as AnsState, renorm_bits)
  }

  pub fn size_log(&self) -> Bitlen {
    self.size_log
  }

  pub fn default_state(&self) -> AnsState {
    1 << self.size_log
  }
}

// given size_log, quantize the counts
fn quantize_weights_to(counts: &[Weight], total_count: usize, size_log: Bitlen) -> Vec<Weight> {
  if size_log == 0 {
    return vec![1];
  }

  let required_weight_sum = 1 << size_log;
  let multiplier = required_weight_sum as f32 / total_count as f32;
  // We need to give each bin a weight of at least 1, so we first calculate
  // how much surplus weight each bin wants above 1.
  let desired_surplus = counts
    .iter()
    .map(|&count| (count as f32 * multiplier - 1.0).max(0.0))
    .sum::<f32>();
  let required_surplus = required_weight_sum - counts.len() as Weight;

  // Divide the available surplus among the bins, proportional to their desired
  // surplus.
  let surplus_mult = if desired_surplus == 0.0 {
    0.0
  } else {
    required_surplus as f32 / desired_surplus
  };
  let float_weights = counts
    .iter()
    .map(|&count| 1.0 + (count as f32 * multiplier - 1.0).max(0.0) * surplus_mult)
    .collect::<Vec<_>>();

  // Round the float weights to integers. This doesn't give us the exact right
  // sum, so we further adjust afterward.
  let mut weights = float_weights
    .iter()
    .map(|&weight| weight.round() as Weight)
    .collect::<Vec<_>>();
  let mut weight_sum = weights.iter().sum::<Weight>();

  // Take weight away from bins that got rounded up or give it out to bins that
  // got rounded down until we have the exact right weight sum.
  let mut i = 0;
  while weight_sum > required_weight_sum {
    if weights[i] > 1 && weights[i] as f32 > float_weights[i] {
      weights[i] -= 1;
      weight_sum -= 1;
    }
    i += 1;
  }
  i = 0;
  while weight_sum < required_weight_sum {
    if (weights[i] as f32) < float_weights[i] {
      weights[i] += 1;
      weight_sum += 1;
    }
    i += 1;
  }

  weights
}

// choose both size_log and weights
// increase size_log if it's insufficient to encode all bins;
// decrease it if all the weights are divisible by 2^k
pub fn quantize_weights(
  counts: &[Weight],
  total_count: usize,
  max_size_log: Bitlen,
) -> (Bitlen, Vec<Weight>) {
  if counts.len() == 1 {
    return (0, vec![1]);
  }

  let min_size_log = (usize::BITS - (counts.len() - 1).leading_zeros()) as Bitlen;
  let mut size_log = max(min_size_log, max_size_log);
  let mut weights = quantize_weights_to(counts, total_count, size_log);

  let power_of_2 = weights.iter().map(|&w| w.trailing_zeros()).min().unwrap() as Bitlen;
  size_log -= power_of_2;
  for weight in &mut weights {
    *weight >>= power_of_2;
  }
  (size_log, weights)
}
