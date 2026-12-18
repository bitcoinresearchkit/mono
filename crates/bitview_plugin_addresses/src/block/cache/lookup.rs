use bitview_primitives::TypeIndex;
use brk_types::{OutputType, TxIndex};
use rustc_hash::FxHashMap;

use crate::{
    addr::{AddrReceiveStatus, FundedAddressData, SourcedAddrData},
    block::{Received, TxIndexes},
};

/// The exposing transaction of an address no spend has exposed: after every other.
pub(crate) const NONE_YET: TxIndex = TxIndex::new(u32::MAX);

/// Batch-scoped exposure lookup shared by the incremental and bulk caches.
pub(crate) trait ExposedLookup {
    fn exposing_tx(&self, output_type: OutputType, type_index: TypeIndex) -> Option<TxIndex>;

    #[inline]
    fn was_exposed_before(
        &self,
        output_type: OutputType,
        type_index: TypeIndex,
        tx_index: TxIndex,
    ) -> bool {
        output_type.pubkey_exposed_at_funding()
            || output_type.pubkey_exposed_by_spending()
                && self
                    .exposing_tx(output_type, type_index)
                    .is_none_or(|exposing| exposing < tx_index)
    }

    #[inline]
    fn was_hidden_after(
        &self,
        output_type: OutputType,
        type_index: TypeIndex,
        tx_index: TxIndex,
    ) -> bool {
        output_type.pubkey_exposed_by_spending()
            && self
                .exposing_tx(output_type, type_index)
                .is_some_and(|exposing| exposing > tx_index)
    }
}

/// Per-lane mutable address store used by `process_shard`.
pub trait AddrStore {
    fn set_block_first_index(&mut self, first_addr_index: TypeIndex);

    fn still_hidden(&mut self, type_index: TypeIndex);

    fn exposed_by(&mut self, type_index: TypeIndex, tx_index: TxIndex);

    fn contains(&self, type_index: TypeIndex) -> bool;

    fn update_tx_counts(
        &mut self,
        outputs: &FxHashMap<TypeIndex, Received>,
        inputs: FxHashMap<TypeIndex, TxIndexes>,
    );

    fn finish_genesis(&mut self);

    fn with_receive<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData, AddrReceiveStatus) -> R,
    ) -> R;

    fn with_send<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData) -> R,
    ) -> R;
}

/// Cached address data of one output type.
pub struct AddrTypeLookup<'a> {
    addrs: &'a mut FxHashMap<TypeIndex, SourcedAddrData>,
    exposed_by: &'a mut FxHashMap<TypeIndex, TxIndex>,
}

impl<'a> AddrTypeLookup<'a> {
    pub fn new(
        addrs: &'a mut FxHashMap<TypeIndex, SourcedAddrData>,
        exposed_by: &'a mut FxHashMap<TypeIndex, TxIndex>,
    ) -> Self {
        Self { addrs, exposed_by }
    }

    fn add_tx_count(&mut self, type_index: TypeIndex, tx_count: u32) {
        self.addrs.entry(type_index).or_default().tx_count += tx_count;
    }
}

impl AddrStore for AddrTypeLookup<'_> {
    #[inline(always)]
    fn set_block_first_index(&mut self, _first_addr_index: TypeIndex) {}

    /// A payment found the address's key hidden.
    #[inline]
    fn still_hidden(&mut self, type_index: TypeIndex) {
        self.exposed_by.insert(type_index, NONE_YET);
    }

    /// The address first spent, in `tx_index`.
    #[inline]
    fn exposed_by(&mut self, type_index: TypeIndex, tx_index: TxIndex) {
        self.exposed_by.insert(type_index, tx_index);
    }

    fn contains(&self, type_index: TypeIndex) -> bool {
        self.addrs.contains_key(&type_index)
    }

    fn update_tx_counts(
        &mut self,
        outputs: &FxHashMap<TypeIndex, Received>,
        mut inputs: FxHashMap<TypeIndex, TxIndexes>,
    ) {
        for (&type_index, received) in outputs {
            let tx_count = match inputs.remove(&type_index) {
                Some(sent) => received.tx_indexes.union_len(&sent),
                None => received.tx_indexes.len(),
            };
            self.add_tx_count(type_index, tx_count);
        }
        for (type_index, tx_indexes) in inputs {
            self.add_tx_count(type_index, tx_indexes.len());
        }
    }

    #[inline(always)]
    fn finish_genesis(&mut self) {}

    /// [`Self::update_tx_counts`] has added every address the block pays.
    fn with_receive<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData, AddrReceiveStatus) -> R,
    ) -> R {
        let addr_data = self
            .addrs
            .get_mut(&type_index)
            .expect("Addr must exist for receive");
        let status = if addr_data.funded_txo_count == 0 {
            AddrReceiveStatus::New
        } else if addr_data.is_funded() {
            AddrReceiveStatus::Tracked
        } else {
            AddrReceiveStatus::WasEmpty
        };
        f(&mut addr_data.data, status)
    }

    #[inline]
    fn with_send<R>(
        &mut self,
        type_index: TypeIndex,
        f: impl FnOnce(&mut FundedAddressData) -> R,
    ) -> R {
        let addr_data = self
            .addrs
            .get_mut(&type_index)
            .expect("Addr must exist for send");
        f(&mut addr_data.data)
    }
}
