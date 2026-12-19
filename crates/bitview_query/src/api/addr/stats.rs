use bitview_plugin_addresses::FundedAddressData;
use bitview_primitives::{TxOutIndex, TypeIndex};
use bitview_types::{AddressChainStats, AddressStats};
use brk_types::{Address, Cents, Dollars, OutputType, Sats};
use vecdb::ReadableVec;

use super::parse_addr;
use crate::{Error, OptionData, Query, Result};

impl Query {
    pub fn addr(&self, addr: Address) -> Result<AddressStats> {
        let bytes = parse_addr(&addr)?;
        // The mempool first (it never leads the chain), then the address state, published with the
        // lengths under this lock, then the pin: the state and the pin are of one publication, and
        // a mempool behind it is read as the pin sees it (`with_pending`).
        let mempool = self.mempool();
        let state = self
            .plugins()
            .addresses
            .read_state()
            .ok_or_else(|| Error::updating())?;
        let pin = self.pin_safe_lengths()?;
        // Only a rollback, a failed write or a long catch-up leaves it at another length.
        if state.written() != Some(pin.lengths().height) {
            return Err(Error::updating());
        }
        let (type_index, data, funded) = match self.find_addr_bytes(&bytes, &pin)? {
            Some((output_type, index)) => {
                let (mut data, mut funded) = state.addr_data(output_type, index)?;
                // The genesis output, which the address's record and every supply leave out as
                // Bitcoin Core does, counted as its address's as explorers (Esplora) count it and
                // as its UTXOs list it; at no price, so no realized cap.
                if let Some(value) = self.genesis_output_of(output_type, index)? {
                    data.receive_outputs(value, Cents::ZERO, 1);
                    funded = true;
                }
                (Some(index), data, funded)
            }
            // Never confirmed: zeroed counters, as Esplora answers.
            None => Default::default(),
        };
        drop(state);
        let mempool_stats = self.with_pending(mempool.as_deref(), &pin, |mempool, view| {
            mempool.addr_stats(&bytes, view)
        })?;
        let chain_stats = addr_chain_stats(type_index, &data, funded);
        let balance = pending_balance(
            chain_stats.balance,
            mempool_stats.funded_txo_sum,
            mempool_stats.spent_txo_sum,
        )?;
        Ok(AddressStats {
            address: addr,
            address_type: OutputType::from(&bytes),
            chain_stats,
            mempool_stats,
            balance,
        })
    }
}

impl Query {
    /// The genesis output's value, when it pays this address: the chain's first output, as the
    /// indexer stored it (its key differs by network, and on testnet4 it is no address).
    fn genesis_output_of(
        &self,
        output_type: OutputType,
        type_index: TypeIndex,
    ) -> Result<Option<Sats>> {
        if type_index != TypeIndex::new(0) {
            return Ok(None);
        }
        // The chain's first output is index 0 of its type, so its type alone says whether it
        // pays this address.
        let outputs = &self.indexer().vecs().outputs;
        let first = TxOutIndex::ZERO;
        if outputs.output_type.collect_one(first).data()? != output_type {
            return Ok(None);
        }
        Ok(Some(outputs.value.collect_one(first).data()?))
    }
}

fn addr_chain_stats(
    type_index: Option<TypeIndex>,
    addr_data: &FundedAddressData,
    is_funded: bool,
) -> AddressChainStats {
    let balance = addr_data.balance();
    let realized_price = bitview_vecs::first_price_height().map(|_| {
        if is_funded && !balance.is_zero() {
            addr_data
                .realized_cap_raw()
                .realized_price(balance)
                .to_dollars()
        } else {
            Dollars::ZERO
        }
    });

    AddressChainStats {
        balance,
        type_index,
        funded_txo_count: addr_data.funded_txo_count,
        funded_txo_sum: addr_data.received,
        spent_txo_count: addr_data.spent_txo_count,
        spent_txo_sum: addr_data.sent,
        tx_count: addr_data.tx_count,
        realized_price,
    }
}

fn pending_balance(chain: Sats, pending_received: Sats, pending_sent: Sats) -> Result<Sats> {
    // Pending stats are read as the pin sees them; reject inconsistent totals.
    u64::from(chain)
        .checked_add(pending_received.into())
        .and_then(|value| value.checked_sub(pending_sent.into()))
        .map(Sats::from)
        .ok_or_else(|| Error::updating())
}
