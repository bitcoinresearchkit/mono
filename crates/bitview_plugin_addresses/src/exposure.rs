use bitview_distribution::families::CumulativeValue;
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_types::{Cents, Version};
use vecdb::{Rw, StorageMode};

use crate::addr::{ImportContext, MemberState};

/// The exposed supply's flows: every address type together alone, under the root's `exposed`.
/// P2A, no address type, is not in them.
#[derive(Traversable)]
pub struct Exposure<M: StorageMode = Rw> {
    /// Bitcoin paid in each block to addresses already exposed when paid: every pay-to-key and
    /// Taproot output, and outputs to a hashed address that has spent. The two coinbase outputs
    /// BIP30 duplicates overwrote at heights 91,842 and 91,880 leave as a negative inflow, netted
    /// within their blocks.
    #[traversable(
        wrap = "exposed",
        rename = "inflow",
        lead = "Exposed inflow: bitcoin paid to addresses already exposed."
    )]
    pub inflow: CumulativeValue<M>,
    /// Bitcoin left at hashed addresses by the spends that exposed them: what an address keeps
    /// after its first spending block's spends. Inflow plus revealed minus outflow is each
    /// block's change in the exposed supply.
    #[traversable(
        wrap = "exposed",
        rename = "revealed",
        lead = "Exposed revealed: bitcoin newly exposed, left at addresses by the spend that revealed their keys."
    )]
    pub revealed: CumulativeValue<M>,
    /// Bitcoin spent in each block from addresses exposed before the spend.
    #[traversable(
        wrap = "exposed",
        rename = "outflow",
        lead = "Exposed outflow: bitcoin spent from exposed addresses."
    )]
    pub outflow: CumulativeValue<M>,
}

impl Exposure {
    pub fn import(ctx: &ImportContext<'_>) -> Result<Self> {
        let version = ctx.version + Version::ONE;
        let flow = |name: &str| {
            CumulativeValue::import(ctx.db, name, version, ctx.mappings, ctx.windows)
        };
        Ok(Self {
            inflow: flow("exposed_address_inflow")?,
            revealed: flow("exposed_address_revealed")?,
            outflow: flow("exposed_address_outflow")?,
        })
    }

    /// `root` is every type's counters together (`AddrMetricsState::all`).
    #[inline(always)]
    pub fn push(&mut self, root: &MemberState, price: Cents) {
        let flows = &root.flows;
        for (vecs, value) in [
            (&mut self.inflow, flows.inflow),
            (&mut self.revealed, flows.revealed),
            (&mut self.outflow, flows.outflow),
        ] {
            vecs.push_block(value, value.value_at(price));
        }
    }
}
