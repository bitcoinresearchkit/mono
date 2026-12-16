#![doc = include_str!("../README.md")]

mod addr;
mod balance;
mod block;
mod checkpoint;
mod compute;
mod dependencies;
mod exposure;
mod has;
mod import;
mod state;

pub use addr::{AddrStateRead, FundedAddressData};
pub use dependencies::Dependencies;
pub use has::HasAddresses;
pub use state::{BalanceTables, Breakdown};

use std::hint::black_box;

use bitview_cohort::{AddressType, AmountRangeId};
use bitview_distribution::metrics::{CapitalViews, SupplyViews};
use bitview_distribution::{RealizedCaps, StampedArray, replay::LiveState};
use bitview_plugin::{Plugin, PluginId, PluginStorage};
use bitview_primitives::{Count, TypeIndex};
use bitview_traversable::Traversable;
use bitview_vecs::{CachedSeries, PerBlockCumulativeRolling};
use brk_types::{OutputType, Sats, Version};
use rayon::prelude::*;
use vecdb::{Database, Rw, StorageMode};

use addr::{AddrStateVecs, AddressVecs};
use balance::Balances;
use compute::UnpublishedState;
use exposure::Exposure;
use state::AddrStates;

const STORAGE: PluginStorage = PluginStorage::new(PluginId::new("addresses"), Version::new(54));
pub const ID: PluginId = STORAGE.id();
const SAVED_CHECKPOINTS: u16 = 10;
const CAP_COUNT: usize = AmountRangeId::ALL.len();

/// P2A has address-state lookups through [`Self::read_state`] but no metrics cohort.
#[derive(Traversable, Plugin)]
#[plugin(storage = STORAGE, aliases = exposure::aliases)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    db: Database,
    live: M::WriteOnly<Option<LiveState<AddrStates>>>,
    unpublished_state: M::WriteOnly<Option<UnpublishedState>>,
    caps: M::WriteOnly<RealizedCaps<CAP_COUNT>>,
    /// The balance tables, saved with the caps.
    tables: M::WriteOnly<StampedArray<u64, { state::TABLE_VALUES }>>,
    #[traversable(flatten)]
    all: Box<AddressVecs<M>>,
    /// All addresses together. The genesis output, which Bitcoin Core leaves out of the UTXO set,
    /// is in no address.
    supply: SupplyViews,
    /// All addresses together.
    capital: CapitalViews,
    types: Box<AddressType<AddressVecs<M>>>,
    #[traversable(flatten)]
    exposure: Box<Exposure<M>>,
    balances: Box<Balances<M>>,
    /// Outputs paying an address that an input of the same transaction spends from: under
    /// `reused`, every address type's together.
    #[traversable(
        wrap = "reused/direct",
        rename = "output_count",
        client = "OutputCount",
        lead = "Direct address reuse: outputs paying back an address being spent."
    )]
    direct_reuse: PerBlockCumulativeRolling<Count, M>,
    /// Persistent per-address state: internal slots, read through [`Vecs::read_state`].
    #[traversable(hidden)]
    state: AddrStateVecs<M>,
}

impl<M: StorageMode> Vecs<M> {
    /// The exposed addresses' supply, in sats.
    pub fn exposed_address_supply(&self) -> &CachedSeries<Sats, M> {
        &self.all.exposed.supply.value.stored
    }

    /// The address state of the latest publication, under its lock: take it before pinning the
    /// lengths, and compare [`AddrStateRead::written`] with the pin's height. `None` while a
    /// catch-up's or a rollback's write holds the lock.
    pub fn read_state(&self) -> Option<AddrStateRead<'_, M>> {
        self.state.read()
    }
}

impl Vecs {
    /// Reads `addresses`' stored data, as the next update's loads will, keeping nothing. Skipped
    /// while a catch-up's or a rollback's write holds the state.
    pub fn warm(&self, addresses: &[(OutputType, TypeIndex)]) {
        let Some(state) = self.state.read() else {
            return;
        };
        addresses.par_iter().for_each(|&(addr_type, type_index)| {
            let _ = black_box(state.stored_addr_data(addr_type, type_index));
        });
    }
}
