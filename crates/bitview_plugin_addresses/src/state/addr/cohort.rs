use bitview_cohort::{AmountRange, AmountRangeId};
use bitview_primitives::SupplyState;
use crate::addr::FundedAddressData;
use brk_types::{Cents, CentsSats, Sats};

use bitview_cohort::AddressTypeId;

use super::super::{AddrMove, AddrPlace, BalanceTables, CohortState, MinimalRealizedState};

/// Mutable state for one address balance cohort.
#[derive(Default)]
pub struct AddrCohortState {
    pub addr_count: u64,
    pub inner: CohortState<MinimalRealizedState, ()>,
    /// The band's exposed addresses and the bitcoin they hold.
    pub exposed_count: u64,
    pub exposed_supply: Sats,
}

impl AddrCohortState {
    fn apply(&mut self, change: Change) {
        match change {
            Change::Add {
                supply,
                cap,
                exposed,
            } => {
                self.addr_count += 1;
                self.inner.increment_addr(&supply, cap);
                if exposed {
                    self.expose(supply.value);
                }
            }
            Change::Subtract {
                supply,
                cap,
                exposed,
            } => {
                debug_assert!(
                    self.addr_count > 0
                        && self.inner.supply.utxo_count >= supply.utxo_count
                        && self.inner.supply.value >= supply.value,
                    "address not tracked in this cohort: addr_count={}, supply={}, removed={supply}",
                    self.addr_count,
                    self.inner.supply
                );
                self.addr_count -= 1;
                self.inner.decrement_addr(&supply, cap);
                if exposed {
                    self.exposed_count -= 1;
                    self.exposed_supply -= supply.value;
                }
            }
            Change::Receive {
                supply,
                cap,
                exposed,
            } => {
                self.inner.increment_addr(&supply, cap);
                if exposed {
                    self.exposed_supply += supply.value;
                }
            }
            Change::Send {
                value,
                current_price,
                prev_ps,
                exposed,
            } => {
                self.inner.send_addr(
                    &SupplyState {
                        utxo_count: 1,
                        value,
                    },
                    current_price,
                    prev_ps,
                );
                if exposed {
                    self.exposed_supply -= value;
                }
            }
            Change::Expose { value } => self.expose(value),
        }
    }

    #[inline]
    fn expose(&mut self, value: Sats) {
        self.exposed_count += 1;
        self.exposed_supply += value;
    }
}

/// `exposed`: whether the band counts the address among its exposed ones at the change.
#[derive(Clone, Copy)]
enum Change {
    Add {
        supply: SupplyState,
        cap: CentsSats,
        exposed: bool,
    },
    Subtract {
        supply: SupplyState,
        cap: CentsSats,
        exposed: bool,
    },
    Receive {
        supply: SupplyState,
        cap: CentsSats,
        exposed: bool,
    },
    Send {
        value: Sats,
        current_price: Cents,
        prev_ps: CentsSats,
        exposed: bool,
    },
    /// A spend exposed an address the band holds, with `value` left.
    Expose { value: Sats },
}

/// One shard's cohort changes in one block, in order, and its funded addresses' moves in the
/// balance tables.
/// Shards are processed apart and their logs applied to the shared cohorts afterwards: cohort
/// state only sums, and each address's own changes keep their order.
#[derive(Default)]
pub struct CohortLog {
    changes: Vec<(AmountRangeId, Change)>,
    moves: Vec<AddrMove>,
}

impl CohortLog {
    pub fn with_capacity(changes: usize) -> Self {
        Self {
            changes: Vec::with_capacity(changes),
            moves: Vec::new(),
        }
    }

    /// A funded address's place before and after a change, none on a side where it isn't funded.
    #[inline]
    pub fn moved(&mut self, from: Option<AddrPlace>, to: Option<AddrPlace>) {
        if from != to {
            self.moves.push(AddrMove { from, to });
        }
    }

    pub fn add(&mut self, bucket: AmountRangeId, addr_data: &FundedAddressData, exposed: bool) {
        self.changes.push((
            bucket,
            Change::Add {
                supply: SupplyState::from(addr_data),
                cap: addr_data.realized_cap_raw(),
                exposed,
            },
        ));
    }

    pub fn subtract(
        &mut self,
        bucket: AmountRangeId,
        addr_data: &FundedAddressData,
        exposed: bool,
    ) {
        self.changes.push((
            bucket,
            Change::Subtract {
                supply: SupplyState::from(addr_data),
                cap: addr_data.realized_cap_raw(),
                exposed,
            },
        ));
    }

    pub fn receive_outputs(
        &mut self,
        bucket: AmountRangeId,
        addr_data: &mut FundedAddressData,
        value: Sats,
        price: Cents,
        output_count: u32,
        exposed: bool,
    ) {
        let cap = addr_data.receive_outputs(value, price, output_count);
        self.changes.push((
            bucket,
            Change::Receive {
                supply: SupplyState {
                    utxo_count: u64::from(output_count),
                    value,
                },
                cap,
                exposed,
            },
        ));
    }

    pub fn send(
        &mut self,
        bucket: AmountRangeId,
        addr_data: &mut FundedAddressData,
        value: Sats,
        current_price: Cents,
        prev_price: Cents,
        exposed: bool,
    ) {
        let prev_ps = addr_data.send(value, prev_price);
        self.changes.push((
            bucket,
            Change::Send {
                value,
                current_price,
                prev_ps,
                exposed,
            },
        ));
    }

    pub fn expose(&mut self, bucket: AmountRangeId, value: Sats) {
        self.changes.push((bucket, Change::Expose { value }));
    }

    pub fn apply_to(
        &self,
        cohorts: &mut AmountRange<AddrCohortState>,
        tables: &mut BalanceTables,
        address_type: AddressTypeId,
    ) {
        for &(bucket, change) in &self.changes {
            bucket.select_mut(cohorts).apply(change);
        }
        for &address_move in &self.moves {
            tables.moved(address_type, address_move);
        }
    }
}
