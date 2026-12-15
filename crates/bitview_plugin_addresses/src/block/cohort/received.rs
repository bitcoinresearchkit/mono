use bitview_cohort::AmountRangeId;
use bitview_primitives::TypeIndex;
use brk_types::{Cents, OutputType};
use rustc_hash::FxHashMap;

use crate::{
    addr::{AddrReceivePreState, AddrReceiveStatus, Calendar, MemberState},
    block::Received,
    state::{AddrPlace, CohortLog},
};

use super::super::cache::AddrTypeLookup;

/// Apply one shard's received outputs for a block.
pub fn process_received(
    received: FxHashMap<TypeIndex, Received>,
    cohorts: &mut CohortLog,
    lookup: &mut AddrTypeLookup<'_>,
    price: Cents,
    output_type: OutputType,
    mut metrics: Option<&mut MemberState>,
    calendar: &Calendar,
) {
    for (type_index, recv) in received {
        let (addr_data, status) = lookup.for_receive(type_index);
        let pre = AddrReceivePreState::capture(addr_data, output_type);
        // A receive changes no exposure: the block's spends, applied after, do.
        let exposed = pre.was_pubkey_exposed;

        if matches!(status, AddrReceiveStatus::New | AddrReceiveStatus::WasEmpty) {
            addr_data.receive_outputs(recv.total_value, price, recv.output_count);
            // Here, not in the record's conversion from empty: an emptied address may still sit in
            // the cache as a funded record, and the height must not depend on when it flushed.
            addr_data.last_signed = calendar.height;
            cohorts.add(AmountRangeId::from(recv.total_value), addr_data, exposed);
        } else {
            let prev_balance = addr_data.balance();
            let new_balance = prev_balance + recv.total_value;
            let prev_bucket = AmountRangeId::from(prev_balance);
            let new_bucket = AmountRangeId::from(new_balance);

            if prev_bucket != new_bucket {
                cohorts.subtract(prev_bucket, addr_data, exposed);
                addr_data.receive_outputs(recv.total_value, price, recv.output_count);
                cohorts.add(new_bucket, addr_data, exposed);
            } else {
                cohorts.receive_outputs(
                    new_bucket,
                    addr_data,
                    recv.total_value,
                    price,
                    recv.output_count,
                    exposed,
                );
            }
        }

        if let Some(metrics) = metrics.as_deref_mut() {
            metrics.supply += recv.total_value;
            metrics.outputs += u64::from(recv.output_count);
            // What the address's first spending transaction and later ones pay it arrives with its
            // key shown, that spend's change among it.
            if !exposed {
                metrics.exposed.output_events += u64::from(recv.after_spend_count);
                metrics.flows.inflow += recv.after_spend_value;
            }
            metrics.on_receive_applied(
                output_type,
                status,
                addr_data,
                &pre,
                recv.output_count,
                calendar,
            );
        }
        cohorts.moved(
            pre.was_funded.then(|| pre.place(calendar)),
            Some(AddrPlace::of(addr_data, output_type, calendar)),
        );
        if !exposed {
            lookup.still_hidden(type_index);
        }
    }
}
