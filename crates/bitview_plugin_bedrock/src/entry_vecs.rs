use bitview_plugin::SeriesAlias;
use bitview_traversable::Traversable;
use bitview_vecs::{
    CachedSeries, IndexSources, LazyFiatPerBlock, LazyIndexedVec, LazyPerBlock,
    LazySpotValuePerBlock, SpotValue, import_cached,
};
use brk_error::Result;
use brk_types::{Bitcoin, Cents, Dollars, Height, Sats, Version};
use vecdb::{
    Database, Ident, ReadableBoxedVec, ReadableCloneableVec, Rw, StorageMode, UnaryTransform,
    PcoVecValue, WritableVec,
};

use super::{EntryLayerId, EntryLayers, Holding, MeasureId};

/// A version's holdings by the layer it placed their creation block in.
#[derive(Traversable)]
pub struct EntryVecs<M: StorageMode = Rw> {
    /// Supply created at a block the version placed in this layer, by its depth there (a rock
    /// band) or, above the rock, by how much of the measure above it cost spot or less (a slice),
    /// less what has been spent since, each age range of it weighted as the mode weighs it (all of
    /// it unweighted). With the remainder, the supply created before the floors existed, the
    /// layers add up to the mode's supply. Null until a coin can be placed in the layer.
    #[traversable(lead = "Entry supply: the bitcoin that last moved while the price sat in this layer.")]
    pub entry_supply: EntryLayers<LazySpotValuePerBlock>,
    /// Capital of the supply created at a block the version placed in this layer and not spent
    /// since: each unspent output at its creation price (the layer's realized cap), each age range
    /// of it weighted as the mode weighs it (all of it unweighted). With the remainder, the layers
    /// add up to the mode's capital. Null until a coin can be placed in the layer.
    #[traversable(lead = "Entry capital: what that bitcoin cost.")]
    pub entry_capital: EntryLayers<LazyFiatPerBlock<Cents>>,
    #[traversable(hidden)]
    supply_stored: EntryLayers<CachedSeries<Sats, M>>,
    #[traversable(hidden)]
    capital_stored: EntryLayers<CachedSeries<Cents, M>>,
}

/// The supply stored before a coin can be placed in a layer, where nothing is counted yet; its
/// capital there is [`Cents::NAN`]. Their views read both as null.
const UNCOUNTED: Sats = Sats::MAX;

/// Added to the entry series' version: each coin is placed by its creation block's depth and
/// marks at spot, a layer reads null until a coin can be placed in it, and each age range weighs
/// as the mode weighs it.
const ENTRY_VERSION: Version = Version::new(7);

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
        let version = version + ENTRY_VERSION;
        let supply_stored = EntryLayers::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{name}_entry_supply_{}_sats", id.name_in(measure)),
                version,
                mappings,
            )
        })?;
        let capital_stored = EntryLayers::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{name}_entry_capital_{}_cents", id.name_in(measure)),
                version,
                mappings,
            )
        })?;
        Ok(Self {
            entry_supply: EntryLayers::from_fn(|id| {
                let layer = id.name_in(measure);
                supply_view(name, &layer, version, supply_stored.select(id), mappings, spot_price)
            }),
            entry_capital: EntryLayers::from_fn(|id| {
                capital_view(name, &id.name_in(measure), version, capital_stored.select(id), mappings)
            }),
            supply_stored,
            capital_stored,
        })
    }

    /// The `layers` as one: their entry supply and capital summed, null where any is, under
    /// `layer` in the ids; views over their stored series. `name` is the mode's, `version` as
    /// [`Self::import`] had it.
    pub(crate) fn sum(
        &self,
        name: &str,
        layer: &str,
        layers: &[EntryLayerId],
        version: Version,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> (LazySpotValuePerBlock, LazyFiatPerBlock<Cents>) {
        let version = version + ENTRY_VERSION;
        let sats = sum(
            &format!("{}_sum", supply_id(name, layer)),
            version,
            layers.iter().map(|&id| self.supply_stored.select(id)),
            |a, b| if a == UNCOUNTED || b == UNCOUNTED { UNCOUNTED } else { a + b },
        );
        // Cents::NAN, where nothing is counted, carries through the sum.
        let cents = sum(
            &format!("{name}_entry_capital_{layer}_sum"),
            version,
            layers.iter().map(|&id| self.capital_stored.select(id)),
            |a, b| a + b,
        );
        (
            supply_view(name, layer, version, &sats, mappings, spot_price),
            capital_view(name, layer, version, &cents, mappings),
        )
    }

    /// Pushes a block's holdings, None for a layer before a coin can be placed in it.
    pub(crate) fn push(&mut self, held: &EntryLayers<Option<Holding>>) {
        for (held, (supply, capital)) in held
            .iter()
            .zip(self.supply_stored.iter_mut().zip(self.capital_stored.iter_mut()))
        {
            let (sats, cents) = held.map_or((UNCOUNTED, Cents::NAN), |held| {
                (held.supply, held.capital.to_cents())
            });
            supply.push(sats);
            capital.push(cents);
        }
    }
}

/// The `parts` added up by `add`, a view over them.
fn sum<'a, T: PcoVecValue>(
    name: &str,
    version: Version,
    parts: impl Iterator<Item = &'a (impl ReadableCloneableVec<Height, T> + 'a)>,
    add: fn(T, T) -> T,
) -> ReadableBoxedVec<Height, T> {
    parts
        .map(|part| part.read_only_boxed_clone())
        .reduce(|sum, part| {
            LazyIndexedVec::new(name, version, &sum, &part, move |_, a, b| add(a, b))
                .read_only_boxed_clone()
        })
        .expect("parts to sum")
}

/// Bitcoin, null where nothing is counted yet.
struct CountedBitcoin;

impl UnaryTransform<Sats, Bitcoin> for CountedBitcoin {
    #[inline]
    fn apply(sats: Sats) -> Bitcoin {
        if sats == UNCOUNTED { Bitcoin::from(f64::NAN) } else { sats.into() }
    }
}

/// A layer's entry supply (`{name}_entry_supply_{layer}`) in BTC and dollars:
/// [`LazySpotValuePerBlock::from_sats_source_named`] without a market cap, null where nothing is
/// counted yet. `name` is the mode's.
fn supply_view(
    name: &str,
    layer: &str,
    version: Version,
    source: &impl ReadableCloneableVec<Height, Sats>,
    mappings: &IndexSources,
    spot_price: &ReadableBoxedVec<Height, Cents>,
) -> LazySpotValuePerBlock {
    let name = supply_id(name, layer);
    let sats =
        LazyPerBlock::from_height_source::<Ident>(&format!("{name}_sats"), version, source, mappings);
    let btc = LazyPerBlock::from_lazy::<CountedBitcoin, Sats>(&name, version, &sats);
    let usd_source = LazyIndexedVec::new(
        &format!("{name}_usd_source"),
        version,
        &sats.height,
        spot_price,
        |_, sats: Sats, spot| {
            if sats == UNCOUNTED { Dollars::NAN } else { Dollars::from(sats.value_at(spot)) }
        },
    );
    let dollars =
        |id: &str| LazyPerBlock::from_height_source::<Ident>(id, version, &usd_source, mappings);
    SpotValue {
        btc,
        sats,
        usd: dollars(&format!("{name}_usd")),
        market_cap: None,
    }
}

/// Each layer's market-cap id (`{name}_entry_market_cap_{layer}`), served before the entry
/// supply's dollars were listed once as `_usd`: it answers as that id, outside the clients, as no
/// released client had it. `name` is the mode's.
pub(crate) fn market_cap_aliases(
    name: &str,
    measure: MeasureId,
) -> impl Iterator<Item = SeriesAlias> {
    EntryLayerId::ALL.iter().map(move |id| {
        let layer = id.name_in(measure);
        SeriesAlias::server_only(
            format!("{name}_entry_market_cap_{layer}"),
            format!("{}_usd", supply_id(name, &layer)),
        )
    })
}

/// A layer's entry supply id, in BTC; `name` is the mode's.
fn supply_id(name: &str, layer: &str) -> String {
    format!("{name}_entry_supply_{layer}")
}

/// A layer's entry capital (`{name}_entry_capital_{layer}`), null where nothing is counted yet.
/// `name` is the mode's.
fn capital_view(
    name: &str,
    layer: &str,
    version: Version,
    source: &impl ReadableCloneableVec<Height, Cents>,
    mappings: &IndexSources,
) -> LazyFiatPerBlock<Cents> {
    LazyFiatPerBlock::from_cents_source(
        &format!("{name}_entry_capital_{layer}"),
        version,
        source,
        mappings,
    )
}
