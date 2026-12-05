use std::ops::{ControlFlow, Range};

use super::write::write;
use crate::{
    Vecs,
    block::{DetailedSpends, normalize_supply, remove_overwritten},
    state::{ReceivedOutputs, UTXOStates},
};
use bitview_distribution::readers::{BatchColumns, BlockBounds, ColumnReaders};
use bitview_plugin_indexer::Indexer;
use brk_error::{Error, Result};
use brk_exit::Exit;
use bitview_primitives::TxOutIndex;
use brk_types::{Cents, Height, OutputType};
use vecdb::{ReadableVec, unlikely};

#[allow(clippy::too_many_arguments)]
pub fn process_chunk(
    vecs: &mut Vecs,
    states: &mut UTXOStates,
    indexer: &Indexer,
    columns: &mut ColumnReaders<'_, false>,
    blocks: Range<usize>,
    prices: &[Cents],
    tail: bool,
    exit: &Exit,
) -> Result<()> {
    let last_height = Height::from(blocks.end - 1);
    let bounds = BlockBounds::new(indexer, blocks);
    // The indexer's post-quantum mark, read only at unknown-script outputs and spends.
    let indexed = indexer.vecs();
    let is_post_quantum = |output: TxOutIndex| {
        indexed
            .outputs
            .type_index
            .collect_one(output)
            .and_then(|type_index| indexed.scripts.is_post_quantum.collect_one(type_index.into()))
            .map(bool::from)
            .ok_or_else(|| Error::NotFound("an unknown script's post-quantum mark".into()))
    };
    columns.for_each_batch(&bounds, |batch, columns| {
        let BatchColumns {
            output_values: values,
            output_types: types,
            output_unspendable: unspendable,
            input_values: spent_values,
            input_heights: origins,
            input_types: spent_types,
            unknown_spent,
            ..
        } = columns;
        let mut unknown_spent = unknown_spent.iter();
        for height in batch.blocks.clone() {
            let received = batch.block_outputs(height);
            let spent = batch.block_spends(height);
            let price = prices[height];
            let mut received_outputs = ReceivedOutputs::default();
            for (offset, ((&value, &ty), &unspendable)) in values[received.clone()]
                .iter()
                .zip(&types[received.clone()])
                .zip(&unspendable[received.clone()])
                .enumerate()
            {
                received_outputs.add(value, ty, unspendable);
                if unlikely(ty == OutputType::UnknownScript)
                    && is_post_quantum(batch.output_index(received.start + offset))?
                {
                    states
                        .post_quantum_script
                        .receive(value, !unspendable.is_true());
                }
            }
            let mut detailed = DetailedSpends::default();
            for ((&value, &ty), &origin) in spent_values[spent.clone()]
                .iter()
                .zip(&spent_types[spent.clone()])
                .zip(&origins[spent])
            {
                detailed.add(value, ty, prices[usize::from(origin)], price);
                if unlikely(ty == OutputType::UnknownScript) {
                    let output = unknown_spent
                        .next()
                        .expect("the reader pairs every unknown-script spend with its output");
                    if is_post_quantum(*output)? {
                        states.post_quantum_script.spend(value);
                    }
                }
            }
            normalize_supply(Height::from(height), &mut received_outputs);
            states.receive_details(&received_outputs, price);
            detailed.apply(states);
            remove_overwritten(Height::from(height), states, prices);
            vecs.cohorts.push(states, price);
            states
                .type_
                .iter_mut()
                .chain(states.amount_range.iter_mut())
                .for_each(|s| s.reset_block());
            states.post_quantum_script.reset_block();
        }
        debug_assert!(unknown_spent.next().is_none(), "unknown-script outputs spent past the spends");
        Ok(ControlFlow::Continue(()))
    })?;
    let _lock = exit.lock();
    write(vecs, states, last_height, tail)?;
    if !tail {
        vecs.db.flush();
    }
    Ok(())
}
