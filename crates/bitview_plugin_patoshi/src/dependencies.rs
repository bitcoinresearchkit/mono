use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::HeightLookup;
use bitview_plugin_outputs::Spends;
use bitview_primitives::TxInIndex;
use bitview_vecs::CachedSeries;
use brk_types::Cents;

pub struct Dependencies<'a> {
    pub indexer: &'a Indexer,
    pub input_heights: &'a HeightLookup<TxInIndex>,
    pub spends: &'a Spends,
    pub prices: &'a CachedSeries<Cents>,
}
