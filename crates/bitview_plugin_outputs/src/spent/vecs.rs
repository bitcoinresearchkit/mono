use bitview_plugin_mappings::HeightOfVec;
use bitview_primitives::{Index40, Lengths, TxInIndex, TxOutIndex};
use bitview_traversable::{Compact, Traversable};
use vecdb::{BytesVec, MutableVec, Rw, Stamp, StorageMode};

/// Each output's spending input, 5 bytes per output (`TxInIndex::UNSPENT` while unspent).
pub type Spends = MutableVec<BytesVec<TxOutIndex, Index40<TxInIndex>>>;

/// The spend a stored row records, as `safe` publishes it: spends are staged before the update
/// that indexes their inputs publishes, so a read bounded below them sees the output unspent
/// (null), as does the sentinel of an output no input spends.
#[inline]
pub fn published_spend(stored: Index40<TxInIndex>, safe: Lengths) -> Option<TxInIndex> {
    let spend = stored.get();
    (spend < safe.txin_index).then_some(spend)
}

#[derive(Traversable)]
pub struct Vecs<M: StorageMode = Rw> {
    #[traversable(skip)]
    pub(super) unpublished: M::WriteOnly<Option<Stamp>>,
    /// The transaction input that spends the output; null while the output is unspent.
    pub spending_txin_index: Compact<Spends, Option<TxInIndex>, M>,
    /// Height of the spending block, the one holding the input that spends the output; null while the
    /// output is unspent.
    #[traversable(lead = "The block each output was spent in.")]
    pub(super) spending_txin_height: HeightOfVec<TxOutIndex, TxInIndex>,
}

impl<M: StorageMode> Vecs<M> {
    pub fn spending_txin_height(&self) -> &HeightOfVec<TxOutIndex, TxInIndex> {
        &self.spending_txin_height
    }
}
