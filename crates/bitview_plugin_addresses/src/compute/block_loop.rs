use std::{
    mem,
    ops::{ControlFlow, Range},
};

use bitview_cohort::{AddressType, AddressTypeId, AmountRange};
use bitview_compute::WRITE_INTERVAL;
use bitview_distribution::readers::{BatchColumns, BlockBounds, ColumnReaders, index_range};
use bitview_plugin_indexer::{Indexer, genesis_output, overwritten_output};
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::{AddrTypeId, ByAddrType, Count, TypeIndex};
use bitview_vecs::PerBlockCumulativeRolling;
use brk_error::{OptionData, Result};
use brk_exit::Exit;
use brk_types::{Cents, Height, OutputType, Sats, TxIndex};
use rayon::prelude::*;
use tracing::{info, warn};
use vecdb::{AnyVec, ReadableVec, Stamp, VecIndex, unlikely};

use super::{AddrReaders, Workspace};
use crate::{
    Vecs,
    addr::{AddrMetricsState, AddrStateVecs, AddressVecs, Calendar, Changed, MemberState, SHARDS},
    balance::Balances,
    block::{
        AddrCache, AddrStore, AddrTypeLookup, BulkAddrCache, BulkShardLookup, ExposedLookup,
        Outflow, ShardBlocks, TransferAddressCache, TxCounts, TypeBlock, process_inputs,
        process_lost, process_outputs, process_received, process_sent,
    },
    compute::write::{UnpublishedState, write},
    exposure::Exposure,
    state::{AddrCohortState, AddrStates, BalanceTables, CohortLog},
};

/// A batch's per-block series values and band updates, deferred to run beside the next batch's
/// loading and grouping, which read neither the bands nor the series.
struct PendingApply {
    first_height: usize,
    /// The counters the batch's shards started from.
    base: AddrMetricsState,
    ids: Vec<Option<AddressTypeId>>,
    processed: Vec<(CohortLog, Option<MemberState>)>,
    /// Each block's outputs paying an address the same transaction spends from.
    direct_reuse: Vec<Count>,
    outflows: Vec<Outflow>,
}

impl PendingApply {
    /// Each block in order: its cohort changes into the bands, then every series' value.
    #[allow(
        clippy::too_many_arguments,
        reason = "disjoint borrows of `Vecs`: the next batch's shards read `vecs.state` beside it"
    )]
    fn apply(
        self,
        all: &mut AddressVecs,
        types: &mut AddressType<AddressVecs>,
        exposure: &mut Exposure,
        balances: &mut Balances,
        reuse_total: &mut PerBlockCumulativeRolling<Count>,
        amount_range: &mut AmountRange<AddrCohortState>,
        tables: &mut BalanceTables,
        prices: &[Cents],
    ) {
        let Self {
            first_height,
            base,
            ids,
            processed,
            direct_reuse,
            outflows,
        } = self;
        let block_count = direct_reuse.len();
        let mut metrics = base.clone();
        let mut exposed_supply = base.all().exposed.supply;
        for (offset, (direct_reuse, outflow)) in direct_reuse.into_iter().zip(outflows).enumerate()
        {
            let height = first_height + offset;
            if unlikely(height.is_multiple_of(100)) {
                info!("Computing address metrics at block {height}...");
            }
            metrics.clone_from(&base);
            for (id, blocks) in ids.iter().zip(processed.chunks(block_count)) {
                if let (Some(id), (cohorts, Some(member))) = (*id, &blocks[offset]) {
                    cohorts.apply_to(amount_range, tables, id);
                    metrics.add_member_delta(id, *member, &base);
                }
            }
            let root = metrics.all();
            all.push(&root);
            for (member, member_state) in types.iter_mut().zip(metrics.types.iter()) {
                member.push(member_state);
            }
            debug_assert_eq!(
                tables.exposed.totals().1,
                u64::from(root.exposed.supply),
                "the exposed balances hold the exposed supply at {height}"
            );
            debug_assert_eq!(
                tables.breakdown.totals(),
                (root.funded, u64::from(root.supply)),
                "the breakdown holds every funded address and the address supply at {height}"
            );
            let ranking = tables.exposed.ranking(root.exposed.supply);
            exposure.push(&root, exposed_supply, outflow, ranking, prices[height]);
            exposed_supply = root.exposed.supply;
            balances.push(amount_range, prices[height]);
            reuse_total.push_block(direct_reuse);
            amount_range
                .iter_mut()
                .for_each(|state| state.inner.reset_block());
        }
    }
}

/// A BIP30-overwritten coinbase output, removed from its P2PK65 address without a spend.
struct Lost {
    height: usize,
    type_index: TypeIndex,
    value: Sats,
    creation_price: Cents,
}

/// Flush the address cache early once it holds this many addresses (checked after each batch):
/// it bounds the cache's tables (about 57 bytes a slot) however busy the chain gets. Run alone to
/// ~970,750 blocks (16 GB Mac mini, external SSD), the plugin takes 556 s and peaks at 8.4 GiB;
/// 32M takes 552 s and 9.8 GiB, 16M 632 s and 7.2 GiB.
const MAX_CACHED_ADDRS: usize = 24_000_000;

/// Mode-specific store operations plugged into the single shared block driver [`run_blocks`].
trait BatchStore: ExposedLookup + Send + Sync {
    type Lane<'a>: AddrStore + Send
    where
        Self: 'a;

    /// Prepares this store for the next batch of blocks starting at `first_addr_indexes`.
    fn begin_batch(
        &mut self,
        columns: &BatchColumns,
        first_addr_indexes: &ByAddrType<TypeIndex>,
        state: &AddrStateVecs,
    ) -> Result<()>;

    /// Returns one `(output_type, lane)` per `(shard, output_type)` in shard-major order.
    fn lanes(&mut self) -> Vec<(OutputType, Self::Lane<'_>)>;

    /// Whether [`run_blocks`] should stop after the current batch completes.
    fn should_break(&self, exit: &Exit) -> bool;
}

struct IncrementalStore<'a> {
    cache: &'a mut AddrCache,
    readers: AddrReaders,
}

impl ExposedLookup for IncrementalStore<'_> {
    #[inline]
    fn exposing_tx(&self, output_type: OutputType, type_index: TypeIndex) -> Option<TxIndex> {
        self.cache.exposing_tx(output_type, type_index)
    }
}

impl BatchStore for IncrementalStore<'_> {
    type Lane<'a>
        = AddrTypeLookup<'a>
    where
        Self: 'a;

    fn begin_batch(
        &mut self,
        columns: &BatchColumns,
        first_addr_indexes: &ByAddrType<TypeIndex>,
        state: &AddrStateVecs,
    ) -> Result<()> {
        self.cache.load_addresses(
            columns
                .output_types
                .iter()
                .copied()
                .zip(columns.output_indexes.iter().copied())
                .chain(
                    columns
                        .input_types
                        .iter()
                        .copied()
                        .zip(columns.input_indexes.iter().copied()),
                ),
            first_addr_indexes,
            &self.readers,
            state,
        );
        Ok(())
    }

    fn lanes(&mut self) -> Vec<(OutputType, Self::Lane<'_>)> {
        self.cache
            .shards_mut()
            .map(|(output_type, addrs, exposed_by)| {
                (output_type, AddrTypeLookup::new(addrs, exposed_by))
            })
            .collect()
    }

    fn should_break(&self, _exit: &Exit) -> bool {
        self.cache.len() >= MAX_CACHED_ADDRS
    }
}

struct BulkStore {
    bulk: BulkAddrCache,
}

impl ExposedLookup for BulkStore {
    #[inline]
    fn exposing_tx(&self, output_type: OutputType, type_index: TypeIndex) -> Option<TxIndex> {
        self.bulk.exposing_tx(output_type, type_index)
    }
}

impl BatchStore for BulkStore {
    type Lane<'a>
        = BulkShardLookup<'a>
    where
        Self: 'a;

    fn begin_batch(
        &mut self,
        _columns: &BatchColumns,
        _first_addr_indexes: &ByAddrType<TypeIndex>,
        _state: &AddrStateVecs,
    ) -> Result<()> {
        self.bulk.flush_pending_spools()?;
        self.bulk.clear_exposed();
        Ok(())
    }

    fn lanes(&mut self) -> Vec<(OutputType, Self::Lane<'_>)> {
        self.bulk.shard_lookups()
    }

    fn should_break(&self, exit: &Exit) -> bool {
        exit.is_shutting_down()
    }
}

/// Read-only chain context shared by every batch of a replay.
#[derive(Clone, Copy)]
pub struct ReplayEnv<'a> {
    pub indexer: &'a Indexer,
    pub mappings: &'a MappingsVecs,
    pub prices: &'a [Cents],
    pub exit: &'a Exit,
}

/// Shared batch-pipelined block replay driver used by both [`process_chunk`] (incremental) and
/// [`process_bulk_from_zero`] (from-zero bulk). Returns the next height after the last completed
/// batch.
fn run_blocks<S: BatchStore>(
    vecs: &mut Vecs,
    addr_states: &mut AddrStates,
    env: ReplayEnv<'_>,
    columns: &mut ColumnReaders<'_, true>,
    store: &mut S,
    blocks: Range<usize>,
) -> Result<usize> {
    let ReplayEnv {
        indexer,
        mappings,
        prices,
        exit,
    } = env;
    let start_usize = blocks.start;
    let end_usize = blocks.end;

    let height_to_first_tx_index = &indexer.vecs().transactions.first_tx_index;
    let tx_index_to_output_count = &mappings.tx_index.output_count;
    let tx_index_to_input_count = &mappings.tx_index.input_count;

    let height_to_first_tx_index_vec: Vec<TxIndex> = height_to_first_tx_index.collect_range_at(
        start_usize,
        (end_usize + 1).min(height_to_first_tx_index.len()),
    );

    let lost = blocks
        .clone()
        .filter_map(|height| {
            let (origin, supply) = overwritten_output(Height::from(height))?;
            Some((height, origin, supply.value))
        })
        .map(|(height, origin, value)| -> Result<Lost> {
            let vecs = indexer.vecs();
            let coinbase = vecs
                .transactions
                .first_tx_index
                .collect_one(origin)
                .data()?;
            let output = vecs
                .transactions
                .first_txout_index
                .collect_one(coinbase)
                .data()?
                .get();
            debug_assert_eq!(
                vecs.outputs.output_type.collect_one(output),
                Some(OutputType::P2PK65)
            );
            Ok(Lost {
                height,
                type_index: vecs.outputs.type_index.collect_one(output).data()?,
                value,
                creation_price: prices[usize::from(origin)],
            })
        })
        .collect::<Result<Vec<_>>>()?;

    let years = mappings
        .height
        .year1
        .collect_range_at(start_usize, end_usize)
        .into_iter()
        .map(VecIndex::to_usize)
        .collect::<Vec<_>>();
    let year_starts = mappings.first_height.year1.collect();
    let tx_count = indexer.vecs().transactions.txid.len();

    // Each type's first address index per block of the range, for telling new addresses apart.
    let addrs = &indexer.vecs().addrs;
    macro_rules! first_indexes {
        ($(($variant:ident, $field:ident, $length:ident, $index:path, $bytes:path)),+ $(,)?) => {
            ByAddrType {
                $($field: addrs
                    .$field
                    .first_index
                    .collect_range_at(start_usize, end_usize)
                    .into_iter()
                    .map(|index| TypeIndex::from(index.to_usize()))
                    .collect::<Vec<_>>(),)+
            }
        };
    }
    let first_indexes = bitview_primitives::with_address_storage_types!(first_indexes);

    let bounds = BlockBounds::new(indexer, blocks);
    let mut next = end_usize;
    let mut pending: Option<PendingApply> = None;
    columns.for_each_batch(&bounds, |batch, columns| {
        let offset = batch.blocks.start - start_usize;
        let end_offset = batch.blocks.end - start_usize;
        let BatchColumns {
            output_values,
            output_types,
            output_indexes,
            input_values,
            input_heights,
            input_types,
            input_indexes,
            // Address templates are never unspendable.
            output_unspendable: _,
            unknown_spent: _,
        } = columns;

        let first_addr_indexes = ByAddrType::from_fn(|id| id.select(&first_indexes)[offset]);

        let previous = pending.take();
        let (all, types, exposure, balances, reuse_total) = (
            &mut vecs.all,
            &mut vecs.types,
            &mut vecs.exposure,
            &mut vecs.balances,
            &mut vecs.direct_reuse,
        );
        let amount_range = &mut addr_states.amount_range;
        let tables = &mut addr_states.tables;
        let state = &vecs.state;
        let (_, prepared) = rayon::join(
            || {
                if let Some(previous) = previous {
                    previous.apply(
                        all,
                        types,
                        exposure,
                        balances,
                        reuse_total,
                        amount_range,
                        tables,
                        prices,
                    );
                }
            },
            || -> Result<_> {
                store.begin_batch(columns, &first_addr_indexes, state)?;

                // Group each block's outputs and inputs by address, blocks in parallel.
                let groups = batch
                    .blocks
                    .clone()
                    .into_par_iter()
                    .map(|height| {
                        let offset = height - start_usize;
                        let transactions = index_range(
                            &height_to_first_tx_index_vec,
                            offset,
                            offset + 1,
                            tx_count,
                        );
                        let txs = TxCounts::read(
                            transactions,
                            tx_index_to_input_count,
                            tx_index_to_output_count,
                        );
                        let output_range = batch.block_outputs(height);
                        // Omit this block's coinbase, including coinbase-only blocks.
                        let input_range = batch.block_spends(height);
                        let mut blocks = ShardBlocks::default();
                        process_inputs(
                            &mut blocks,
                            txs.input_txs().skip(1),
                            &input_values[input_range.clone()],
                            &input_types[input_range.clone()],
                            &input_indexes[input_range.clone()],
                            &input_heights[input_range],
                            prices,
                        );
                        let direct_reuse = process_outputs(
                            &mut blocks,
                            txs.output_txs(),
                            &output_values[output_range.clone()],
                            &output_types[output_range.clone()],
                            &output_indexes[output_range],
                        );
                        (blocks, direct_reuse, txs)
                    })
                    .collect::<Vec<_>>();
                // Every shard of every type is a lane holding its blocks side by side.
                let block_count = batch.blocks.len();
                let mut lanes = Vec::new();
                lanes.resize_with(
                    SHARDS * AddrTypeId::ALL.len() * block_count,
                    TypeBlock::default,
                );
                let mut direct_reuse = Vec::with_capacity(block_count);
                let mut txs = Vec::with_capacity(block_count);
                for (offset, (blocks, count, counts)) in groups.into_iter().enumerate() {
                    let blocks = blocks.into_iter().flat_map(|shard| shard.into_iter());
                    for (lane, (_, block)) in blocks.enumerate() {
                        lanes[lane * block_count + offset] = block;
                    }
                    direct_reuse.push(count);
                    txs.push(counts);
                }
                Ok((lanes, direct_reuse, txs))
            },
        );
        let (mut lanes, direct_reuse, txs) = prepared?;
        let block_count = batch.blocks.len();

        // Each address touches only its own state, so every shard of every type runs apart from
        // the same base metrics; cohort changes are logged per block and applied below in order.
        let block_prices = &prices[batch.blocks.clone()];
        let block_years = &years[offset..end_offset];
        let mut base = addr_states.metrics.clone();
        base.reset_per_block();
        let base = &base;
        let mut processed = Vec::new();
        processed.resize_with(lanes.len(), Default::default);
        let ids: Vec<Option<AddressTypeId>> = store
            .lanes()
            .into_iter()
            .zip(lanes.chunks_mut(block_count))
            .zip(processed.chunks_mut(block_count))
            .collect::<Vec<_>>()
            .into_par_iter()
            .map(|(((output_type, mut lookup), blocks), processed)| {
                let id = AddressTypeId::from_output_type(output_type);
                let member = id.map(|id| *id.select(&base.types));
                let block_first = &first_indexes.get_unwrap(output_type)[offset..end_offset];
                process_shard(
                    output_type,
                    &mut lookup,
                    block_first,
                    blocks,
                    batch.blocks.start,
                    block_prices,
                    block_years,
                    &year_starts,
                    member,
                    &lost,
                    processed,
                );
                id
            })
            .collect();

        // The transaction that exposed each address is known once every shard is done.
        let outflows = batch
            .blocks
            .clone()
            .into_par_iter()
            .zip(&txs)
            .map(|(height, txs)| Outflow::of_block(height, batch, columns, txs, store))
            .collect::<Vec<_>>();

        // The next batch's shards start from this one's last counters: set now, from each lane's
        // state after its last block; the per-block values and bands follow beside it.
        let mut last = base.clone();
        for (id, blocks) in ids.iter().zip(processed.chunks(block_count)) {
            if let (Some(id), (_, Some(member))) = (*id, &blocks[block_count - 1]) {
                last.add_member_delta(id, *member, base);
            }
        }
        addr_states.metrics = last;
        pending = Some(PendingApply {
            first_height: batch.blocks.start,
            base: base.clone(),
            ids,
            processed,
            direct_reuse,
            outflows,
        });

        if store.should_break(exit) {
            next = batch.blocks.end;
            return Ok(ControlFlow::Break(()));
        }
        Ok(ControlFlow::Continue(()))
    })?;

    if let Some(pending) = pending {
        pending.apply(
            &mut vecs.all,
            &mut vecs.types,
            &mut vecs.exposure,
            &mut vecs.balances,
            &mut vecs.direct_reuse,
            &mut addr_states.amount_range,
            &mut addr_states.tables,
            prices,
        );
    }
    Ok(next)
}

/// Process `blocks` until the address cache is full, flush, and return the next height. The
/// protected `tail` is written with its undo, and its address state stays staged until the
/// update's publication: at most a few blocks' changes, while the bulk of a catch-up writes its
/// state at once (address stats answer 503 until such an update publishes).
pub fn process_chunk(
    vecs: &mut Vecs,
    addr_states: &mut AddrStates,
    env: ReplayEnv<'_>,
    workspace: &mut Workspace<'_>,
    blocks: Range<usize>,
    tail: bool,
) -> Result<usize> {
    let exit = env.exit;
    let end_usize = blocks.end;
    let state_readers = AddrReaders::new(&vecs.state);
    let Workspace {
        columns,
        addresses: cache,
    } = workspace;
    let next = {
        let mut store = IncrementalStore {
            cache,
            readers: state_readers,
        };
        run_blocks(vecs, addr_states, env, columns, &mut store, blocks)?
    };
    let last_height = Height::from(next - 1);
    let _lock = exit.lock();
    let finished = tail && next == end_usize;
    // A failure before the state is written leaves its changed buffers for the next update to discard.
    let unpublished = vecs.unpublished_state.insert(UnpublishedState {
        stamp: Stamp::from(last_height),
        with_changes: tail,
        changed: finished.then(Changed::new),
        published: false,
        tables: Some(addr_states.tables.clone()),
    });
    cache.flush_into(&mut vecs.state, unpublished.changed.as_mut())?;
    // Every write of the tail keeps its changes, so a reorg can roll back across early flushes.
    write(vecs, addr_states, last_height, tail, finished)?;
    if !finished {
        vecs.db.flush();
    }

    Ok(next)
}

/// From-zero bulk pass over `0..end_usize`: keeps all currently funded addresses and 1-bit
/// multi-TXO flags in RAM, spools emptied addresses to per-stripe unlinked tempfiles (~17 GB
/// transient headroom in `plugins/addresses`), flushes only the per-block series every
/// `WRITE_INTERVAL`, and writes `vecs.state` sequentially once at `end_usize`. Returns `Ok(true)`
/// if the bulk pass ran, or `Ok(false)` if any address type exceeds `BulkAddrCache::MAX_TYPE_COUNT`
/// so the caller falls back to the incremental path. Clean exit mid-pass leaves
/// `checkpoint_len() == 0` (restarting addresses from 0 on next launch, up to ~274 s isolated /
/// ~815 s in full compute) and unlinks all tempfiles automatically.
pub fn process_bulk_from_zero(
    vecs: &mut Vecs,
    addr_states: &mut AddrStates,
    env: ReplayEnv<'_>,
    columns: &mut ColumnReaders<'_, true>,
    end_usize: usize,
) -> Result<bool> {
    let ReplayEnv { indexer, exit, .. } = env;
    debug_assert!(end_usize > 0);

    let addrs = &indexer.vecs().addrs;
    macro_rules! end_totals {
        ($(($variant:ident, $field:ident, $length:ident, $index:path, $bytes:path)),+ $(,)?) => {
            ByAddrType {
                $($field: addrs
                    .$field
                    .first_index
                    .collect_one_at(end_usize)
                    .map_or_else(|| addrs.$field.bytes.len(), VecIndex::to_usize),)+
            }
        };
    }
    let totals = bitview_primitives::with_address_storage_types!(end_totals);
    if let Some((addr_type, count)) = BulkAddrCache::exceeding_limit(&totals) {
        warn!(
            "Addresses bulk from zero skipped: {addr_type:?} count {count} exceeds {}; using incremental path",
            BulkAddrCache::MAX_TYPE_COUNT
        );
        return Ok(false);
    }
    info!("Addresses bulk from zero: 0..{end_usize}");
    let genesis_addr = indexer
        .vecs()
        .outputs
        .output_type
        .collect_one_at(0)
        .filter(|ot| ot.is_addr());

    let mut store = BulkStore {
        bulk: BulkAddrCache::new(vecs.db.path(), totals, genesis_addr)?,
    };
    let mut from = 0;
    while from < end_usize {
        let chunk_end = end_usize.min(from + WRITE_INTERVAL);
        let next = run_blocks(vecs, addr_states, env, columns, &mut store, from..chunk_end)?;
        exit.park_if_shutting_down();
        debug_assert_eq!(next, chunk_end);
        from = next;
        // Keep per-block series buffers bounded; `state`/`caps`/`tables` stay stamped at 0 until
        // the bulk finishes, so a clean exit mid-pass resets cleanly on restart.
        if from < end_usize {
            info!("Addresses bulk from zero: series flush at {from}");
            {
                let _lock = exit.lock();
                vecs.loop_vecs_mut()
                    .try_for_each(|v| v.write().map(drop))?;
            }
            exit.park_if_shutting_down();
        }
    }

    exit.park_if_shutting_down();
    let last_height = Height::from(end_usize - 1);
    let _lock = exit.lock();
    info!("Addresses bulk from zero: reducing final state at {end_usize}");
    store.bulk.flush_into(&mut vecs.state)?;
    vecs.unpublished_state = Some(UnpublishedState {
        stamp: Stamp::from(last_height),
        with_changes: false,
        changed: None,
        published: false,
        tables: Some(addr_states.tables.clone()),
    });
    write(vecs, addr_states, last_height, false, false)?;
    vecs.db.flush();
    info!("Addresses bulk from zero: flushed final state at {end_usize}");
    Ok(true)
}

/// Apply one shard of an address type's blocks in order: per block its transaction counts,
/// receives, then spends (the block-level convention the README states). `member` is the type's
/// counters (none for P2A) the shard starts from. Writes each block's cohort changes and the
/// member after it to `processed`, and each hidden address's exposing transaction to `exposed_by`.
#[allow(clippy::too_many_arguments)]
fn process_shard(
    output_type: OutputType,
    lookup: &mut impl AddrStore,
    first_indexes: &[TypeIndex],
    blocks: &mut [TypeBlock],
    first_height: usize,
    prices: &[Cents],
    years: &[usize],
    year_starts: &[Height],
    mut member: Option<MemberState>,
    lost: &[Lost],
    processed: &mut [(CohortLog, Option<MemberState>)],
) {
    let lost = if output_type == OutputType::P2PK65 {
        lost
    } else {
        &[]
    };
    let mut transfers = TransferAddressCache::default();
    for (offset, (height, (((block, &price), &year), processed))) in (first_height..)
        .zip(blocks.iter_mut().zip(prices).zip(years).zip(processed))
        .enumerate()
    {
        lookup.set_block_first_index(first_indexes[offset]);
        let calendar = Calendar {
            height: Height::from(height),
            year,
            starts: year_starts,
        };
        let TypeBlock {
            mut received,
            spends,
            sent_txs,
        } = mem::take(block);
        if let Some(member) = &mut member {
            member.reset_per_block();
        }
        lookup.update_tx_counts(&received, sent_txs);
        // The genesis output never enters the UTXO set: its address is seen in the block and paid
        // nothing, after the counts give it the record every new address takes. Only the address
        // API adds the output back (`Query::addr`).
        if genesis_output(calendar.height).is_some() {
            received.clear();
            lookup.finish_genesis();
        }
        transfers.prepare(received.keys().copied());
        let mut cohorts = CohortLog::with_capacity(received.len() + spends.len());
        process_received(
            received,
            &mut cohorts,
            lookup,
            price,
            output_type,
            member.as_mut(),
            &calendar,
        );
        process_sent(
            &spends,
            &mut cohorts,
            lookup,
            price,
            output_type,
            member.as_mut(),
            &mut transfers,
            &calendar,
        );
        // The duplicate coinbase pays the overwritten output's address in this block, so by now
        // the address is in this shard's map exactly when the shard owns it.
        for lost in lost.iter().filter(|lost| lost.height == height) {
            if !lookup.contains(lost.type_index) {
                continue;
            }
            process_lost(
                lost.type_index,
                lost.value,
                lost.creation_price,
                &mut cohorts,
                lookup,
                output_type,
                member.as_mut(),
                &calendar,
            );
        }
        *processed = (cohorts, member);
    }
}
