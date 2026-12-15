use brk_types::{Sats, TxIndex};

use super::TxIndexes;

/// One address's received outputs and transactions within a block.
pub struct Received {
    pub total_value: Sats,
    pub output_count: u32,
    /// Of those, the outputs paid by the address's first spending transaction of the block or a
    /// later one, which show its key before they arrive, and their value.
    pub after_spend_count: u32,
    pub after_spend_value: Sats,
    pub tx_indexes: TxIndexes,
}

impl Received {
    pub fn new(value: Sats, tx_index: TxIndex, after_spend: bool) -> Self {
        let mut received = Self {
            total_value: Sats::ZERO,
            output_count: 0,
            after_spend_count: 0,
            after_spend_value: Sats::ZERO,
            tx_indexes: TxIndexes::new(tx_index),
        };
        received.add(value, tx_index, after_spend);
        received
    }

    pub fn add(&mut self, value: Sats, tx_index: TxIndex, after_spend: bool) {
        self.total_value += value;
        self.output_count += 1;
        if after_spend {
            self.after_spend_count += 1;
            self.after_spend_value += value;
        }
        self.tx_indexes.push(tx_index);
    }
}
