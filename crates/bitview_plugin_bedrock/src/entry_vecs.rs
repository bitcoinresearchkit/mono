use bitview_traversable::Traversable;
use bitview_vecs::{
    CachedSeries, IndexSources, LazyFiatPerBlock, LazySpotValuePerBlock, import_cached,
};
use brk_error::Result;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::{Database, ReadableBoxedVec, Rw, StorageMode, WritableVec};

use super::{FloorBands, Holding, MeasureId};

/// A version's holdings by the band of its floors spot sat in when they were created.
#[derive(Traversable)]
pub struct EntryVecs<M: StorageMode = Rw> {
    /// Supply created since the second halving (block 420,000) while spot sat in this band of
    /// the version's floors at its creation block, less what has been spent since.
    #[traversable(lead = "Entry supply: the bitcoin that last moved while the price sat in this band.")]
    pub entry_supply: FloorBands<LazySpotValuePerBlock>,
    /// Capital of the supply created since the second halving (block 420,000) while spot sat in
    /// this band of the version's floors at its creation block and not spent since: each unspent
    /// output at its creation price (the band's realized cap).
    #[traversable(lead = "Entry capital: what that bitcoin cost.")]
    pub entry_capital: FloorBands<LazyFiatPerBlock<Cents>>,
    #[traversable(hidden)]
    pub(crate) supply_stored: FloorBands<CachedSeries<Sats, M>>,
    #[traversable(hidden)]
    pub(crate) capital_stored: FloorBands<CachedSeries<Cents, M>>,
}

impl EntryVecs {
    /// `name` is the mode's (`bedrock_awake`); each id names the version's measure before its
    /// floors.
    pub fn import(
        db: &Database,
        name: &str,
        measure: MeasureId,
        version: Version,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Result<Self> {
        let supply_stored = FloorBands::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{name}_entry_supply_{}_sats", id.name_in(measure)),
                version,
                mappings,
            )
        })?;
        let capital_stored = FloorBands::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{name}_entry_capital_{}_cents", id.name_in(measure)),
                version,
                mappings,
            )
        })?;
        Ok(Self {
            entry_supply: FloorBands::from_fn(|id| {
                let band = id.name_in(measure);
                LazySpotValuePerBlock::from_sats_source_named(
                    &format!("{name}_entry_supply_{band}"),
                    &format!("{name}_entry_market_cap_{band}"),
                    version,
                    supply_stored.select(id),
                    mappings,
                    spot_price,
                )
            }),
            entry_capital: FloorBands::from_fn(|id| {
                LazyFiatPerBlock::from_cents_source(
                    &format!("{name}_entry_capital_{}", id.name_in(measure)),
                    version,
                    capital_stored.select(id),
                    mappings,
                )
            }),
            supply_stored,
            capital_stored,
        })
    }

    pub(crate) fn push(&mut self, held: &FloorBands<Holding>) {
        for ((supply, capital), held) in self
            .supply_stored
            .iter_mut()
            .zip(self.capital_stored.iter_mut())
            .zip(held.iter())
        {
            supply.push(held.supply);
            capital.push(held.capital.to_cents());
        }
    }
}
