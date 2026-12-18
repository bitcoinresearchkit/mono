use std::{
    hash::{Hash, Hasher},
    sync::Arc,
};

use brk_error::Result;
use brk_types::{
    AddressBytes, AddressMempoolStats, Sats, TagHasher, TxOut, Txid, TxidPrefix, Vout,
};
use rustc_hash::FxHashSet;

use crate::{
    PendingView, PublishedTx, ReadOnlyState,
    state::Pool,
    stores::{addr_tracker::AddrTx, tx_store::TxRecord},
};

/// An address's pending UTXO changes in one completed publication.
#[derive(Default)]
pub struct PendingUtxos {
    /// Outputs mempool transactions pay the address that no pending transaction spends, ordered
    /// by txid prefix and vout.
    pub created: Vec<(Txid, Vout, Sats)>,
    /// Identifies the address's mempool transactions and the reader's view of them: zero
    /// without any. With the spenders of its confirmed outputs ([`Spends::token`]), it identifies
    /// its unspent outputs.
    pub token: u64,
    /// The publication read, as the reader sees it: what spends an outpoint.
    pool: Option<(Arc<Pool>, Arc<PendingView>)>,
    /// Upper bound on how many of this address's confirmed outputs can be spent by pending
    /// transactions in `pool` (resolved spends on this address + all unresolved mempool inputs).
    max_confirmed_spends: usize,
}

impl PendingUtxos {
    /// Upper bound on confirmed outputs of this address spent by pending transactions.
    #[inline]
    pub fn max_confirmed_spends(&self) -> usize {
        self.max_confirmed_spends
    }

    /// What pending transactions spend of the address's confirmed outputs, asked one outpoint at
    /// a time.
    pub fn spends(&self) -> Spends<'_> {
        Spends {
            pending: self,
            met: FxHashSet::default(),
        }
    }
}

/// The pending spenders of the outpoints asked about, met so far.
pub struct Spends<'a> {
    pending: &'a PendingUtxos,
    met: FxHashSet<Txid>,
}

impl Spends<'_> {
    /// Whether a pending transaction spends `txid:vout`. A spender whose prevouts are still
    /// resolving counts, because its outpoints are known first. Each spender's inputs are read
    /// once, however many of the outpoints it spends.
    pub fn spent(&mut self, txid: &Txid, vout: Vout) -> bool {
        let Some((pool, view)) = &self.pending.pool else {
            return false;
        };
        let Some(spender) = pool
            .outpoint_spends
            .get(&(*txid, vout))
            .filter(|spender| view.pending(spender))
        else {
            return false;
        };
        self.met.insert(spender);
        true
    }

    /// Identifies the unspent outputs read so far: the address's pending transactions, plus the
    /// spenders found. Once every outpoint was asked, that covers all of them.
    pub fn token(&self) -> u64 {
        self.met.iter().fold(self.pending.token, |token, txid| {
            token ^ token_part(SPENDER, txid)
        })
    }
}

/// A transaction's role in an address's token: one of its own, or a spender of its outputs.
const OWN: u8 = 0;
const SPENDER: u8 = 1;

/// `txid`'s contribution to a token, hashed per role so a transaction in both roles doesn't cancel
/// itself out.
fn token_part(role: u8, txid: &Txid) -> u64 {
    let mut hasher = TagHasher::default();
    hasher.write_u8(role);
    txid.hash(&mut hasher);
    hasher.finish()
}

impl ReadOnlyState {
    /// The address's pending statistics, as far as known. A transaction's outputs count from its
    /// arrival, and each input once its prevout resolves.
    pub fn addr_stats(
        &self,
        addr: &AddressBytes,
        view: &PendingView,
    ) -> Result<AddressMempoolStats> {
        let state = self.pool()?.at(view.tip())?;
        let Some(entry) = state.addrs.get(addr) else {
            return Ok(AddressMempoolStats::default());
        };
        let mut stats = entry.stats.clone();
        if view.settles_nothing() {
            return Ok(stats);
        }
        // Take out what the view hides, walking the smaller of the two sets.
        let pays = |txout: &TxOut| txout.addr_bytes().as_ref() == Some(addr);
        let mut take_out = |record: &TxRecord| {
            for prevout in record
                .tx
                .input
                .iter()
                .filter_map(|txin| txin.prevout.as_ref())
            {
                if pays(prevout) {
                    stats.remove_spend(prevout);
                }
            }
            for txout in record.tx.output.iter().filter(|txout| pays(txout)) {
                stats.remove_funding(txout);
            }
            stats.tx_count -= 1;
        };
        if view.settled().len() < entry.txs.len() {
            view.settled()
                .iter()
                .filter_map(|txid| state.txs.record(txid))
                .filter(|record| entry.txs.contains(&AddrTx::from(*record)))
                .for_each(&mut take_out);
        } else {
            entry
                .txs
                .iter()
                .filter(|tx| !view.pending(&tx.txid))
                .filter_map(|tx| state.txs.record(&tx.txid))
                .for_each(&mut take_out);
        }
        Ok(stats)
    }

    /// The address's unspent pending outputs, and what spends its outputs. Reading stops once they
    /// are sure to pass `max`, leaving more than `max` in `created`: pending spends can remove at
    /// most as many outputs as the address's pending inputs.
    pub fn addr_pending_utxos(
        &self,
        addr: &AddressBytes,
        max: usize,
        view: &Arc<PendingView>,
    ) -> Result<PendingUtxos> {
        let pool = self.pool_arc()?;
        let state = pool.at(view.tip())?;
        let mut pending = PendingUtxos {
            token: view.identity(),
            pool: Some((pool.clone(), view.clone())),
            max_confirmed_spends: state.unresolved_inputs,
            ..PendingUtxos::default()
        };
        let Some(entry) = state.addrs.get(addr) else {
            return Ok(pending);
        };
        let spent_bound = entry.stats.spent_txo_count as usize;
        pending.max_confirmed_spends = pending.max_confirmed_spends.saturating_add(spent_bound);
        let pays = |txout: &TxOut| txout.addr_bytes().as_ref() == Some(addr);
        let enough = max.saturating_add(spent_bound);
        for at in entry.txs.iter().filter(|tx| view.pending(&tx.txid)) {
            if pending.created.len() > enough {
                break;
            }
            let Some(record) = state.txs.record(&at.txid) else {
                continue;
            };
            pending.token ^= token_part(OWN, &record.entry.txid);
            let tx = &record.tx;
            for (vout, txout) in tx.output.iter().enumerate() {
                if pays(txout) {
                    pending
                        .created
                        .push((tx.txid, Vout::from(vout), txout.value));
                }
            }
        }
        // Drop outputs a pending transaction spends. Such a spender pays from the address's own
        // output, so it is one of the address's transactions and already in the token.
        pending.created.retain(|(txid, vout, _)| {
            !state
                .outpoint_spends
                .get(&(*txid, *vout))
                .is_some_and(|spender| view.pending(&spender))
        });
        pending
            .created
            .sort_unstable_by_key(|(txid, vout, _)| (TxidPrefix::from(txid), *vout));
        Ok(pending)
    }

    /// Whether `txid` is pending in `view`.
    pub fn is_pending(&self, txid: &Txid, view: &PendingView) -> Result<bool> {
        let state = self.pool()?.at(view.tip())?;
        Ok(view.pending(txid) && state.txs.contains(txid))
    }

    /// Whether the pending tx `txid` touches `addr`, as far as that is known (an input still
    /// unresolved touches none yet).
    pub fn addr_has_tx(
        &self,
        addr: &AddressBytes,
        txid: &Txid,
        view: &PendingView,
    ) -> Result<bool> {
        let state = self.pool()?.at(view.tip())?;
        let Some(record) = state.txs.record(txid).filter(|_| view.pending(txid)) else {
            return Ok(false);
        };
        Ok(state
            .addrs
            .get(addr)
            .is_some_and(|entry| entry.txs.contains(&AddrTx::from(record))))
    }

    /// Pending txs touching `addr`, newest first by `first_seen` (ties by txid prefix, then txid),
    /// after the `after` cursor (older than it) or from the newest, capped at `limit`. A cursor
    /// that isn't one of the address's transactions has none after it. O(log n + the page) in
    /// the address's pending transactions (more past the chain's newer blocks: those settled are
    /// skipped). Shares immutable bodies from one completed publication; later prevout fills use
    /// copy-on-write and cannot mutate this selection.
    pub fn addr_txs(
        &self,
        addr: &AddressBytes,
        after: Option<&Txid>,
        limit: usize,
        view: &PendingView,
    ) -> Result<Vec<PublishedTx>> {
        let state = self.pool()?.at(view.tip())?;
        let Some(entry) = state.addrs.get(addr) else {
            return Ok(Vec::new());
        };
        let cursor = match after {
            None => None,
            Some(txid) => match state.txs.record(txid).filter(|_| view.pending(txid)) {
                Some(record) => Some(AddrTx::from(record)),
                None => return Ok(Vec::new()),
            },
        };
        let Some(newest) = entry.txs.newest_before(cursor.as_ref()) else {
            return Ok(Vec::new());
        };
        Ok(newest
            .filter(|tx| view.pending(&tx.txid))
            .filter_map(|tx| state.txs.record(&tx.txid))
            .take(limit)
            .map(PublishedTx::from_record)
            .collect())
    }
}
