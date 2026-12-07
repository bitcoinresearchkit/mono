use bitview_cohort::Vintage;
use bitview_distribution::families::{CumulativeValue, Supply};
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_types::{Cents, Sats, Version};
use vecdb::{ReadableVec, Rw, StorageMode};

use crate::{
    addr::{ImportContext, MemberState},
    block::Outflow,
};

/// The exposed supply's flows and its part at addresses that never spent, for every address type
/// together alone, under the root's `exposed`. P2A, no address type, is not in them.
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
    /// Bitcoin spent in each block from addresses exposed before the block.
    #[traversable(
        wrap = "exposed",
        rename = "outflow",
        lead = "Exposed outflow: bitcoin spent from exposed addresses."
    )]
    pub outflow: CumulativeValue<M>,
    /// The part of the exposed outflow paid to addresses whose public key isn't shown yet, which a
    /// quantum computer can't attack from the chain alone: hashed addresses (P2PKH, P2SH, P2WPKH,
    /// P2WSH) that had not spent, in the paying transaction included. Change sent to a new address
    /// counts. A transaction that also spends from other addresses counts for the exposed inputs'
    /// share of its inputs' value. The rest of the outflow went to exposed addresses, to outputs
    /// that are no hashed address, and to fees.
    #[traversable(
        wrap = "exposed",
        rename = "outflow_to_hidden_address",
        lead = "Exposed outflow to hidden addresses: bitcoin moved from exposed addresses to ones whose public key is still hidden."
    )]
    pub outflow_to_hidden: CumulativeValue<M>,
    /// The part of the bitcoin spent from pay-to-public-key outputs (`p2pk_transfer_volume`) paid to
    /// addresses whose public key isn't shown yet, which a quantum computer can't attack from the
    /// chain alone: hashed addresses (P2PKH, P2SH, P2WPKH, P2WSH) that had not spent, in the paying
    /// transaction included. Change sent to a new address counts. A transaction that also spends
    /// other outputs counts for the pay-to-public-key inputs' share of its inputs' value.
    #[traversable(
        wrap = "exposed",
        rename = "p2pk_outflow_to_hidden_address",
        lead = "Pay-to-public-key (P2PK) outflow to hidden addresses: bitcoin moved from pay-to-key outputs to addresses whose public key is still hidden."
    )]
    pub p2pk_outflow_to_hidden: CumulativeValue<M>,
    /// The exposed supply of addresses that never spent, by the calendar year of the address's
    /// first funding. Only pay-to-key and Taproot addresses can be in it: the other kinds are
    /// exposed only by spending. Never spent doesn't mean lost. Funding an address more keeps its
    /// year, and its first spend takes it out for good, even if it's funded again. Each year is
    /// the never-spent part of the exposed supply last signed in that year. Years are UTC calendar
    /// years of the block's monotonic time.
    #[traversable(
        wrap = "exposed",
        rename = "never_spent",
        lead = "Exposed bitcoin at addresses that never spent, first funded in"
    )]
    pub never_spent: Box<Vintage<Supply<M>>>,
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
            outflow_to_hidden: flow("exposed_address_outflow_to_hidden_address")?,
            p2pk_outflow_to_hidden: flow("p2pk_exposed_address_outflow_to_hidden_address")?,
            never_spent: Box::new(Vintage::try_from_fn(|id| {
                Supply::import(
                    ctx.db,
                    &format!(
                        "first_funded_{}_never_spent_exposed_address_supply",
                        2009 + id.index()
                    ),
                    version,
                    ctx.mappings,
                    ctx.spot,
                )
            })?),
        })
    }

    /// `root` is every type's counters together (`AddrMetricsState::all`), `supply_before` the
    /// exposed supply before the block. What the paid-in and spent coins leave unexplained of its
    /// change is what the block's first spends revealed.
    #[inline(always)]
    pub fn push(&mut self, root: &MemberState, supply_before: Sats, outflow: Outflow, price: Cents) {
        let flows = &root.flows;
        let revealed = root.exposed.supply + outflow.total - supply_before - flows.inflow;
        for (vecs, value) in [
            (&mut self.inflow, flows.inflow),
            (&mut self.revealed, revealed),
            (&mut self.outflow, outflow.total),
            (&mut self.outflow_to_hidden, outflow.to_hidden),
            (&mut self.p2pk_outflow_to_hidden, outflow.p2pk_to_hidden),
        ] {
            vecs.push_block(value, value.value_at(price));
        }
        for (year, &change) in self.never_spent.iter_mut().zip(&flows.never_spent.0) {
            let before = year.stored.collect_last().map_or(0, u64::from);
            year.push(Sats::from(before.strict_add_signed(change)));
        }
    }
}
