use std::{
    hash::{Hash, Hasher},
    sync::Arc,
};

use brk_error::{Error, Result};
use brk_types::{BlockHash, TagHasher, Txid, Vout};
use rustc_hash::FxHashSet;

use crate::{
    ReadOnlyState,
    state::{BehindSlot, Pool},
    stores::ReadOnlyTxStore,
};

/// How many reader tips past the pool's own tip keep a view. Readers of one moment share a tip, and
/// a few straddle the next block.
const BEHIND_TIPS: usize = 3;

/// A published pool as seen by a reader pinned at a chain tip.
///
/// At the pool's own tip the view hides nothing. Otherwise the reader's chain differs from the
/// pool's in one of two ways:
///
/// - The reader is ahead: its newer blocks mined or conflicted some pooled transactions. Those,
///   and everything spending from a conflicted one, are `settled` and hidden.
/// - A reorg moved the reader's chain off the pool's branch. The same applies from the newest
///   block both chains share, and what only the abandoned branch mined is in `limbo`
///   ([`Self::in_limbo`]).
pub struct PendingView {
    /// The tip of the publication this view was made from. The view reads only that publication.
    tip: BlockHash,
    /// The tip the reader is pinned at.
    reader: BlockHash,
    /// Pooled transactions hidden from this reader.
    settled: FxHashSet<Txid>,
    /// Transactions whose fate this reader can't know yet.
    limbo: FxHashSet<Txid>,
}

impl PendingView {
    pub(crate) fn tip(&self) -> &BlockHash {
        &self.tip
    }

    pub(crate) fn settles_nothing(&self) -> bool {
        self.settled.is_empty()
    }

    pub(crate) fn settled(&self) -> &FxHashSet<Txid> {
        &self.settled
    }

    /// Distinguishes views that hide different transactions: zero when nothing is hidden, otherwise
    /// a hash of the reader's tip. A publication has one view per reader tip.
    pub(crate) fn identity(&self) -> u64 {
        if self.settles_nothing() {
            return 0;
        }
        let mut hasher = TagHasher::default();
        self.reader.hash(&mut hasher);
        hasher.finish()
    }

    /// Whether a pooled transaction is still pending for this reader.
    pub(crate) fn pending(&self, txid: &Txid) -> bool {
        self.settled.is_empty() || !self.settled.contains(txid)
    }

    /// Whether this reader can't know `txid`'s fate yet, because a reorg isn't followed yet.
    ///
    /// True for a non-coinbase transaction only the abandoned branch mined, and for a pooled
    /// transaction spending from one. Core returns the first kind to its pool unless the reader's
    /// blocks conflict it. The pool knows which once it follows the reorg, a cycle later. Until
    /// then these transactions appear in no view, and a lookup of one answers `StateUpdating`.
    pub fn in_limbo(&self, txid: &Txid) -> bool {
        self.limbo.contains(txid)
    }
}

impl ReadOnlyState {
    /// The view for a reader pinned at the pool's own tip. Errors for any other tip.
    pub fn view_at(&self, tip: &BlockHash) -> Result<Arc<PendingView>> {
        self.pool()?.at(tip)?;
        Ok(Arc::new(PendingView {
            tip: *tip,
            reader: *tip,
            settled: FxHashSet::default(),
            limbo: FxHashSet::default(),
        }))
    }

    /// The view for a reader whose tip isn't the pool's.
    ///
    /// `left` counts the pool's newest blocks that the reader's chain doesn't hold: zero when the
    /// pool only trails the reader, more after a reorg. `mined` reads what the reader's blocks past
    /// the newest block both chains share mined ([`Mined`]), given which transactions the pool
    /// holds.
    ///
    /// Each publication builds one view per reader tip. Readers of that tip wait for the first
    /// build and share it; readers of other tips don't wait. Costs O(those transactions, plus the
    /// inputs and outputs of the transactions hidden), and O(the pool's inputs) when `left` isn't
    /// zero.
    pub fn view_behind<E: From<Error>>(
        &self,
        reader: BlockHash,
        left: usize,
        mined: impl FnOnce(Pooled<'_>) -> std::result::Result<Mined, E>,
    ) -> std::result::Result<Arc<PendingView>, E> {
        let pool = self.pool()?;
        let slot = slot_for(pool, reader);
        let mut built = slot.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(view) = built.as_ref() {
            return Ok(view.clone());
        }
        let mined = mined(Pooled(&pool.txs))?;
        let mut settled = settled_by(pool, &mined);
        let limbo = if left == 0 {
            FxHashSet::default()
        } else {
            limbo(pool, left, &mined.txids, &mut settled)
        };
        let view = Arc::new(PendingView {
            tip: pool.tip,
            reader,
            settled,
            limbo,
        });
        *built = Some(view.clone());
        Ok(view)
    }
}

/// Which transactions the pool holds, as [`ReadOnlyState::view_behind`] lends it.
pub struct Pooled<'a>(&'a ReadOnlyTxStore);

impl Pooled<'_> {
    pub fn contains(&self, txid: &Txid) -> bool {
        self.0.contains(txid)
    }
}

/// What the reader's blocks past the newest block both chains share mined.
pub struct Mined {
    /// Every transaction they hold.
    pub txids: Vec<Txid>,
    /// The outpoints spent by those the pool doesn't hold. Only they can conflict a pooled
    /// transaction: a pooled one that was mined spends its own outpoints, which no other pooled
    /// transaction spends.
    pub unpooled_spends: Vec<(Txid, Vout)>,
}

/// `reader`'s slot in `pool`, created if missing. The oldest slot goes when all are taken.
fn slot_for(pool: &Pool, reader: BlockHash) -> BehindSlot {
    let mut slots = pool
        .behind
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((_, slot)) = slots.iter().find(|(tip, _)| *tip == reader) {
        return slot.clone();
    }
    if slots.len() == BEHIND_TIPS {
        slots.remove(0);
    }
    let slot = BehindSlot::default();
    slots.push((reader, slot.clone()));
    slot
}

/// The pooled transactions `mined` settles: those it mined, and those it conflicted, spending an
/// outpoint a transaction the pool lacks spent. Whatever spends from a conflicted one can't
/// confirm either, so its descendants are settled too. A mined transaction's children stay
/// pending.
fn settled_by(pool: &Pool, mined: &Mined) -> FxHashSet<Txid> {
    let mut settled: FxHashSet<Txid> = mined
        .txids
        .iter()
        .filter(|txid| pool.txs.contains(txid))
        .copied()
        .collect();
    let mut conflicted: Vec<_> = mined
        .unpooled_spends
        .iter()
        .filter_map(|outpoint| pool.outpoint_spends.get(outpoint))
        .filter_map(|txid| pool.txs.record(&txid))
        .filter(|record| settled.insert(record.entry.txid))
        .collect();
    while let Some(record) = conflicted.pop() {
        for child in pool.outpoint_spends.children(&pool.txs, &record.tx) {
            if settled.insert(child.entry.txid) {
                conflicted.push(child);
            }
        }
    }
    settled
}

/// The transactions in limbo for a reader whose chain left the pool's `left` newest blocks. Pooled
/// ones are added to `settled`, which hides them.
///
/// Limbo starts with what those blocks mined and the reader's blocks (`mined`) didn't. Coinbases
/// are skipped: an abandoned block's coinbase is gone for good, and nothing pooled can spend one
/// so young. Limbo then grows by every pooled transaction spending from it, transitively.
fn limbo(
    pool: &Pool,
    left: usize,
    mined: &[Txid],
    settled: &mut FxHashSet<Txid>,
) -> FxHashSet<Txid> {
    let blocks = pool.ancestry.blocks();
    debug_assert!(left < blocks.len(), "the common block is one of the pool's");
    let reader_mined: FxHashSet<&Txid> = mined.iter().collect();
    let mut limbo: FxHashSet<Txid> = blocks[blocks.len().saturating_sub(left)..]
        .iter()
        .flat_map(|block| block.txids.iter().skip(1))
        .filter(|txid| !reader_mined.contains(txid))
        .copied()
        .collect();
    if limbo.is_empty() {
        return limbo;
    }
    let mut orphans: Vec<_> = pool
        .txs
        .records()
        .map(|(_, record)| record)
        .filter(|record| {
            record
                .tx
                .input
                .iter()
                .any(|input| limbo.contains(&input.txid))
        })
        .collect();
    while let Some(record) = orphans.pop() {
        if limbo.insert(record.tx.txid) {
            settled.insert(record.tx.txid);
            orphans.extend(pool.outpoint_spends.children(&pool.txs, &record.tx));
        }
    }
    limbo
}
