use std::{iter, ops::Range};

use bitview_primitives::Count;
use brk_types::TxIndex;
use vecdb::{ReadableVec, VecIndex};

/// How many inputs and outputs each transaction of a block has.
pub struct TxCounts {
    pub first: TxIndex,
    pub inputs: Vec<Count>,
    pub outputs: Vec<Count>,
}

impl TxCounts {
    pub fn read(
        transactions: Range<usize>,
        input_counts: &impl ReadableVec<TxIndex, Count>,
        output_counts: &impl ReadableVec<TxIndex, Count>,
    ) -> Self {
        Self {
            first: TxIndex::from(transactions.start),
            inputs: input_counts.collect_range_at(transactions.start, transactions.end),
            outputs: output_counts.collect_range_at(transactions.start, transactions.end),
        }
    }

    /// Each input's transaction.
    pub fn input_txs(&self) -> impl Iterator<Item = TxIndex> {
        self.txs(&self.inputs)
    }

    /// Each output's transaction.
    pub fn output_txs(&self) -> impl Iterator<Item = TxIndex> {
        self.txs(&self.outputs)
    }

    fn txs(&self, counts: &[Count]) -> impl Iterator<Item = TxIndex> {
        (self.first.to_usize()..)
            .map(TxIndex::from)
            .zip(counts)
            .flat_map(|(tx_index, &count)| iter::repeat_n(tx_index, u64::from(count) as usize))
    }
}
