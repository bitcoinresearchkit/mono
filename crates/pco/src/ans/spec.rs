use crate::ans::Symbol;
use crate::constants::{Bitlen, Weight};
use crate::errors::{PcoError, PcoResult};

// Here and in encoding/decoding, state is between [0, table_size)

pub struct Spec {
  // log base 2 of the table size
  // e.g. the table states will be in [2^size_log, 2^(size_log + 1))
  pub size_log: Bitlen,
  // the ordered symbols in the table
  pub state_symbols: Vec<Symbol>,
  // the number of times each symbol appears in the table
  pub symbol_weights: Vec<Weight>,
}

// We use a relatively prime (odd) number near 3/5 of the table size. In this
// way, uncommon symbols with weight=2, 3, 4, 5 all get pretty reasonable
// spreads (in a slightly more balanced way than e.g. 4/7 would):
// * 2 -> [0, 0.6]
// * 3 -> [0, 0.2, 0.6]
// * 4 -> [0, 0.2, 0.6, 0.8]
// * 5 -> [0, 0.2, 0.4, 0.6, 0.8]
fn choose_stride(table_size: Weight) -> Weight {
  let mut res = (3 * table_size) / 5;
  if res.is_multiple_of(2) {
    res += 1;
  }
  res
}

// This needs to remain backward compatible.
// The general idea is to spread the symbols out as much as possible,
// deterministically, and ensuring each one gets at least one state.
// Long runs of symbols are generally bad.
pub fn spread_state_symbols_into(
  size_log: Bitlen,
  symbol_weights: impl Iterator<Item = Weight> + Clone,
  out: &mut [Symbol],
) -> PcoResult<()> {
  let table_size = symbol_weights.clone().sum::<Weight>();
  if table_size != (1 << size_log) {
    return Err(PcoError::corruption(format!(
      "table size log of {} does not agree with total weight of {}",
      size_log, table_size,
    )));
  }

  debug_assert_eq!(out.len(), table_size as usize);
  let mut step = 0;
  let stride = choose_stride(table_size);
  let mod_table_size = Weight::MAX >> 1 >> (Weight::BITS as Bitlen - 1 - size_log);
  for (symbol, weight) in symbol_weights.enumerate() {
    for _ in 0..weight {
      let state_idx = (stride * step) & mod_table_size;
      out[state_idx as usize] = symbol as Symbol;
      step += 1;
    }
  }

  Ok(())
}

impl Spec {
  fn spread_state_symbols(size_log: Bitlen, symbol_weights: &[Weight]) -> PcoResult<Vec<Symbol>> {
    let mut res = vec![0; 1usize << size_log];
    spread_state_symbols_into(size_log, symbol_weights.iter().copied(), &mut res)?;
    Ok(res)
  }

  pub fn from_weights(size_log: Bitlen, symbol_weights: Vec<Weight>) -> PcoResult<Self> {
    let symbol_weights = if symbol_weights.is_empty() {
      vec![1]
    } else {
      symbol_weights
    };

    let state_symbols = Self::spread_state_symbols(size_log, &symbol_weights)?;

    Ok(Self {
      size_log,
      state_symbols,
      symbol_weights,
    })
  }

  pub fn table_size(&self) -> usize {
    1 << self.size_log
  }
}
