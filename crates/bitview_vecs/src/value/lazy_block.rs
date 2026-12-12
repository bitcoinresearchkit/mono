use brk_types::{Cents, Dollars, ExactBitcoin, Height, Sats, Version};
use vecdb::{Convert, LazyVec, ReadableCloneableVec};

use crate::{LazyPreviousDeltaVec, Value};

/// Per-block values derived from cumulative sats and cents.
pub type LazyValueBlock = Value<
    LazyPreviousDeltaVec<Height, Sats>,
    LazyPreviousDeltaVec<Height, Cents>,
    LazyVec<Height, ExactBitcoin, Sats>,
    LazyVec<Height, Dollars, Cents>,
>;

impl LazyValueBlock {
    pub(crate) fn from_cumulative_sources(
        name: &str,
        version: Version,
        cumulative_sats: &impl ReadableCloneableVec<Height, Sats>,
        cumulative_cents: &impl ReadableCloneableVec<Height, Cents>,
    ) -> Self {
        let sats = LazyPreviousDeltaVec::new(&format!("{name}_sats"), version, cumulative_sats);
        let btc = LazyVec::transformed::<Convert>(name, version, sats.read_only_boxed_clone());
        let cents = LazyPreviousDeltaVec::new(&format!("{name}_cents"), version, cumulative_cents);
        let usd = LazyVec::transformed::<Convert>(
            &format!("{name}_usd"),
            version,
            cents.read_only_boxed_clone(),
        );

        Self {
            btc,
            sats,
            usd,
            cents,
        }
    }
}
