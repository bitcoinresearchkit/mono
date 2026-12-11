use bitview_distribution::{
    families::CumulativeQuantity,
    metrics::{CohortSupply, StoredUtxos},
};
use bitview_plugin::SeriesAlias;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_primitives::Count;
use bitview_traversable::Traversable;
use bitview_vecs::{LazyWindowStartVec, market_cap_name, shapes::Windows};
use brk_error::Result;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::{Database, ReadableBoxedVec, ReadableVec, Rw, StorageMode};

const NAME: &str = "post_quantum_script";

/// The outputs the indexer flags as post-quantum scripts, named as the type cohorts are
/// (`post_quantum_script_supply` beside `unknown_script_supply`).
#[derive(Traversable)]
pub struct PostQuantumVecs<M: StorageMode = Rw> {
    pub supply: CohortSupply<M>,
    pub utxos: StoredUtxos<M>,
    /// Number of post-quantum script outputs created in each block.
    #[traversable(lead = "Outputs of this kind: how many were made in each block.")]
    pub outputs: CumulativeQuantity<Count, M>,
}

/// The supply's market-cap id, served before its dollars were listed once as `_usd`: it answers
/// as that id, outside the clients, as no released client had it.
pub fn aliases() -> Vec<SeriesAlias> {
    let supply = format!("{NAME}_supply");
    vec![SeriesAlias::server_only(market_cap_name(&supply), format!("{supply}_usd"))]
}

#[derive(Default)]
pub struct PostQuantumState {
    pub supply: Sats,
    pub utxo_count: u64,
    pub created: u64,
    pub spent: u64,
}

impl PostQuantumState {
    /// An output made; one that can never be spent counts as made only.
    #[inline(always)]
    pub fn receive(&mut self, value: Sats, spendable: bool) {
        self.created += 1;
        if spendable {
            self.supply += value;
            self.utxo_count += 1;
        }
    }

    #[inline(always)]
    pub fn spend(&mut self, value: Sats) {
        self.supply -= value;
        self.utxo_count -= 1;
        self.spent += 1;
    }

    pub fn reset_block(&mut self) {
        self.created = 0;
        self.spent = 0;
    }
}

impl PostQuantumVecs {
    pub fn import(
        db: &Database,
        version: Version,
        mappings: &MappingsVecs,
        windows: &Windows<&LazyWindowStartVec>,
        spot: &ReadableBoxedVec<Height, Cents>,
        all_supply: &ReadableBoxedVec<Height, Sats>,
    ) -> Result<Self> {
        let name = |metric: &str| format!("{NAME}_{metric}");
        let mut supply = CohortSupply::import(
            db,
            &name("supply"),
            version,
            mappings,
            windows,
            spot,
            all_supply,
        )?;
        // Its dollar value is `post_quantum_script_supply_usd` alone.
        supply.total.value.market_cap = None;
        Ok(Self {
            supply,
            utxos: StoredUtxos::import(db, name, version, mappings, windows)?,
            outputs: CumulativeQuantity::import(
                db,
                &name("output_count"),
                version,
                mappings,
                windows,
            )?,
        })
    }

    pub fn push(&mut self, state: &PostQuantumState) {
        self.supply.total.push(state.supply);
        self.utxos
            .push((Count::from(state.utxo_count), Count::from(state.spent)));
        self.outputs.push_block(Count::from(state.created));
    }

    /// The state at the end of block `previous`, `None` without that block.
    pub fn restore(&self, state: &mut PostQuantumState, previous: Height) -> Option<()> {
        *state = PostQuantumState {
            supply: self.supply.total.stored.collect_one(previous)?,
            utxo_count: u64::from(self.utxos.count.stored.collect_one(previous)?),
            ..Default::default()
        };
        Some(())
    }
}
