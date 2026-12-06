use bitview_plugin_indexer::Indexer;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_plugin_price::Vecs as PriceVecs;
use brk_types::Version;
use vecdb::AnyVec;

pub struct Dependencies<'a> {
    pub indexer: &'a Indexer,
    pub mappings: &'a MappingsVecs,
    pub price: &'a PriceVecs,
}

impl Dependencies<'_> {
    pub(crate) fn version(&self) -> Version {
        let v = self.indexer.vecs();
        Version::ONE
            + ([
                self.price.spot.cents.height.version(),
                v.inputs.value.version(),
                v.transactions.first_tx_index.version(),
                v.outputs.first_txout_index.version(),
                v.inputs.first_txin_index.version(),
                self.mappings.tx_index.output_count.version(),
                self.mappings.tx_index.input_count.version(),
                self.mappings.height.year1.version(),
                v.outputs.value.version(),
                v.outputs.output_type.version(),
                v.outputs.type_index.version(),
                v.inputs.txout_index.version(),
                v.inputs.output_type.version(),
                v.inputs.type_index.version(),
                v.addrs.p2pk65.first_index.version(),
                v.addrs.p2pk33.first_index.version(),
                v.addrs.p2pkh.first_index.version(),
                v.addrs.p2sh.first_index.version(),
                v.addrs.p2wpkh.first_index.version(),
                v.addrs.p2wsh.first_index.version(),
                v.addrs.p2tr.first_index.version(),
                v.addrs.p2a.first_index.version(),
            ])
            .into_iter()
            .sum::<Version>()
    }
}
