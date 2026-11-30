use bitview_primitives::{Boolean, TxOutIndex, TypeIndex};
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_types::{Height, OutputType, Sats, Version};
use vecdb::{
    AnyStoredVec, Budgeted, BytesVec, Database, ImportableVec, OverflowVec, PcoVec, Rw, StorageMode,
};

#[derive(Traversable)]
pub struct OutputsVecs<M: StorageMode = Rw> {
    /// Global zero-based transaction-output index in canonical blockchain
    /// order. At `height`, this is where the block begins and equals the number
    /// of outputs in preceding blocks; at `tx_index`, it identifies the
    /// transaction's first output.
    pub first_txout_index: M::Stored<PcoVec<Height, TxOutIndex, Budgeted>>,
    /// Value of the output, in satoshis.
    #[traversable(accumulation = Flow)]
    pub value: M::Stored<OverflowVec<TxOutIndex, Sats>>,
    /// Bitview's locking-script classification of an output. At `txout_index`, this
    /// classifies the indexed output; at `txin_index`, it classifies the
    /// previous output spent by the input. Coinbase inputs use `unknown_script`.
    // Raw, as is `type_index`, though pco would store the pair in 7.6 GB, not 19.2: pools reads a
    // few rows per coinbase, each a whole page decode, and the in-order walks pay ~20-28
    // instructions a row to decode; compressed, the outputs, pools and price rows fail the gate.
    pub output_type: M::Stored<BytesVec<TxOutIndex, OutputType>>,
    /// Zero-based index within Bitview's collection of the output's type. At
    /// `txout_index`, this identifies the indexed output; at `txin_index`, it
    /// identifies the previous output spent by the input, null for a coinbase
    /// input. Address types index distinct addresses, while other types index
    /// outputs in canonical order.
    pub type_index: M::Stored<BytesVec<TxOutIndex, TypeIndex>>,
    /// Whether the output meets Core's coin-pruning rule (`CScript::IsUnspendable`: OP_RETURN, or a
    /// locking script over 10,000 bytes), so it never enters the UTXO set. The script's length is
    /// gone once the block is dropped, so the indexer keeps the fact.
    #[traversable(hidden)]
    pub is_unspendable: M::Stored<PcoVec<TxOutIndex, Boolean>>,
}

impl OutputsVecs {
    pub fn import(db: &Database, version: Version) -> Result<Self> {
        let (first_txout_index, value, output_type, type_index, is_unspendable) = parallel_import! {
            first_txout_index = PcoVec::import(db, "first_txout_index", version),
            value = OverflowVec::import(db, "output_value", version),
            output_type = BytesVec::import(db, "output_type", version),
            type_index = BytesVec::import(db, "type_index", version),
            is_unspendable = PcoVec::import(db, "is_unspendable_output", version),
        };
        Ok(Self {
            first_txout_index,
            value,
            output_type,
            type_index,
            is_unspendable,
        })
    }

    pub fn iter_any(&self) -> impl Iterator<Item = &dyn AnyStoredVec> {
        [
            &self.first_txout_index as &dyn AnyStoredVec,
            &self.value,
            &self.output_type,
            &self.type_index,
            &self.is_unspendable,
        ]
        .into_iter()
    }
}
