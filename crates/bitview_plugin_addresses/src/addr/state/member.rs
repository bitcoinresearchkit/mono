use crate::addr::FundedAddressData;
use brk_types::{OutputType, Sats};
use derive_more::AddAssign;

use super::{
    AddrPreState, AddrReceivePreState, AddrReceiveStatus, Calendar, YearSats, delta::ShardDelta,
};

/// Running counters for one address type; the root sums all types.
#[derive(Default, Clone, Copy, AddAssign)]
pub struct MemberState {
    pub funded: u64,
    pub empty: u64,
    pub supply: Sats,
    /// Per block: outputs the addresses received and inputs they spent.
    pub outputs: u64,
    pub inputs: u64,
    pub activity: BlockActivityCounts,
    pub reused: ReuseState,
    pub respent: ReuseState,
    pub exposed: ReuseState,
    /// Per block, published at the root alone.
    pub flows: ExposureFlows,
    /// The exposed supply by last-signed year.
    pub last_signed: YearSats<u64>,
}

/// Per-block activity counts, reset after every block.
#[derive(Default, Clone, Copy, AddAssign)]
pub struct BlockActivityCounts {
    pub reactivated: u32,
    pub sending: u32,
    pub receiving: u32,
    pub bidirectional: u32,
}

/// Addresses meeting a predicate: receive-based reuse, spend-based respending, or exposure.
#[derive(Default, Clone, Copy, AddAssign)]
pub struct ReuseState {
    pub funded: u64,
    pub total: u64,
    pub supply: Sats,
    /// Per block: outputs and inputs classified by the predicate, and active addresses meeting
    /// it.
    pub output_events: u64,
    pub input_events: u64,
    pub active: u64,
}

/// Per block, the exposed supply's moves: `inflow + revealed - outflow` is its change.
#[derive(Default, Clone, Copy, AddAssign)]
pub struct ExposureFlows {
    /// Paid to addresses already exposed; a forgotten BIP30 output takes its value back out.
    pub inflow: Sats,
    /// Left at hashed addresses by the spends that exposed them.
    pub revealed: Sats,
    /// Spent from addresses exposed before the spend.
    pub outflow: Sats,
    /// The change in the exposed supply of addresses that never spent, by first-funding year.
    pub never_spent: YearSats<i64>,
}

impl MemberState {
    #[inline]
    pub fn reset_per_block(&mut self) {
        self.outputs = 0;
        self.inputs = 0;
        self.activity = BlockActivityCounts::default();
        self.reused.reset_per_block();
        self.respent.reset_per_block();
        self.exposed.reset_per_block();
        self.flows = ExposureFlows::default();
    }

    #[inline]
    pub fn on_receive_applied(
        &mut self,
        output_type: OutputType,
        status: AddrReceiveStatus,
        addr_data: &FundedAddressData,
        pre: &AddrReceivePreState,
        output_count: u32,
        calendar: &Calendar,
    ) {
        self.activity.receiving += 1;
        match status {
            AddrReceiveStatus::New => self.funded += 1,
            AddrReceiveStatus::WasEmpty => {
                self.activity.reactivated += 1;
                self.funded += 1;
                self.empty -= 1;
            }
            AddrReceiveStatus::Tracked => {}
        }
        self.reused
            .on_receive_as_reused(addr_data, pre, output_count);
        self.respent.on_receive_as_spend_predicate(
            pre.was_respent,
            pre,
            output_count,
            pre.respent_contribution,
            addr_data.respent_supply_contribution(),
        );
        // A receive changes no exposure: a pay-to-key or Taproot address is exposed from its first.
        let exposed = addr_data.exposed_supply_contribution(output_type);
        self.exposed.on_receive_as_spend_predicate(
            pre.was_pubkey_exposed,
            pre,
            output_count,
            pre.exposed_contribution,
            exposed,
        );
        if output_type.pubkey_exposed_at_funding() && matches!(status, AddrReceiveStatus::New) {
            self.exposed.total += 1;
        }
        if pre.was_pubkey_exposed {
            self.flows.inflow += exposed - pre.exposed_contribution;
        }
        self.move_last_signed(pre, addr_data, exposed, calendar);
    }

    /// A received output left the address without a spend, as if never received: the address
    /// stays funded, may no longer count as reused, and its supplies move.
    pub fn on_output_lost(
        &mut self,
        output_type: OutputType,
        addr_data: &FundedAddressData,
        pre: &AddrPreState,
        calendar: &Calendar,
    ) {
        debug_assert!(addr_data.is_funded());
        debug_assert!(
            addr_data.is_respent() == pre.was_respent
                && addr_data.is_pubkey_exposed(output_type) == pre.was_pubkey_exposed,
            "forgetting a receive changes no spend-side predicate"
        );
        // The forgotten output was the address's first: the next one, received this block,
        // was no reuse after all.
        if pre.was_reused && !addr_data.is_reused() {
            self.reused.funded -= 1;
            self.reused.total -= 1;
            self.reused.active -= 1;
            self.reused.output_events -= 1;
        }
        apply_supply_delta(
            &mut self.reused.supply,
            pre.reused_contribution,
            addr_data.reused_supply_contribution(),
        );
        apply_supply_delta(
            &mut self.respent.supply,
            pre.respent_contribution,
            addr_data.respent_supply_contribution(),
        );
        let exposed = addr_data.exposed_supply_contribution(output_type);
        apply_supply_delta(&mut self.exposed.supply, pre.exposed_contribution, exposed);
        // The address received in this block, so its inflow covers what leaves.
        self.flows.inflow -= pre.exposed_contribution - exposed;
        self.move_last_signed(pre, addr_data, exposed, calendar);
    }

    #[inline]
    #[allow(clippy::too_many_arguments)]
    pub fn on_send_applied(
        &mut self,
        output_type: OutputType,
        addr_data: &FundedAddressData,
        pre: &AddrPreState,
        is_first_encounter: bool,
        also_received: bool,
        will_be_empty: bool,
        calendar: &Calendar,
    ) {
        if is_first_encounter {
            self.activity.sending += 1;
            if also_received {
                self.activity.bidirectional += 1;
            }
        }
        if will_be_empty {
            self.funded -= 1;
            self.empty += 1;
        }
        self.reused.on_send_as_reused(
            addr_data,
            pre,
            is_first_encounter,
            also_received,
            will_be_empty,
        );
        let events = (is_first_encounter, also_received, will_be_empty);
        self.respent.on_send_as_spend_predicate(
            pre.was_respent,
            addr_data.is_respent(),
            events,
            pre.respent_contribution,
            addr_data.respent_supply_contribution(),
        );
        let exposed = addr_data.exposed_supply_contribution(output_type);
        self.exposed.on_send_as_spend_predicate(
            pre.was_pubkey_exposed,
            true,
            events,
            pre.exposed_contribution,
            exposed,
        );
        self.move_last_signed(pre, addr_data, exposed, calendar);
    }

    /// One address's consecutive spends in a block, from `before` (its exposed contribution, and
    /// whether exposed) to `after`: an address exposed before them sends its spends out, one
    /// exposed by them leaves what it holds after them newly exposed.
    #[inline]
    pub fn on_send_group(&mut self, was_exposed: bool, before: Sats, after: Sats) {
        if was_exposed {
            self.flows.outflow += before - after;
        } else {
            self.flows.revealed += after;
        }
    }

    /// Moves the address's exposed contribution from the year it last signed before the event to
    /// the year it last signed after, and adds it to those years' never-spent change while the
    /// address never spent (its last-signed height is then its first funding).
    #[inline]
    fn move_last_signed(
        &mut self,
        pre: &AddrPreState,
        addr_data: &FundedAddressData,
        exposed: Sats,
        calendar: &Calendar,
    ) {
        if pre.exposed_contribution != Sats::ZERO {
            let year = calendar.year_of(pre.last_signed);
            let value = u64::from(pre.exposed_contribution);
            self.last_signed.subtract(year, value);
            if !pre.had_spent {
                self.flows.never_spent.subtract(year, value.cast_signed());
            }
        }
        if exposed != Sats::ZERO {
            let year = calendar.year_of(addr_data.last_signed);
            let value = u64::from(exposed);
            self.last_signed.add(year, value);
            if !addr_data.has_spent() {
                self.flows.never_spent.add(year, value.cast_signed());
            }
        }
    }
}

impl BlockActivityCounts {
    #[inline(always)]
    pub fn active(&self) -> u32 {
        debug_assert!(self.bidirectional <= self.sending.min(self.receiving));
        self.sending + self.receiving - self.bidirectional
    }
}

impl ReuseState {
    #[inline]
    fn reset_per_block(&mut self) {
        self.output_events = 0;
        self.input_events = 0;
        self.active = 0;
    }

    #[inline]
    fn on_receive_as_reused(
        &mut self,
        addr_data: &FundedAddressData,
        pre: &AddrReceivePreState,
        output_count: u32,
    ) {
        let is_now_reused = addr_data.is_reused();
        if is_now_reused && !pre.was_reused {
            self.total += 1;
            self.funded += 1;
        } else if pre.was_reused && !pre.was_funded {
            self.funded += 1;
        }

        let skip_first = u32::from(pre.prev_funded_txo_count == 0);
        self.output_events += u64::from(output_count - skip_first);
        if is_now_reused {
            self.active += 1;
        }
        apply_supply_delta(
            &mut self.supply,
            pre.reused_contribution,
            addr_data.reused_supply_contribution(),
        );
    }

    /// A receive for a predicate a receive never changes (respent, exposed): `met` before and
    /// after, the address's contribution `before` and `after` it.
    #[inline]
    fn on_receive_as_spend_predicate(
        &mut self,
        met: bool,
        pre: &AddrReceivePreState,
        output_count: u32,
        before: Sats,
        after: Sats,
    ) {
        if met {
            if !pre.was_funded {
                self.funded += 1;
            }
            self.output_events += u64::from(output_count);
            self.active += 1;
        }
        apply_supply_delta(&mut self.supply, before, after);
    }

    #[inline]
    fn on_send_as_reused(
        &mut self,
        addr_data: &FundedAddressData,
        pre: &AddrPreState,
        is_first_encounter: bool,
        also_received: bool,
        will_be_empty: bool,
    ) {
        if pre.was_reused {
            self.input_events += 1;
        }
        if is_first_encounter && pre.was_reused && !also_received {
            self.active += 1;
        }
        if will_be_empty && pre.was_reused {
            self.funded -= 1;
        }
        apply_supply_delta(
            &mut self.supply,
            pre.reused_contribution,
            addr_data.reused_supply_contribution(),
        );
    }

    /// A spend for a predicate only spends start (respent; exposed for hashed types): met
    /// `was` before, `is_now` after; `events` are (first encounter in the block, also received
    /// in it, emptied by this spend).
    #[inline]
    fn on_send_as_spend_predicate(
        &mut self,
        was: bool,
        is_now: bool,
        (is_first_encounter, also_received, will_be_empty): (bool, bool, bool),
        before: Sats,
        after: Sats,
    ) {
        if was {
            self.input_events += 1;
        }
        let started = is_now && !was;
        if started {
            self.total += 1;
            if !will_be_empty {
                self.funded += 1;
            }
        }
        if (is_first_encounter && was && !also_received) || started {
            self.active += 1;
        }
        if will_be_empty && was {
            self.funded -= 1;
        }
        apply_supply_delta(&mut self.supply, before, after);
    }
}

/// Apply a signed `after - before` change to an unsigned supply.
#[inline]
fn apply_supply_delta(slot: &mut Sats, before: Sats, after: Sats) {
    if after >= before {
        *slot += after - before;
    } else {
        *slot -= before - after;
    }
}

/// `ShardDelta` field by field. Every field is named in the pattern, so one added to the struct
/// and not listed here fails to compile, where a forgotten line would leave its counter still.
macro_rules! shard_delta {
    ($name:ident { $($field:ident),+ $(,)? }) => {
        impl ShardDelta for $name {
            #[inline]
            fn add_delta(&mut self, shard: Self, base: Self) {
                let Self { $($field),+ } = self;
                $($field.add_delta(shard.$field, base.$field);)+
            }
        }
    };
}

shard_delta!(MemberState {
    funded, empty, supply, outputs, inputs, activity, reused, respent, exposed, flows, last_signed
});
shard_delta!(BlockActivityCounts { reactivated, sending, receiving, bidirectional });
shard_delta!(ReuseState { funded, total, supply, output_events, input_events, active });
shard_delta!(ExposureFlows { inflow, revealed, outflow, never_spent });
