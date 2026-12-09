use std::collections::BTreeMap;

use bitview_traversable::{AnyExportableVec, Fragment, MetadataFragment, Traversable, TreeNode};
use bitview_vecs::{IndexSources, LazyFiatPerBlock, LazyPerBlock, LazySpotValuePerBlock, Price};
use brk_types::{Cents, Height, Version};
use vecdb::ReadableBoxedVec;

use super::{
    ENTRY_VERSION, EntryLayerId, Levels, LossPercentileId, MeasureVecs, capital_view, supply_view,
};

/// The supply version's floor series under the ids they were first published with, at their
/// earlier places in the tree, for clients written before the capital version: views of the
/// same stored series. Each one's description is its supply id's, led by a sentence naming it.
#[derive(Clone)]
pub struct EarlierIds {
    views: EarlierViews,
    /// Each view's lead, in the order the views are visited.
    leads: Vec<&'static str>,
}

#[derive(Clone, Traversable)]
struct EarlierViews {
    floor: EarlierFloors,
    cost_basis_above_p95_floor: Levels<Price<LazyPerBlock<Cents>>>,
    entry_supply: EarlierBands<LazySpotValuePerBlock>,
    entry_capital: EarlierBands<LazyFiatPerBlock<Cents>>,
}

/// The entry bands published before the capital version that are still layers: the one below
/// the 99.9th-percentile floor is now split by the deeper floors.
#[derive(Clone, Traversable)]
struct EarlierBands<T> {
    between_p95_and_p98_floors: T,
    between_p98_and_p99_floors: T,
    between_p99_and_p99_5_floors: T,
    between_p99_5_and_p99_9_floors: T,
}

impl<T> EarlierBands<T> {
    fn from_fn(mut create: impl FnMut(EntryLayerId) -> T) -> Self {
        Self {
            between_p95_and_p98_floors: create(EntryLayerId::BetweenP95AndP98Floors),
            between_p98_and_p99_floors: create(EntryLayerId::BetweenP98AndP99Floors),
            between_p99_and_p99_5_floors: create(EntryLayerId::BetweenP99AndP99_5Floors),
            between_p99_5_and_p99_9_floors: create(EntryLayerId::BetweenP99_5AndP99_9Floors),
        }
    }
}

/// The floors published before the two deeper ones.
#[derive(Clone, Traversable)]
struct EarlierFloors {
    p95: Price<LazyPerBlock<Cents>>,
    p98: Price<LazyPerBlock<Cents>>,
    p99: Price<LazyPerBlock<Cents>>,
    p99_5: Price<LazyPerBlock<Cents>>,
    p99_9: Price<LazyPerBlock<Cents>>,
}

impl EarlierIds {
    /// `name` is the mode's (`bedrock_awake`) and `supply` its supply version's series, which the
    /// views share their schema `version` with.
    pub fn new(
        name: &str,
        version: Version,
        supply: &MeasureVecs,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
    ) -> Self {
        let prices = &supply.prices_stored;
        let floor = |id: LossPercentileId| {
            Price::from_height_source(
                &format!("{name}_floor_{}", id.name()),
                version,
                prices.floor.select(id),
                mappings,
            )
        };
        let views = EarlierViews {
            floor: EarlierFloors {
                p95: floor(LossPercentileId::P95),
                p98: floor(LossPercentileId::P98),
                p99: floor(LossPercentileId::P99),
                p99_5: floor(LossPercentileId::P99_5),
                p99_9: floor(LossPercentileId::P99_9),
            },
            cost_basis_above_p95_floor: Levels::from_fn(|id| {
                Price::from_height_source(
                    &format!("{name}_cost_basis_above_p95_floor_{}", id.name()),
                    version,
                    prices.cost_basis_above_p95_floor.select(id),
                    mappings,
                )
            }),
            entry_supply: EarlierBands::from_fn(|id| {
                supply_view(
                    name,
                    id.name(),
                    version + ENTRY_VERSION,
                    supply.entry.supply_stored.select(id),
                    mappings,
                    spot_price,
                )
            }),
            entry_capital: EarlierBands::from_fn(|id| {
                capital_view(
                    name,
                    id.name(),
                    version + ENTRY_VERSION,
                    supply.entry.capital_stored.select(id),
                    mappings,
                )
            }),
        };
        // Leaked once per import, as the pools' leads are: a lead is a `&'static str`.
        let leads = views
            .iter_any_visible()
            .map(|view| {
                let lead = format!(
                    "Earlier id of `{}`, the same series.",
                    supply_id(view.name())
                );
                &*lead.leak()
            })
            .collect();
        Self { views, leads }
    }
}

/// The supply id an earlier id stands for: the measure goes right before `floor` or `floors`.
fn supply_id(earlier: &str) -> String {
    let at = earlier
        .rfind("floor")
        .expect("every earlier id names its floor");
    format!("{}supply_{}", &earlier[..at], &earlier[at..])
}

impl Traversable for EarlierIds {
    fn to_tree_node(&self) -> TreeNode {
        self.views.to_tree_node()
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.views.iter_any_exportable()
    }

    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.views.iter_any_visible()
    }

    /// Each view's metadata is its supply id's, collected before it (the measures precede the
    /// earlier ids in [`super::ModeVecs`]), with the lead naming that id first; the path here
    /// adds nothing.
    fn collect_series_metadata<'a>(
        &'a self,
        _: &mut Vec<MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<MetadataFragment>>,
    ) {
        for (view, &lead) in self.views.iter_any_visible().zip(&self.leads) {
            let mut fragments = metadata
                .get(supply_id(view.name()).as_str())
                .expect("the supply version's series are collected before their earlier ids")
                .clone();
            fragments.insert(0, MetadataFragment::Description(Fragment::Lead(lead)));
            metadata.insert(view.name(), fragments);
        }
    }
}
