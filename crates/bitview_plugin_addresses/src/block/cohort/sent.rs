use bitview_cohort::AmountRangeId;
use bitview_primitives::TypeIndex;
use brk_types::{Cents, CentsSats, OutputType, Sats, TxIndex};

use super::{super::cache::AddrStore, transfer_address_cache::TransferAddressCache};
use crate::{
    addr::{AddrPreState, Calendar, MemberState},
    state::{AddrPlace, CohortLog},
};

/// Apply one shard's spends for a block, in input order.
#[allow(clippy::too_many_arguments)]
pub fn process_sent(
    spends: &[(TypeIndex, TxIndex, Sats, Cents)],
    cohorts: &mut CohortLog,
    lookup: &mut impl AddrStore,
    current_price: Cents,
    output_type: OutputType,
    mut metrics: Option<&mut MemberState>,
    addresses: &mut TransferAddressCache,
    calendar: &Calendar,
) {
    for group in spends.chunk_by(|a, b| a.0 == b.0) {
        let type_index = group[0].0;
        let (mut is_first_encounter, also_received) = addresses.observe_send(type_index);
        let was_exposed = lookup.with_send(type_index, |addr_data| {
            let was_exposed = addr_data.is_pubkey_exposed(output_type);
            for &(_, _, value, prev_price) in group {
                debug_assert!(addr_data.is_funded());
                let pre = AddrPreState::capture(addr_data, output_type);
                let prev_balance = addr_data.balance();
                let will_be_empty = addr_data.utxo_count() == 1;
                let prev_bucket = AmountRangeId::from(prev_balance);
                cohorts.send(
                    prev_bucket,
                    addr_data,
                    value,
                    current_price,
                    prev_price,
                    pre.was_pubkey_exposed,
                );
                addr_data.last_signed = calendar.height;
                let new_bucket = AmountRangeId::from(addr_data.balance());
                let crossing_boundary = prev_bucket != new_bucket;
                if let Some(metrics) = metrics.as_deref_mut() {
                    metrics.supply -= value;
                    metrics.inputs += 1;
                    metrics.on_send_applied(
                        output_type,
                        addr_data,
                        &pre,
                        is_first_encounter,
                        also_received,
                        will_be_empty,
                        calendar,
                    );
                }
                cohorts.moved(
                    Some(pre.place(calendar)),
                    addr_data.is_funded().then(|| AddrPlace::of(addr_data, output_type, calendar)),
                );
                is_first_encounter = false;
                // A spend exposes its address: the band counts what it keeps, unless it leaves.
                if !pre.was_pubkey_exposed && !will_be_empty {
                    cohorts.expose(prev_bucket, addr_data.balance());
                }
                if will_be_empty || crossing_boundary {
                    cohorts.subtract(
                        prev_bucket,
                        addr_data,
                        pre.was_pubkey_exposed || !will_be_empty,
                    );
                }
                if will_be_empty {
                    // Exact cost basis: an emptied address matches its stored empty form.
                    debug_assert_eq!(addr_data.realized_cap_raw(), CentsSats::ZERO);
                } else if crossing_boundary {
                    cohorts.add(new_bucket, addr_data, true);
                }
            }
            was_exposed
        });
        if !was_exposed {
            lookup.exposed_by(type_index, group[0].1);
        }
    }
}

/// Removes an output that left the set without a spend (a BIP30-overwritten coinbase): the
/// address holds as if it never received it, with no activity, volume or realized profit and
/// loss.
#[allow(clippy::too_many_arguments)]
pub fn process_lost(
    type_index: TypeIndex,
    value: Sats,
    creation_price: Cents,
    cohorts: &mut CohortLog,
    lookup: &mut impl AddrStore,
    output_type: OutputType,
    metrics: Option<&mut MemberState>,
    calendar: &Calendar,
) {
    lookup.with_send(type_index, |addr_data| {
        debug_assert!(
            addr_data.utxo_count() > 1,
            "the overwritten output's address also holds the overwriting one"
        );
        let pre = AddrPreState::capture(addr_data, output_type);
        let prev_bucket = AmountRangeId::from(addr_data.balance());
        cohorts.subtract(prev_bucket, addr_data, pre.was_pubkey_exposed);
        addr_data.forget_output(value, creation_price);
        cohorts.add(
            AmountRangeId::from(addr_data.balance()),
            addr_data,
            pre.was_pubkey_exposed,
        );
        cohorts.moved(
            Some(pre.place(calendar)),
            Some(AddrPlace::of(addr_data, output_type, calendar)),
        );
        if let Some(metrics) = metrics {
            metrics.supply -= value;
            metrics.on_output_lost(output_type, addr_data, &pre, calendar);
        }
    });
}
