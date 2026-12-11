use bitview_traversable::Traversable;

use super::{ModeId, Modes};

/// A mode's two versions of the model, by the measure each ranks and splits: the mode's weighted
/// supply, or its weighted realized capital (each coin at the price it last moved at).
// (One client type with the profitability bands: the clients name a shape by its structure.)
#[derive(Clone, Copy, Default, Traversable)]
#[traversable(client = "SupplyAndCapital")]
pub struct Measures<T> {
    /// The supply version ranks the share of the mode's weighted supply in loss and splits that
    /// supply: its cost-basis levels are by coin.
    #[traversable(lead = "Supply version: it ranks how much of the bitcoin is in loss.")]
    pub supply: T,
    /// The capital version ranks the share of the mode's weighted realized capital in loss (what
    /// was paid for the coins now worth less than they cost, each at the price it last moved at)
    /// and splits that capital: its cost-basis levels are by dollar.
    #[traversable(lead = "Capital version: it ranks how much of what the bitcoin cost is in loss.")]
    pub capital: T,
}

collection!(MeasureId for Measures {
    Supply => supply,
    Capital => capital,
});

/// Each mode's versions: one mode's model on one measure is a version.
impl<T> Modes<Measures<T>> {
    pub fn from_versions_fn(mut create: impl FnMut(ModeId, MeasureId) -> T) -> Self {
        Self::from_fn(|mode| Measures::from_fn(|measure| create(mode, measure)))
    }

    pub fn version(&self, mode: ModeId, measure: MeasureId) -> &T {
        self.select(mode).select(measure)
    }

    /// The versions in mode order, each mode's in measure order.
    pub fn versions(&self) -> impl Iterator<Item = &T> {
        self.iter().flat_map(Measures::iter)
    }

    pub fn versions_mut(&mut self) -> impl Iterator<Item = &mut T> {
        self.iter_mut().flat_map(Measures::iter_mut)
    }
}
