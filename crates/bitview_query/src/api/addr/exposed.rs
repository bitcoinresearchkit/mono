use std::sync::Arc;

use bitview_primitives::Date;
use bitview_types::{ExposedBalanceBins, ExposedBalances};
use brk_types::{Bitcoin, Sats};
use vecdb::ReadableVec;

use crate::{Error, OptionData, Query, RepresentationId, Result};

impl Query {
    /// The exposed addresses by balance after the latest published block, as the JSON of
    /// `ExposedBalances` with its identity: built once per publication.
    pub fn exposed_balances(&self) -> Result<(Arc<[u8]>, RepresentationId)> {
        // The address state, which carries the bins, then the pin, as an address's stats read.
        let state = self
            .plugins()
            .addresses
            .read_state()
            .ok_or_else(|| Error::updating())?;
        let pin = self.pin_safe_lengths()?;
        let end = pin.lengths().height;
        if state.written() != Some(end) {
            return Err(Error::updating());
        }
        self.0.exposed_balances.get_or_try_init(pin.revision(), move || {
            let last = end
                .decremented()
                .ok_or_else(|| Error::NotFound("No published block".into()))?;
            let (mut count, mut supply) = (0, Sats::ZERO);
            let mut bins = ExposedBalanceBins::default();
            for bin in state.exposed_bins().ok_or_else(|| Error::updating())? {
                count += bin.count;
                supply += bin.supply;
                bins.min.push(Bitcoin::from(bin.min));
                bins.max.push(Bitcoin::from(bin.max));
                bins.count.push(bin.count);
                bins.supply.push(Bitcoin::from(bin.supply));
            }
            // A publication waits on the lock: the reads below are under the pin alone.
            drop(state);
            let hash = self.indexer().vecs().blocks.blockhash.collect_one(last).data()?;
            let timestamp = self
                .plugins()
                .mappings
                .timestamp
                .monotonic
                .collect_one(last)
                .data()?;
            Ok(RepresentationId::json(&ExposedBalances {
                height: last,
                hash,
                date: Date::from(timestamp),
                count,
                supply: Bitcoin::from(supply),
                bins,
            }))
        })
    }
}
