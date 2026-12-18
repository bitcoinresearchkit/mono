use crate::{ReadPin, check_bound};
use bitcoin::{
    MerkleBlock, Txid as BitcoinTxid,
    consensus::encode::serialize_hex,
    hashes::Hash,
    hex::DisplayHex,
};
use bitview_plugin_indexer::{OutputRange, SafeLengths};
use bitview_primitives::Lengths;
use bitview_types::{MerkleNode, MerkleProof};
use brk_types::{Height, Transaction, TxIndex, TxStatus, Txid, TxidPrefix, merkle_level};
use std::{iter::repeat_n, slice::from_ref};
use vecdb::{ReadableVec, VecIndex};

use crate::{Error, OptionData, Query, Result, read_sorted};

pub(crate) mod body;
pub mod confirmed;
pub mod info;
mod kind;
pub mod outspend;

pub use confirmed::ResolvedConfirmedTx;
pub use info::ResolvedTransaction;
pub use kind::{KIND_TXS_PER_REQUEST, ResolvedKindTxs};

impl Query {
    /// The txid at `index`, and whether its block lies below the reorg window.
    pub fn txid_by_index(&self, index: TxIndex) -> Result<(Txid, bool)> {
        let pin = self.pin_safe_lengths()?;
        let published = pin.lengths();
        check_bound(&pin, index, published.tx_index)?;
        let out_of_range = || Error::OutOfRange("Transaction index out of range".into());
        if index >= published.tx_index {
            return Err(out_of_range());
        }
        let txid = self
            .indexer()
            .vecs()
            .transactions
            .txid
            .collect_one(index)
            .ok_or_else(out_of_range)?;
        let height = self.confirmed_status_height_bounded(index, published)?;
        Ok((txid, published.is_settled(height)))
    }

    /// The transaction's status, and whether its block lies below the reorg window. A transaction
    /// not in the chain is unconfirmed, pending or unknown alike, as Esplora answers; past a
    /// lowered publication ([`Self::pool_answers`]), one the pool holds pending as the pin sees it.
    pub fn transaction_status(&self, txid: &Txid) -> Result<(TxStatus, bool)> {
        let (mempool, pin) = self.mempool_then_pin()?;
        let read = self.read_indexer_at(pin);
        match read.resolve_confirmed_position(txid) {
            Ok((_, height)) => {
                let lengths = read.pin().lengths();
                let status = self.confirmed_status_at_bounded(height, lengths)?;
                Ok((status, lengths.is_settled(height)))
            }
            Err(Error::UnknownTxid) => Ok((TxStatus::UNCONFIRMED, false)),
            Err(error) if Self::pool_answers(&error, read.pin()) => {
                let pending = self.with_pending(mempool.as_deref(), read.pin(), |mempool, view| {
                    mempool.is_pending(txid, view)
                })?;
                if pending {
                    Ok((TxStatus::UNCONFIRMED, false))
                } else {
                    Err(error)
                }
            }
            Err(error) => Err(error),
        }
    }

    /// Resolve txid to its outputs as published at `pin`: the tip transaction's outputs end at
    /// the published output length, never at the writer's unpublished one.
    fn resolve_tx_outputs(&self, txid: &Txid, pin: &SafeLengths) -> Result<OutputRange> {
        let tx_index = self.resolve_tx_index_bounded(txid, pin)?;
        self.indexer()
            .output_ranges(pin.lengths())
            .get(tx_index)
            .ok_or(Error::Internal(
                "Transaction outputs outside published data",
            ))
    }

    pub(crate) fn transaction_by_index(
        &self,
        tx_index: TxIndex,
        guard: &ReadPin,
    ) -> Result<Transaction> {
        Ok(self
            .transactions_at_indices(&[tx_index], guard)?
            .into_iter()
            .next()
            .expect("transactions_at_indices returns one transaction per index"))
    }

    fn transaction_raw_by_index(&self, tx_index: TxIndex, pin: &ReadPin) -> Result<Vec<u8>> {
        debug_assert!(
            tx_index < pin.lengths().tx_index,
            "a resolved transaction is published"
        );
        Ok(self.indexer().read_tx_bytes(tx_index)?)
    }

    pub fn merkleblock_proof_resolved(&self, tx: ResolvedConfirmedTx) -> Result<String> {
        let read = self.read_indexer()?;
        let (txid, _, height) = read.revalidate_confirmed_tx(tx)?;
        self.merkleblock_proof_at(txid, height, read)
    }

    fn merkleblock_proof_at(
        &self,
        txid: Txid,
        height: Height,
        read: confirmed::IndexerRead<'_>,
    ) -> Result<String> {
        let header = self.read_block_header_at(height, read.pin())?;
        let txids = self.block_txids_by_height(height, read.pin())?;
        drop(read);

        let target: BitcoinTxid = (&txid).into();
        let mb = MerkleBlock::from_header_txids_with_predicate(
            &header,
            Txid::as_bitcoin_slice(&txids),
            |t| *t == target,
        );
        Ok(serialize_hex(&mb))
    }

    pub fn merkle_proof_resolved(&self, tx: ResolvedConfirmedTx) -> Result<MerkleProof> {
        let read = self.read_indexer()?;
        let (_, tx_index, height) = read.revalidate_confirmed_tx(tx)?;
        self.merkle_proof_at(tx_index, height, read)
    }

    fn merkle_proof_at(
        &self,
        tx_index: TxIndex,
        height: Height,
        read: confirmed::IndexerRead<'_>,
    ) -> Result<MerkleProof> {
        let first_tx = self
            .indexer()
            .vecs()
            .transactions
            .first_tx_index
            .collect_one(height)
            .data()?;
        // The revalidated token's transaction is in its block.
        debug_assert!(tx_index >= first_tx);
        let pos = tx_index.to_usize() - first_tx.to_usize();
        let txids = self.block_txids_by_height(height, read.pin())?;
        drop(read);
        debug_assert!(pos < txids.len());

        Ok(MerkleProof {
            block_height: height,
            merkle: merkle_path(&txids, pos),
            pos,
        })
    }

    /// The txid's index, verified against the full txid after the prefix lookup.
    /// `StateUpdating` past a lowered publication; `UnknownTxid` past the published data or on
    /// a prefix collision.
    #[inline]
    pub(crate) fn resolve_tx_index_bounded(
        &self,
        txid: &Txid,
        pin: &SafeLengths,
    ) -> Result<TxIndex> {
        let tx_index = self
            .indexer()
            .stores()
            .tx_index(&TxidPrefix::from(txid))?
            .ok_or(Error::UnknownTxid)?;
        let bound = pin.lengths();
        check_bound(pin, tx_index, bound.tx_index)?;
        if tx_index >= bound.tx_index
            || self
                .indexer()
                .vecs()
                .transactions
                .txid
                .collect_one(tx_index)
                != Some(*txid)
        {
            return Err(Error::UnknownTxid);
        }
        Ok(tx_index)
    }

    pub(crate) fn confirmed_status_height_bounded(
        &self,
        tx_index: TxIndex,
        bound: Lengths,
    ) -> Result<Height> {
        if tx_index >= bound.tx_index {
            return Err(Error::UnknownTxid);
        }
        self.plugins().mappings.tx_heights.get(tx_index).data()
    }

    pub(crate) fn confirmed_status_at_bounded(
        &self,
        height: Height,
        bound: Lengths,
    ) -> Result<TxStatus> {
        self.confirmed_statuses_bounded(from_ref(&height), bound)?
            .pop()
            .data()
    }

    /// The status of a transaction at each of `heights`, non-decreasing as transactions' heights
    /// in index order are: each block's hash and time read once, every block in one batch.
    pub(crate) fn confirmed_statuses_bounded(
        &self,
        heights: &[Height],
        bound: Lengths,
    ) -> Result<Vec<TxStatus>> {
        debug_assert!(heights.is_sorted(), "heights out of order");
        if heights.last().is_some_and(|&height| height >= bound.height) {
            return Err(Error::UnknownTxid);
        }
        let rows = status_rows(heights);
        let blocks = &self.indexer().vecs().blocks;
        let hashes = read_sorted(&blocks.blockhash, &rows)?;
        let times = read_sorted(&blocks.timestamp, &rows)?;
        let mut statuses = Vec::with_capacity(heights.len());
        for ((run, hash), time) in heights.chunk_by(Height::eq).zip(hashes).zip(times) {
            statuses.extend(repeat_n(TxStatus::confirmed(run[0], hash, time), run.len()));
        }
        Ok(statuses)
    }

    pub(crate) fn prefetch_confirmed_statuses(&self, heights: &[Height]) {
        if heights.is_empty() {
            return;
        }
        let rows = status_rows(heights);
        let blocks = &self.indexer().vecs().blocks;
        blocks.blockhash.prefetch_all_at(&rows);
        blocks.timestamp.prefetch_all_at(&rows);
    }
}

fn status_rows(heights: &[Height]) -> Vec<usize> {
    heights
        .chunk_by(Height::eq)
        .map(|run| run[0].to_usize())
        .collect()
}

fn merkle_path(txids: &[Txid], pos: usize) -> Vec<MerkleNode> {
    // Txid bytes are in internal order (same layout as BitcoinTxid)
    let mut hashes: Vec<[u8; 32]> = txids
        .iter()
        .map(|t| <&BitcoinTxid>::from(t).to_byte_array())
        .collect();

    let mut proof = Vec::new();
    let mut idx = pos;

    while hashes.len() > 1 {
        // The last hash of a level of odd length pairs with itself.
        let sibling = (idx ^ 1).min(hashes.len() - 1);
        // Display order: reverse bytes for hex output
        let mut display = hashes[sibling];
        display.reverse();
        proof.push(MerkleNode::from(display.to_lower_hex_string()));
        merkle_level(&mut hashes);
        idx /= 2;
    }

    proof
}
