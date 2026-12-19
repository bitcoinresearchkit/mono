use crate::{ReadPin, block_span, check_bound};
use bitview_plugin_indexer::{Indexer, SafeLengths, revealed_script};
use bitview_primitives::{Lengths, TypeIndex};
use bitview_types::BlockTxIndex;
use brk_types::{
    Height, OutPoint, OutputType, RawPrevout, RawTx, Sats, SigOps, SigOps32, TxIndex, TxStatus,
    Txid, VSize, Weight, tx_json_capacity, write_confirmed_tx_json,
};
use vecdb::{ReadableVec, VecIndex};

use super::AdjacentRows;
use crate::{Error, OptionData, Query, Result, read_sorted};

/// Scalar facts for a confirmed transaction used when enriching unseen RBF roots.
pub(crate) struct TransactionRbfFacts {
    pub fee: Sats,
    pub vsize: VSize,
    pub value: Sats,
    pub rbf: bool,
}

struct ConfirmedTxBatch {
    sigops: Vec<SigOps32>,
    input_offsets: Vec<(usize, usize)>,
    input_rows: Vec<usize>,
    raw_bytes: Vec<Vec<u8>>,
    output_types: Vec<OutputType>,
    values: Vec<Sats>,
}

impl ConfirmedTxBatch {
    fn parse_raw_txs(&self) -> Result<Vec<RawTx<'_>>> {
        let mut parsed = Vec::with_capacity(self.raw_bytes.len());
        for (k, bytes) in self.raw_bytes.iter().enumerate() {
            let raw_tx = RawTx::parse(bytes)
                .ok_or(Error::Internal("Invalid indexed transaction encoding"))?;
            if self.input_offsets[k].1 != raw_tx.vin_count() {
                return Err(Error::Internal(
                    "input count differs from first_txin_index",
                ));
            }
            parsed.push(raw_tx);
        }
        Ok(parsed)
    }
}

impl Query {
    pub(crate) fn block_txs_json_at_height(
        &self,
        height: Height,
        start_index: BlockTxIndex,
        count: u32,
        guard: &ReadPin,
    ) -> Result<Vec<u8>> {
        let (first, tx_count) = self.block_tx_range(height, guard)?;
        let start: usize = start_index.into();
        if start >= tx_count {
            return Err(Error::OutOfRange(
                "start index past last transaction in block".into(),
            ));
        }
        let count = (count as usize).min(tx_count - start);
        let indices: Vec<TxIndex> = (first + start..first + start + count)
            .map(TxIndex::from)
            .collect();
        let mut out = vec![b'['];
        self.write_transactions_json_at_indices(&indices, guard, &mut out, false)?;
        out.push(b']');
        Ok(out)
    }
    /// The txids of the block at `height`, in block order; errors as [`Self::block_tx_range`].
    pub(crate) fn block_txids_by_height(
        &self,
        height: Height,
        guard: &ReadPin,
    ) -> Result<Vec<Txid>> {
        let (first, tx_count) = self.block_tx_range(height, guard)?;
        let txids = self
            .indexer()
            .vecs()
            .transactions
            .txid
            .collect_range_at(first, first + tx_count);
        if txids.len() != tx_count {
            return Err(Error::Internal("Short block txid read"));
        }
        Ok(txids)
    }
    /// The txid at an in-block offset; `OutOfRange` past the block's last transaction, other
    /// errors as [`Self::block_tx_range`].
    pub(crate) fn block_txid_at_index_by_height(
        &self,
        height: Height,
        index: usize,
        guard: &ReadPin,
    ) -> Result<Txid> {
        let (first, tx_count) = self.block_tx_range(height, guard)?;
        if index >= tx_count {
            return Err(Error::OutOfRange("Transaction index out of range".into()));
        }
        self.indexer()
            .vecs()
            .transactions
            .txid
            .collect_one_at(first + index)
            .ok_or(Error::Internal("Block txid missing"))
    }
    /// Scalar facts for a single confirmed transaction (fee, policy-adjusted vsize, total output
    /// value, BIP-125 signaling), read directly from `TxRow`, `InputRow`, and raw `.blk` bytes
    /// without resolving prevout scripts or constructing a `Transaction`.
    pub(crate) fn transaction_rbf_facts(
        &self,
        tx_index: TxIndex,
        guard: &ReadPin,
    ) -> Result<TransactionRbfFacts> {
        let safe = guard.lengths();
        if tx_index >= safe.tx_index {
            return Err(Error::UnknownTxid);
        }
        let (batch, _) = self.load_confirmed_txs(&[tx_index], None, safe)?;
        let parsed = batch.parse_raw_txs()?;
        let raw_tx = parsed[0];
        let value = Sats::from(raw_tx.total_output_value());
        let fee = if raw_tx.is_coinbase() {
            Sats::ZERO
        } else {
            let total_in: u64 = batch.values.iter().map(|v| **v).sum();
            Sats::from(
                total_in
                    .checked_sub(raw_tx.total_output_value())
                    .ok_or(Error::Internal("Transaction output exceeds input value"))?,
            )
        };
        let vsize = SigOps::from(batch.sigops[0])
            .adjust_vsize(VSize::from(Weight::from(raw_tx.weight())));
        let rbf = raw_tx.vins().any(|vin| vin.sequence < 0xffff_fffe);
        Ok(TransactionRbfFacts {
            fee,
            vsize,
            value,
            rbf,
        })
    }

    pub(crate) fn transaction_json_by_index(
        &self,
        tx_index: TxIndex,
        guard: &ReadPin,
    ) -> Result<Vec<u8>> {
        let mut out = Vec::new();
        self.write_transactions_json_at_indices(&[tx_index], guard, &mut out, false)?;
        Ok(out)
    }

    /// Reads `TxRow`, raw `.blk` bytes, `InputRow`, and optional confirmed statuses for strictly
    /// ascending `sorted` indices within `safe` in two overlapped I/O waves.
    fn load_confirmed_txs(
        &self,
        sorted: &[TxIndex],
        heights: Option<&[Height]>,
        safe: Lengths,
    ) -> Result<(ConfirmedTxBatch, Vec<TxStatus>)> {
        let indexer = self.indexer();
        let rows: Vec<usize> = sorted.iter().map(|tx| tx.to_usize()).collect();
        let first_input_rows = AdjacentRows::new(&rows, safe.tx_index.to_usize());

        // Wave 1: advise every independent tx column and optional confirmed block headers together.
        let columns = &indexer.vecs().transactions;
        columns.total_size.prefetch_all_at(&rows);
        columns.total_sigop_cost.prefetch_all_at(&rows);
        columns
            .first_txin_index
            .prefetch_all_at(first_input_rows.as_slice());
        columns.position.prefetch_all_at(&rows);
        if let Some(heights) = heights {
            self.prefetch_confirmed_statuses(heights);
        }

        let sizes = read_sorted(&*columns.total_size, &rows)?;
        let sigops = read_sorted(&*columns.total_sigop_cost, &rows)?;
        let first_input_vals = read_sorted(&columns.first_txin_index, first_input_rows.as_slice())?;
        let positions = read_sorted(&columns.position, &rows)?;
        let statuses = match heights {
            Some(heights) => self.confirmed_statuses_bounded(heights, safe)?,
            None => Vec::new(),
        };

        let mut input_offsets = Vec::with_capacity(sorted.len());
        let mut input_rows = Vec::new();
        for (first, next) in first_input_rows.spans(&rows, &first_input_vals, safe.txin_index) {
            input_offsets.push((input_rows.len(), next.to_usize() - first.to_usize()));
            input_rows.extend(first.to_usize()..next.to_usize());
        }

        // Wave 2: advise `inputs.{output_type,value}` concurrently with raw `.blk` transaction reads.
        let inputs = &indexer.vecs().inputs;
        let prefetch_end = input_rows.len().min(vecdb::READ_CHUNK_SIZE);
        inputs.output_type.prefetch_all_at(&input_rows[..prefetch_end]);
        inputs.value.prefetch_all_at(&input_rows[..prefetch_end]);

        let places: Vec<_> = positions
            .iter()
            .zip(&sizes)
            .map(|(&position, size)| (position, **size as usize))
            .collect();
        let raw_bytes = indexer.read_tx_bytes_batch(&places)?;
        let output_types = read_sorted(&inputs.output_type, &input_rows)?;
        let values = read_sorted(&*inputs.value, &input_rows)?;

        Ok((
            ConfirmedTxBatch {
                sigops,
                input_offsets,
                input_rows,
                raw_bytes,
                output_types,
                values,
            },
            statuses,
        ))
    }

    /// Zero-copy wire-to-JSON streaming directly into `out`, in the caller's `indices` order.
    /// Skips `bitcoin::Transaction` and `brk_types::Transaction` heap AST construction.
    pub(crate) fn write_transactions_json_at_indices(
        &self,
        indices: &[TxIndex],
        guard: &ReadPin,
        out: &mut Vec<u8>,
        leading_comma: bool,
    ) -> Result<()> {
        if indices.is_empty() {
            return Ok(());
        }
        let safe = guard.lengths();
        if indices.iter().any(|index| *index >= safe.tx_index) {
            return Err(Error::UnknownTxid);
        }

        let len = indices.len();
        let mut order: Vec<usize> = (0..len).collect();
        order.sort_unstable_by_key(|&i| indices[i]);

        let sorted: Vec<TxIndex> = order.iter().map(|&pos| indices[pos]).collect();

        let tx_heights = self.plugins().mappings.tx_heights.load();
        let mut tx_heights = tx_heights.cursor();
        let heights = sorted
            .iter()
            .map(|&tx| tx_heights.get(tx).data())
            .collect::<Result<Vec<Height>>>()?;

        let (batch, statuses) = self.load_confirmed_txs(&sorted, Some(&heights), safe)?;
        let parsed_txs = batch.parse_raw_txs()?;

        // Resolve prevouts into one flat array across the batch (zero per-tx Vec allocs).
        let mut prevouts: Vec<Option<RawPrevout>> = vec![None; batch.input_rows.len()];
        let mut unrevealed = Vec::new();
        for (t, raw_tx) in parsed_txs.iter().enumerate() {
            if raw_tx.is_coinbase() {
                continue;
            }
            let at = batch.input_offsets[t].0;
            for (j, (vin, witness)) in raw_tx.vins().zip(raw_tx.witnesses()).enumerate() {
                let k = at + j;
                let output_type = batch.output_types[k];
                let value = batch.values[k];
                if let Some(script) = revealed_script(output_type, vin.script_sig, witness) {
                    prevouts[k] = Some(RawPrevout { script, value });
                } else {
                    unrevealed.push((k, batch.input_rows[k]));
                }
            }
        }

        // Round 3: resolve unrevealed prevout scripts in sorted (output_type, type_index) order.
        if !unrevealed.is_empty() {
            resolve_unrevealed_prevouts(
                self.indexer(),
                &unrevealed,
                &batch.output_types,
                &batch.values,
                &mut prevouts,
            )?;
        }

        // Invert `order` to emit in the caller's original `indices` order.
        let mut pos_to_sorted = vec![0usize; len];
        for (k, &pos) in order.iter().enumerate() {
            pos_to_sorted[pos] = k;
        }
        let capacity: usize = parsed_txs
            .iter()
            .map(|tx| tx_json_capacity(tx.total_size(), tx.vin_count(), tx.vout_count()))
            .sum();
        out.reserve(capacity);

        for (pos, &k) in pos_to_sorted.iter().enumerate() {
            if leading_comma || pos > 0 {
                out.push(b',');
            }
            let raw_tx = &parsed_txs[k];
            let txid = raw_tx.txid();
            let (at, count) = batch.input_offsets[k];
            write_confirmed_tx_json(
                raw_tx,
                sorted[k],
                &txid,
                batch.sigops[k],
                &statuses[k],
                &prevouts[at..at + count],
                out,
            );
        }
        Ok(())
    }
    /// The block at `height`'s transactions as `(first, count)` in the flat tx vecs, under
    /// `pin`: the published tip block ends at `pin`'s transaction length, never at the writer's
    /// unpublished one. `OutOfRange` past the published tip; `Internal` for boundaries that
    /// are missing, empty or past the published data.
    pub(crate) fn block_tx_range(
        &self,
        height: Height,
        pin: &SafeLengths,
    ) -> Result<(usize, usize)> {
        let safe = pin.lengths();
        check_bound(pin, height, safe.height)?;
        if height >= safe.height {
            return Err(Error::OutOfRange("Block height out of range".into()));
        }
        let txs = block_span(
            &self.indexer().vecs().transactions.first_tx_index,
            height,
            safe,
            safe.tx_index.to_usize(),
        )?;
        let count = Self::block_tx_count(
            TxIndex::from(txs.start),
            TxIndex::from(txs.end),
            safe.tx_index,
        )?;
        Ok((txs.start, count as usize))
    }
}

/// Resolves unrevealed prevout scripts (P2TR, P2A, P2PK, bare multisig, empty, unknown) in
/// sorted `(output_type, type_index)` order for sequential address-store reads.
fn resolve_unrevealed_prevouts(
    indexer: &Indexer<vecdb::Ro>,
    unrevealed: &[(usize, usize)],
    output_types: &[OutputType],
    values: &[Sats],
    prevouts: &mut [Option<RawPrevout>],
) -> Result<()> {
    let inputs = &indexer.vecs().inputs;
    let rows: Vec<usize> = unrevealed.iter().map(|&(_, row)| row).collect();
    inputs.outpoint.prefetch_all_at(&rows);
    inputs.type_index.prefetch_all_at(&rows);
    let outpoints = read_sorted(&*inputs.outpoint, &rows)?;
    let type_indexes = read_sorted(&*inputs.type_index, &rows)?;
    let mut reads: Vec<(usize, OutPoint, OutputType, TypeIndex, Sats)> = unrevealed
        .iter()
        .copied()
        .zip(outpoints.into_iter().zip(type_indexes))
        .map(|((slot, _), (outpoint, type_index))| {
            (slot, outpoint, output_types[slot], type_index, values[slot])
        })
        .collect();
    reads.sort_unstable_by_key(|&(_, _, output_type, type_index, _)| (output_type, type_index));
    let mut scripts = indexer.output_scripts();
    let script_lookups: Vec<(OutputType, TypeIndex)> = reads
        .iter()
        .map(|&(_, _, output_type, type_index, _)| (output_type, type_index))
        .collect();
    scripts.prefetch(&script_lookups);
    for (slot, outpoint, output_type, type_index, value) in reads {
        let script = scripts.get(
            outpoint.tx_index(),
            outpoint.vout(),
            output_type,
            type_index,
            value,
        )?;
        prevouts[slot] = Some(RawPrevout { script, value });
    }
    Ok(())
}
