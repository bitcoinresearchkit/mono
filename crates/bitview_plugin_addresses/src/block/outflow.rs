use bitview_distribution::readers::{Batch, BatchColumns};
use bitview_primitives::Count;
use brk_types::{OutputType, Sats};
use vecdb::VecIndex;

use super::{ExposedLookup, TxCounts};

/// What a block spent from addresses exposed before the spending transaction, and the parts of it
/// that landed on addresses whose key was still hidden. A transaction's outputs belong to all its
/// inputs alike, so the part is its exposed inputs' share, by value, of what it pays to hidden
/// addresses. Also what it spent from addresses still hidden before the spending transaction, the
/// rest of what addresses spent.
#[derive(Default, Clone, Copy)]
pub struct Outflow {
    pub total: Sats,
    pub from_hidden: Sats,
    pub to_hidden: Sats,
    pub p2pk_to_hidden: Sats,
}

impl Outflow {
    /// Walks the transactions of block `height` once the batch's receipts and spends are applied to
    /// `addresses`.
    pub(crate) fn of_block(
        height: usize,
        batch: &Batch<'_>,
        columns: &BatchColumns,
        txs: &TxCounts,
        addresses: &impl ExposedLookup,
    ) -> Self {
        let mut outflow = Self::default();
        let len = |count: Count| u64::from(count) as usize;
        // The coinbase spends nothing: past it, its outputs included.
        let mut input = batch.block_spends(height).start;
        let mut output = batch.block_outputs(height).start + len(txs.outputs[0]);
        let counts = txs.inputs.iter().zip(&txs.outputs);
        let counts = (txs.first.to_usize()..).zip(counts).skip(1);
        for (tx_index, (&input_count, &output_count)) in counts {
            let inputs = input..input + len(input_count);
            input = inputs.end;
            let outputs = output..output + len(output_count);
            output = outputs.end;

            let (mut spent, mut exposed, mut from_hidden, mut p2pk) =
                (Sats::ZERO, Sats::ZERO, Sats::ZERO, Sats::ZERO);
            let types = &columns.input_types[inputs.clone()];
            let indexes = &columns.input_indexes[inputs.clone()];
            let values = &columns.input_values[inputs];
            for ((&output_type, &type_index), &value) in types.iter().zip(indexes).zip(values) {
                spent += value;
                if addresses.was_exposed_before(output_type, type_index, tx_index.into()) {
                    exposed += value;
                } else if output_type.pubkey_exposed_by_spending() {
                    from_hidden += value;
                }
                if matches!(output_type, OutputType::P2PK65 | OutputType::P2PK33) {
                    p2pk += value;
                }
            }
            outflow.from_hidden += from_hidden;
            if exposed == Sats::ZERO {
                continue;
            }

            let types = &columns.output_types[outputs.clone()];
            let indexes = &columns.output_indexes[outputs.clone()];
            let values = &columns.output_values[outputs];
            let hidden = types
                .iter()
                .zip(indexes)
                .zip(values)
                .filter(|&((&output_type, &type_index), _)| {
                    addresses.was_hidden_after(output_type, type_index, tx_index.into())
                })
                .map(|(_, &value)| value)
                .sum::<Sats>();
            let share =
                |part: Sats| Sats::from(part.as_u128() * hidden.as_u128() / spent.as_u128());
            outflow.total += exposed;
            outflow.to_hidden += share(exposed);
            outflow.p2pk_to_hidden += share(p2pk);
        }
        debug_assert!(
            outflow.p2pk_to_hidden <= outflow.to_hidden && outflow.to_hidden <= outflow.total
        );
        outflow
    }
}
