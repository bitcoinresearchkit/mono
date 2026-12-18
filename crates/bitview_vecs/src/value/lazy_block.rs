use brk_types::{Cents, Dollars, ExactBitcoin, Sats, Version};
use vecdb::Convert;

use crate::{LazyFlow, LazyPerBlock, Resolutions, Value};

/// Per-block values and period totals derived from cumulative sats and cents.
pub type LazyValueBlock = Value<
    LazyFlow<Sats>,
    LazyFlow<Cents>,
    LazyPerBlock<ExactBitcoin, Sats>,
    LazyPerBlock<Dollars, Cents>,
>;

impl LazyValueBlock {
    /// Over the running totals' period views, shared with their other readers.
    pub(crate) fn from_cumulative(
        name: &str,
        version: Version,
        cumulative_sats: &Resolutions<Sats>,
        cumulative_cents: &Resolutions<Cents>,
    ) -> Self {
        let sats = LazyFlow::new(&format!("{name}_sats"), version, cumulative_sats);
        let btc = LazyPerBlock::from_flow::<Convert>(name, version, &sats);
        let cents = LazyFlow::new(&format!("{name}_cents"), version, cumulative_cents);
        let usd = LazyPerBlock::from_flow::<Convert>(&format!("{name}_usd"), version, &cents);

        Self {
            btc,
            sats,
            usd,
            cents,
        }
    }
}
