/// A released series id and tree place that a series answers to now: the same series (the same
/// meaning and unit) under the id and at the path it was released with. Kept for good: only a
/// change of meaning or unit removes one, with notice.
///
/// The id resolves to `target` unless the two are equal (an id that only moved in the tree), and
/// the clients keep the path, marked deprecated; an id no released client had has no path
/// ([`Self::server_only`]) and answers on the server alone. A plugin declares its own beside the
/// code naming the targets, so renaming a target carries its aliases along.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeriesAlias {
    /// The keys from the plugin's root to the released place; empty for none.
    pub path: Vec<String>,
    /// The released id.
    pub name: String,
    /// The current id of the same series.
    pub target: String,
}

impl SeriesAlias {
    /// An id served before it was in a released client: no place in the clients.
    pub fn server_only(name: String, target: String) -> Self {
        Self { path: Vec::new(), name, target }
    }
}
