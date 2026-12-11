/// A released series id and tree place that a series answers to now: the same series (the same
/// values, unit and type) under the id and at the path it was released with. Kept for good: only a
/// change of meaning or unit removes one, with notice.
///
/// The id resolves to `target` unless the two are equal (an id that only moved in the tree), and
/// the clients keep the path, marked deprecated. A plugin declares its own beside the code naming
/// the targets, so renaming a target carries its aliases along.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeriesAlias {
    /// The keys from the plugin's root to the released place.
    pub path: Vec<String>,
    /// The released id.
    pub name: String,
    /// The current id of the same series.
    pub target: String,
}
