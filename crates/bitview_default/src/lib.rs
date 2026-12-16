#![doc = include_str!("../README.md")]

use bitview_plugin::PluginSet;
use bitview_plugin_addresses::Vecs as Addresses;
use bitview_plugin_age::Vecs as Age;
use bitview_plugin_bedrock::Vecs as Bedrock;
use bitview_plugin_blocks::Vecs as Blocks;
use bitview_plugin_coinflow::Vecs as Coinflow;
use bitview_plugin_cointime::Vecs as Cointime;
use bitview_plugin_entry::Vecs as Entry;
use bitview_plugin_exposed::Vecs as Exposed;
use bitview_plugin_holders::Vecs as Holders;
use bitview_plugin_indexer::Indexer;
use bitview_plugin_inputs::Vecs as Inputs;
use bitview_plugin_mappings::Vecs as Mappings;
use bitview_plugin_market::Vecs as Market;
use bitview_plugin_mining::Vecs as Mining;
use bitview_plugin_op_return::Vecs as OpReturn;
use bitview_plugin_outputs::Vecs as Outputs;
use bitview_plugin_patoshi::Vecs as Patoshi;
use bitview_plugin_pools::Vecs as Pools;
use bitview_plugin_price::Vecs as Price;
use bitview_plugin_profitability::Vecs as Profitability;
use bitview_plugin_rarity_meter::Vecs as RarityMeter;
use bitview_plugin_silent_payments::Vecs as SilentPayments;
use bitview_plugin_supply::Vecs as Supply;
use bitview_plugin_transactions::Vecs as Transactions;
use bitview_plugin_utxo_set::Vecs as UtxoSet;
use bitview_plugin_utxos::Vecs as Utxos;
use bitview_traversable::Traversable;
use bitview_vecs::OpenDayBook;
use vecdb::{Rw, StorageMode};

#[cfg(feature = "bench-cpu")]
mod aside;
mod compute;
mod dispatch;
mod import;
pub mod serial;
mod timing;

#[cfg(feature = "bench-cpu")]
pub use aside::Aside;

/// The stack of every thread a plugin imports or computes on: the plugins' frames outgrow the
/// default 2 MiB. Virtual memory: only the pages a thread touches are committed.
const STACK_SIZE: usize = 8 * 1024 * 1024;

/// Builds rayon's global pool, before anything uses it. The composition computes on its
/// workers, and a worker waiting in a join runs the plugin it steals on top of its own stack.
///
/// # Panics
/// Panics if rayon's global pool already exists.
pub fn build_thread_pool() {
    rayon::ThreadPoolBuilder::new()
        .stack_size(STACK_SIZE)
        .build_global()
        .expect("rayon's global pool is built once, before any use");
}

/// Plugins in pipeline order, dependencies first: the first plugin publishing a shared id serves it.
#[derive(PluginSet, Traversable)]
pub struct DefaultPlugins<M: StorageMode = Rw> {
    #[plugin_set(has = bitview_plugin_indexer::HasIndexer<M>)]
    indexer: Box<Indexer<M>>,
    #[plugin_set(has = bitview_plugin_mappings::HasMappings<M>)]
    mappings: Box<Mappings<M>>,
    #[plugin_set(has = bitview_plugin_price::HasPrice<M>)]
    price: Box<Price<M>>,
    #[plugin_set(has = bitview_plugin_blocks::HasBlocks<M>)]
    blocks: Box<Blocks<M>>,
    #[plugin_set(has = bitview_plugin_inputs::HasInputs<M>)]
    inputs: Box<Inputs<M>>,
    #[plugin_set(has = bitview_plugin_outputs::HasOutputs<M>)]
    outputs: Box<Outputs<M>>,
    #[plugin_set(has = bitview_plugin_transactions::HasTransactions<M>)]
    transactions: Box<Transactions<M>>,
    #[plugin_set(has = bitview_plugin_mining::HasMining<M>)]
    mining: Box<Mining<M>>,
    op_return: Box<OpReturn<M>>,
    // Scanning data for wallets, not series: off the tree.
    #[plugin_set(has = bitview_plugin_silent_payments::HasSilentPayments<M>)]
    #[traversable(hidden)]
    silent_payments: Box<SilentPayments<M>>,
    #[plugin_set(has = bitview_plugin_pools::HasPools<M>)]
    pools: Box<Pools<M>>,
    patoshi: Box<Patoshi<M>>,
    // A stored input of the addresses' exposed series, not a series of its own: off the tree.
    #[traversable(hidden)]
    exposed: Box<Exposed<M>>,
    #[plugin_set(has = bitview_plugin_utxo_set::HasUtxoSet<M>)]
    utxo_set: Box<UtxoSet<M>>,
    market: Box<Market<M>>,
    #[plugin_set(has = bitview_plugin_age::HasAge<M>)]
    age: Box<Age<M>>,
    utxos: Box<Utxos<M>>,
    #[plugin_set(has = bitview_plugin_addresses::HasAddresses<M>)]
    addresses: Box<Addresses<M>>,
    holders: Box<Holders<M>>,
    entry: Box<Entry<M>>,
    profitability: Box<Profitability<M>>,
    supply: Box<Supply<M>>,
    #[plugin_set(has = bitview_plugin_cointime::HasCointime<M>)]
    cointime: Box<Cointime<M>>,
    #[plugin_set(has = bitview_plugin_coinflow::HasCoinflow<M>)]
    coinflow: Box<Coinflow<M>>,
    bedrock: Box<Bedrock<M>>,
    rarity_meter: Box<RarityMeter<M>>,
    /// The day series' open days, published with each commit.
    #[plugin_set(skip)]
    open_days: M::WriteOnly<OpenDayBook>,
}
