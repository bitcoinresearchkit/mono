use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::HeightOfVec;
use bitview_primitives::{TxInIndex, TxOutIndex};
use bitview_vecs::CachedSeries;
use brk_types::Cents;

pub struct Dependencies<'a> {
    pub indexer: &'a Indexer,
    /// Outputs' `spending_txin_height`: the block each output is spent in.
    pub spend_heights: &'a HeightOfVec<TxOutIndex, TxInIndex>,
    pub prices: &'a CachedSeries<Cents>,
}
