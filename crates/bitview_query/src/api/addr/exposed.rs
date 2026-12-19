use std::sync::Arc;

use bitcoin::{
    hashes::{Hash, hash160},
    secp256k1,
};
use bitview_primitives::{AddrHash, Lengths};
use bitview_types::{AddressExposed, ExposedBy};
use brk_types::{Address, AddressBytes, BlockHash, Height, OutputType, P2PKHBytes, P2WPKHBytes};
use vecdb::ReadableVec;

use bitview_plugin_indexer::SafeLengths;

use super::parse_addr;
use crate::{Error, Query, Result};

impl Query {
    /// Whether the address's public key is on the chain or in the mempool, and the first reason:
    /// its type, a confirmed spend, a pending spend, then the same key under another address.
    pub fn addr_exposed(&self, addr: Address) -> Result<AddressExposed> {
        let bytes = parse_addr(&addr)?;
        let output_type = OutputType::from(&bytes);
        if output_type.pubkey_exposed_at_funding() {
            return Ok(AddressExposed::by(ExposedBy::Type));
        }
        if !output_type.pubkey_exposed_by_spending() {
            return Ok(AddressExposed::HIDDEN);
        }
        let sibling = sibling_of(&bytes);

        // The mempool first, then the address state with the pin: as `Query::addr` reads them.
        let mempool = self.mempool();
        let state = self
            .plugins()
            .addresses
            .read_state()
            .ok_or_else(|| Error::updating())?;
        let pin = self.pin_safe_lengths()?;
        if state.written() != Some(pin.lengths().height) {
            return Err(Error::updating());
        }
        let spent = |bytes: &AddressBytes| -> Result<bool> {
            let Some((output_type, index)) = self.find_addr_bytes(bytes, &pin)? else {
                return Ok(false);
            };
            Ok(state.addr_data(output_type, index)?.0.is_pubkey_exposed(output_type))
        };
        let confirmed = spent(&bytes)?;
        let sibling_confirmed = match &sibling {
            Some(sibling) if !confirmed => spent(sibling)?,
            _ => false,
        };
        drop(state);
        if confirmed {
            return Ok(AddressExposed::by(ExposedBy::Spent));
        }

        let (pending, sibling_pending) = self.with_pending(mempool.as_deref(), &pin, |mempool, view| {
            let spends = |bytes: &AddressBytes| -> brk_error::Result<bool> {
                Ok(mempool.addr_stats(bytes, view)?.spent_txo_count > 0)
            };
            Ok((
                spends(&bytes)?,
                match &sibling {
                    Some(sibling) => spends(sibling)?,
                    None => false,
                },
            ))
        })?;
        if pending {
            return Ok(AddressExposed::by(ExposedBy::Pending));
        }
        // The pay-to-key set holds each key's `p2pkh` form: the address itself or its sibling.
        let p2pkh = match &bytes {
            AddressBytes::P2PKH(_) => Some(&bytes),
            _ => sibling.as_ref(),
        };
        if let Some(p2pkh) = p2pkh
            && (sibling_confirmed
                || sibling_pending
                || self.p2pk_keys(&pin)?.hashes.binary_search(&*AddrHash::from(p2pkh)).is_ok())
        {
            return Ok(AddressExposed::by(ExposedBy::Sibling));
        }
        Ok(AddressExposed::HIDDEN)
    }
}

/// The address of the other kind that shares this one's 20 bytes: a `p2pkh` address's `p2wpkh`
/// and back. `None` for the other kinds.
fn sibling_of(bytes: &AddressBytes) -> Option<AddressBytes> {
    match bytes {
        AddressBytes::P2PKH(hash) => Some(P2WPKHBytes::from(&hash[..]).into()),
        AddressBytes::P2WPKH(hash) => Some(P2PKHBytes::from(&hash[..]).into()),
        _ => None,
    }
}

/// The public keys the chain shows in pay-to-key outputs, as the `AddrHash` of each key's `p2pkh`
/// address, and the publication they cover.
pub(crate) struct P2pkKeys {
    /// Sorted and unique, each key in both its forms ([`key_hashes`]). A `p2pkh` or `p2wpkh`
    /// address whose `p2pkh` form has one of these hashes is of a key the chain shows.
    hashes: Arc<[u64]>,
    covered: Lengths,
    /// The last block `covered` holds, to tell a reorg from growth.
    tip: BlockHash,
}

impl P2pkKeys {
    /// Whether the chain still has this entry's last block (`hash_at` reads its blocks). Every
    /// reorg since, however deep, changes the block at `covered`'s tip.
    fn is_on_chain(&self, hash_at: impl Fn(Height) -> Option<BlockHash>) -> bool {
        self.covered
            .last_height()
            .is_none_or(|height| hash_at(height) == Some(self.tip))
    }

    /// Whether the rows `covered` counts are a prefix of the chain at `height`.
    fn is_prefix_of(&self, height: Height, hash_at: impl Fn(Height) -> Option<BlockHash>) -> bool {
        self.covered.height <= height && self.is_on_chain(hash_at)
    }

    /// Whether this entry's keys are exactly the pin's: no pay-to-key address between the two,
    /// and both on the chain `hash_at` reads, the pin the earlier or the later.
    fn is_set_of(&self, pin: &SafeLengths, hash_at: impl Fn(Height) -> Option<BlockHash>) -> bool {
        let lengths = pin.lengths();
        [OutputType::P2PK33, OutputType::P2PK65]
            .into_iter()
            .all(|output_type| self.covered.to_type_index(output_type) == lengths.to_type_index(output_type))
            && lengths
                .last_height()
                .is_none_or(|height| hash_at(height) == Some(pin.tip()))
            && self.is_on_chain(hash_at)
    }
}

impl Query {
    /// The keys of the pin's pay-to-key addresses. A new publication hashes only the addresses
    /// past the ones the last entry covered (a block adds a few, 217,587 in 17 years) and merges
    /// them in. A reorg starts over under the cache's lock; so does a pin older than the entry
    /// before the latest, outside the lock, unless that entry holds the same keys. The daemon
    /// builds the first entry before it serves ([`Self::warm_p2pk_keys`]).
    fn p2pk_keys(&self, pin: &SafeLengths) -> Result<Arc<P2pkKeys>> {
        self.0
            .p2pk_keys
            .get_or_try_update(pin.revision(), |previous| self.extend_p2pk_keys(pin, previous))
    }

    /// Builds the keys of the published chain, so no request does the first build.
    /// Returns the number of hashes.
    pub fn warm_p2pk_keys(&self) -> Result<usize> {
        Ok(self.p2pk_keys(&self.indexer().pin())?.hashes.len())
    }

    /// `previous` for the pin when it holds the same keys, else extended to `pin`, or built whole
    /// when it isn't a prefix of the pin's chain.
    fn extend_p2pk_keys(
        &self,
        pin: &SafeLengths,
        previous: Option<&Arc<P2pkKeys>>,
    ) -> Result<Arc<P2pkKeys>> {
        let lengths = pin.lengths();
        let blockhash = &self.indexer().vecs().blocks.blockhash;
        let hash_at = |height: Height| blockhash.collect_one(height);
        let entry = |hashes| {
            Arc::new(P2pkKeys {
                hashes,
                covered: lengths,
                tip: pin.tip(),
            })
        };
        if let Some(keys) = previous.filter(|keys| keys.is_set_of(pin, hash_at)) {
            return Ok(entry(Arc::clone(&keys.hashes)));
        }
        let base = previous.filter(|keys| keys.is_prefix_of(lengths.height, hash_at));
        let covered = base.map_or_else(Lengths::default, |keys| keys.covered);
        let addrs = &self.indexer().vecs().addrs;
        let from = |output_type| usize::from(covered.to_type_index(output_type));
        let to = |output_type| usize::from(lengths.to_type_index(output_type));
        let mut fresh = Vec::with_capacity(
            2 * (to(OutputType::P2PK33) - from(OutputType::P2PK33) + to(OutputType::P2PK65)
                - from(OutputType::P2PK65)),
        );
        let mut push = |key: &[u8]| key_hashes(key, |hash| fresh.push(hash));
        addrs.p2pk33.bytes.for_each_range_at(
            from(OutputType::P2PK33),
            to(OutputType::P2PK33),
            |key| push(&key[..]),
        );
        addrs.p2pk65.bytes.for_each_range_at(
            from(OutputType::P2PK65),
            to(OutputType::P2PK65),
            |key| push(&key[..]),
        );
        Ok(entry(merged(base.map(|keys| &keys.hashes), fresh)))
    }
}

/// The `AddrHash` of each `p2pkh` address the key stored in a pay-to-key output can have: the key
/// compressed and uncompressed. A key that is not a point on the curve (a 65-byte `0x04` push
/// needs no valid `y`) is nobody's key and shows nothing.
fn key_hashes(key: &[u8], mut push: impl FnMut(u64)) {
    let Ok(key) = secp256k1::PublicKey::from_slice(key) else {
        return;
    };
    for form in [&key.serialize()[..], &key.serialize_uncompressed()[..]] {
        let p2pkh = AddressBytes::from(P2PKHBytes::from(
            &hash160::Hash::hash(form).as_byte_array()[..],
        ));
        push(*AddrHash::from(&p2pkh));
    }
}

/// `base` with `fresh` added, sorted and unique; `base` itself when `fresh` holds nothing new.
fn merged(base: Option<&Arc<[u64]>>, mut fresh: Vec<u64>) -> Arc<[u64]> {
    fresh.sort_unstable();
    fresh.dedup();
    let Some(base) = base else {
        return fresh.into();
    };
    fresh.retain(|hash| base.binary_search(hash).is_err());
    if fresh.is_empty() {
        return Arc::clone(base);
    }
    // Two sorted runs, disjoint: the stable sort merges them in one pass.
    let mut all = Vec::with_capacity(base.len() + fresh.len());
    all.extend_from_slice(base);
    all.extend(fresh);
    all.sort();
    all.into()
}
