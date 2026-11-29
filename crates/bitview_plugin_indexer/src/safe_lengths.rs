use std::sync::Arc;

use bitview_primitives::{Lengths, TypeIndex};
use brk_error::Result;
use brk_types::{BlockHash, OutputType, TxIndex, Vout};
use vecdb::ReadSnapshot;

use crate::state::Published;

/// Pins the published state: the lengths every plugin has computed to, below which rows only
/// change in a rollback. Pinning never waits; a rollback lowers the published lengths and waits
/// for the pins taken before it before changing that prefix.
#[derive(Clone)]
pub struct SafeLengths(Arc<Published>);

impl SafeLengths {
    pub(crate) fn new(published: Arc<Published>) -> Self {
        Self(published)
    }

    /// Copy the bounds, not their protection. Retain this pin until every
    /// read authorized by these lengths has completed.
    pub fn lengths(&self) -> Lengths {
        self.0.lengths
    }

    /// How many publications came before this one: changes whenever the published state does.
    pub fn revision(&self) -> u64 {
        self.0.revision
    }

    /// Whether a rollback or a rebuild lowered this publication: rows past it are being
    /// rewritten until the next one, so a read beyond it is updating, not missing.
    pub fn is_lowered(&self) -> bool {
        self.0.unspent.is_none()
    }

    /// What the plugins published beside their rows: `None` while lowered (see
    /// [`Self::is_lowered`]) and before the first update.
    pub fn snapshot(&self) -> Option<ReadSnapshot> {
        self.0.snapshot.clone()
    }

    /// The last published block's hash (the default hash while nothing is published).
    pub fn tip(&self) -> BlockHash {
        self.0.tip
    }

    /// The unspent outputs of an address as of these lengths, ordered by transaction index then
    /// vout. `None` while a lowered publication leaves them unavailable (until the next one):
    /// report it as temporarily unavailable. Panics for a non-address `addr_type`.
    pub fn addr_unspent_outpoints(
        &self,
        addr_type: OutputType,
        addr_index: TypeIndex,
    ) -> Option<impl DoubleEndedIterator<Item = Result<(TxIndex, Vout)>>> {
        let view = self.0.unspent.as_ref()?.get_unwrap(addr_type);
        Some(
            view.prefix(addr_index)
                .map(|record| record.map(|(key, _)| (key.tx_index(), key.vout()))),
        )
    }
}
