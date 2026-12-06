use bitview_primitives::{
    Boolean, EmptyScriptOutputIndex, P2MSOutputIndex, TypeIndex, UnknownScriptOutputIndex,
};
use bitview_traversable::{Compact, Traversable};
use brk_error::Result;
use brk_types::{OutputType, SigOps32, Version};
use vecdb::{AnyStoredVec, BytesVec, Database, ImportableVec, PcoVec, Rw, StorageMode};

use crate::readers::ScriptReaders;

pub mod script_type;
pub mod script_type_with_sigops;

pub use script_type::ScriptTypeVecs;
pub use script_type_with_sigops::ScriptTypeWithSigOpsVecs;

#[derive(Traversable)]
pub struct ScriptsVecs<M: StorageMode = Rw> {
    pub p2ms: ScriptTypeWithSigOpsVecs<P2MSOutputIndex, M>,
    pub empty_script: ScriptTypeVecs<EmptyScriptOutputIndex, M>,
    pub unknown_script: ScriptTypeWithSigOpsVecs<UnknownScriptOutputIndex, M>,
    /// Whether the unknown script is built to a post-quantum scheme: the one mark a bare one's
    /// spend and the utxos cohort read (by type index), rolled back with the unknown scripts it
    /// sits beside. A wrapped script's spend reveals the script itself, read where it is spent.
    #[traversable(hidden)]
    pub is_post_quantum: M::Stored<BytesVec<UnknownScriptOutputIndex, Boolean>>,
}

impl ScriptsVecs {
    pub fn import(db: &Database, version: Version) -> Result<Self> {
        let (
            first_empty_script_output_index,
            first_p2ms_output_index,
            first_unknown_script_output_index,
            empty_script_output_index_to_tx_index,
            p2ms_output_index_to_tx_index,
            unknown_script_output_index_to_tx_index,
            p2ms_legacy_sigop_cost,
            unknown_script_legacy_sigop_cost,
            is_post_quantum,
        ) = parallel_import! {
            first_empty_script_output_index = PcoVec::import(db, "first_empty_script_output_index", version),
            first_p2ms_output_index = PcoVec::import(db, "first_p2ms_output_index", version),
            first_unknown_script_output_index = PcoVec::import(db, "first_unknown_script_output_index", version),
            empty_script_output_index_to_tx_index = PcoVec::import(db, "empty_script_output_tx_index", version),
            p2ms_output_index_to_tx_index = PcoVec::import(db, "p2ms_output_tx_index", version),
            unknown_script_output_index_to_tx_index = PcoVec::import(db, "unknown_script_output_tx_index", version),
            p2ms_legacy_sigop_cost = BytesVec::import(db, "p2ms_legacy_sigop_cost", version).map(Compact::new),
            unknown_script_legacy_sigop_cost =
                BytesVec::import(db, "unknown_script_legacy_sigop_cost", version).map(Compact::new),
            is_post_quantum = BytesVec::import(db, "is_post_quantum_script", version),
        };
        Ok(Self {
            empty_script: ScriptTypeVecs {
                first_index: first_empty_script_output_index,
                to_tx_index: empty_script_output_index_to_tx_index,
            },
            p2ms: ScriptTypeWithSigOpsVecs {
                first_index: first_p2ms_output_index,
                to_tx_index: p2ms_output_index_to_tx_index,
                legacy_sigop_cost: p2ms_legacy_sigop_cost,
            },
            unknown_script: ScriptTypeWithSigOpsVecs {
                first_index: first_unknown_script_output_index,
                to_tx_index: unknown_script_output_index_to_tx_index,
                legacy_sigop_cost: unknown_script_legacy_sigop_cost,
            },
            is_post_quantum,
        })
    }

    pub fn iter_any(&self) -> impl Iterator<Item = &dyn AnyStoredVec> {
        [
            &self.empty_script.first_index as &dyn AnyStoredVec,
            &self.p2ms.first_index,
            &self.unknown_script.first_index,
            &self.empty_script.to_tx_index,
            &self.p2ms.to_tx_index,
            &*self.p2ms.legacy_sigop_cost,
            &self.unknown_script.to_tx_index,
            &*self.unknown_script.legacy_sigop_cost,
            &self.is_post_quantum,
        ]
        .into_iter()
    }

    pub fn legacy_sigop_cost(
        &self,
        output_type: OutputType,
        type_index: TypeIndex,
        readers: &ScriptReaders,
    ) -> Option<SigOps32> {
        match output_type {
            OutputType::P2PK65 | OutputType::P2PK33 | OutputType::P2PKH => Some(SigOps32::new(4)),
            OutputType::P2MS => self
                .p2ms
                .legacy_sigop_cost
                .get_append_only(type_index.into(), &readers.p2ms_legacy_sigop_cost),
            OutputType::UnknownScript => self
                .unknown_script
                .legacy_sigop_cost
                .get_append_only(type_index.into(), &readers.unknown_script_legacy_sigop_cost),
            _ => Some(SigOps32::ZERO),
        }
    }

    pub fn is_post_quantum(&self, type_index: TypeIndex, readers: &ScriptReaders) -> Option<bool> {
        self.is_post_quantum
            .get_append_only(type_index.into(), &readers.is_post_quantum)
            .map(bool::from)
    }
}
