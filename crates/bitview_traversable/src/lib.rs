use std::{
    any::TypeId,
    collections::{BTreeMap, BTreeSet, btree_map::Entry},
    fmt::Display,
    iter,
    sync::{Arc, Mutex},
};

use schemars::{JsonSchema, generate::SchemaSettings};
use serde::Serialize;
use serde_json::{Value, to_value};
use vecdb::{
    BytesVec, BytesVecValue, CachePolicy, CompressionStrategy, DeltaOp, Formattable, IndexVec,
    LazyDeltaVec, LazyVec, MutableVec, OverflowVec, OverflowVecValue, PrintableIndex, RawStrategy,
    ReadOnlyCompressedVec, ReadOnlyMutableVec, ReadOnlyOverflowVec, ReadOnlyRawVec, ReadableVec,
    TypedVec, VecIndex, VecValue,
};

#[cfg(feature = "lz4")]
use vecdb::LZ4Vec;
#[cfg(feature = "pco")]
use vecdb::PcoVec;
#[cfg(feature = "pco")]
use vecdb::PcoVecValue;
#[cfg(feature = "zerocopy")]
use vecdb::ZeroCopyVec;
#[cfg(feature = "zerocopy")]
use vecdb::ZeroCopyVecValue;
#[cfg(feature = "zstd")]
use vecdb::ZstdVec;

mod compact;

pub use bitview_catalog::{SeriesAlias, SeriesLeaf, SeriesLeafWithSchema, TreeBranch, TreeNode};
pub use bitview_primitives::{Accumulation, Index};
pub use compact::Compact;
pub use indexmap::IndexMap;
pub use vecdb::{AnyExportableVec, AnyStoredVec, ReadOnlyClone, Ro, Rw, StorageMode};

#[cfg(feature = "derive")]
pub use bitview_traversable_derive::Traversable;

/// A piece of a series' description, from a field on its path: the field's lead, a few plain
/// words for anyone (`#[traversable(lead = "..")]`), or its doc comment, the detail.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Fragment {
    Lead(&'static str),
    Detail(&'static str),
}

/// A piece of a series' metadata, from a field on its path: a piece of its description, an
/// accumulation (`#[traversable(accumulation = Flow)]`) or a unit (`#[traversable(unit = "..")]`),
/// for each the nearest one on its path the series' own, or `Priced` (`#[traversable(priced)]`):
/// its values depend on the BTC/USD price, whatever its type.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MetadataFragment {
    Description(Fragment),
    Accumulation(Accumulation),
    /// What the series' values measure, in place of its value type's unit: a type can hold more
    /// than one kind of quantity (dollars are an amount, or a price per bitcoin).
    Unit(&'static str),
    Priced,
}

/// A series' metadata, from its path's fragments.
#[derive(Debug, PartialEq, Eq)]
pub struct Metadata {
    /// Its description's fragments, in path order.
    pub description: Vec<Fragment>,
    /// The one declared nearest it ([`Accumulation::UNDECLARED`] if none is).
    pub accumulation: Accumulation,
    /// The one declared nearest it, if any: its value type's otherwise.
    pub unit: Option<&'static str>,
    /// Whether a field on its path is priced.
    pub priced: bool,
}

pub fn split_metadata(fragments: &[MetadataFragment]) -> Metadata {
    let mut metadata = Metadata {
        description: Vec::with_capacity(fragments.len()),
        accumulation: Accumulation::UNDECLARED,
        unit: None,
        priced: false,
    };
    for &fragment in fragments {
        match fragment {
            MetadataFragment::Description(fragment) => metadata.description.push(fragment),
            MetadataFragment::Accumulation(declared) => metadata.accumulation = declared,
            MetadataFragment::Unit(declared) => metadata.unit = Some(declared),
            MetadataFragment::Priced => metadata.priced = true,
        }
    }
    metadata
}

/// Whether two paths give a series the same metadata: the same accumulation or unit may be
/// declared at another depth, or the accumulation be the undeclared one by name.
pub fn same_metadata(a: &[MetadataFragment], b: &[MetadataFragment]) -> bool {
    split_metadata(a) == split_metadata(b)
}

/// Whether Markdown text starts a block of its own (a list's item, a quote, a table's row, a
/// heading, a fence, indented code), as the derive's doc comments read it.
fn starts_block(text: &str) -> bool {
    let line = text.trim_start();
    let ordered = line
        .split_once(". ")
        .is_some_and(|(number, _)| !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit()));
    ordered || text.starts_with("    ") || ["- ", "* ", "+ ", "> ", "|", "#", "```"].iter().any(|start| line.starts_with(start))
}

/// A series' description, Markdown, from its path's fragments: the leads, one paragraph, then
/// the details, each in the path's order (a cohort's words before its measure's, a measure's
/// before its window's). Fragments of one paragraph each run on in one; one of several, or one
/// that's a block (a list, a heading, a fenced block), stands apart, a blank line around it.
pub fn describe(fragments: &[Fragment]) -> String {
    let leads = fragments.iter().filter_map(|fragment| match fragment {
        Fragment::Lead(text) => Some(*text),
        Fragment::Detail(_) => None,
    });
    let details = fragments.iter().filter_map(|fragment| match fragment {
        Fragment::Detail(text) => Some(*text),
        Fragment::Lead(_) => None,
    });
    let paragraph = |texts: &mut dyn Iterator<Item = &str>| {
        let mut markdown = String::new();
        let mut apart = false;
        for text in texts {
            let own = text.contains('\n') || starts_block(text);
            if !markdown.is_empty() {
                markdown.push_str(if apart || own { "\n\n" } else { " " });
            }
            markdown.push_str(text);
            apart = own;
        }
        markdown
    };
    let (leads, details) = (paragraph(&mut leads.into_iter()), paragraph(&mut details.into_iter()));
    match (leads.is_empty(), details.is_empty()) {
        (false, false) => format!("{leads}\n\n{details}"),
        (true, _) => details,
        (_, true) => leads,
    }
}

pub trait Traversable {
    fn to_tree_node(&self) -> TreeNode;
    /// All vecs including hidden — used for disk writes, flushes, exports.
    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec>;
    /// Only non-hidden vecs — used for building the public series list.
    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.iter_any_exportable()
    }

    /// Every writable stored vec of derived and leaf impls, hidden ones included; lazy views yield
    /// nothing. Skipped and write-only fields are left out; manual impls must forward it.
    fn iter_any_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        iter::empty()
    }

    /// Collects each public series' metadata fragments (its description's and accumulation) from
    /// its field path.
    fn collect_series_metadata<'a>(
        &'a self,
        path_fragments: &mut Vec<MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<MetadataFragment>>,
    ) {
        if path_fragments.is_empty() {
            return;
        }

        for vec in self.iter_any_visible() {
            match metadata.entry(vec.name()) {
                Entry::Vacant(entry) => {
                    entry.insert(path_fragments.clone());
                }
                Entry::Occupied(entry) => {
                    debug_assert!(
                        same_metadata(entry.get(), path_fragments),
                        "Conflicting metadata for series {}",
                        entry.key()
                    );
                }
            }
        }
    }
}

/// Creates a series leaf, including its value schema and nullability, from a vector.
pub fn make_leaf<V>(vec: &V) -> TreeNode
where
    V: TypedVec,
    V::T: JsonSchema + Formattable,
{
    let index_str = <V::I as PrintableIndex>::to_string();
    let index = Index::try_from(index_str).ok();
    let indexes: BTreeSet<Index> = index.into_iter().collect();

    let mut leaf = SeriesLeaf::new(
        vec.name().to_string(),
        vec.value_type_name().to_string(),
        indexes.clone(),
    );
    if vecdb::nullable::<V::T>() {
        leaf.nullable = indexes.clone();
    }

    let mut leaf = SeriesLeafWithSchema::new(leaf, value_schema::<V::T>());
    if V::T::MISSING {
        leaf.missing = indexes;
    }
    leaf.undefined = V::T::UNDEFINED;
    TreeNode::Leaf(leaf)
}

/// A value type's JSON Schema, generated once and shared by every vector of the type: a catalog has hundreds of
/// thousands of vectors over about ninety value types.
fn value_schema<T: JsonSchema + 'static>() -> Arc<Value> {
    static SCHEMAS: Mutex<BTreeMap<TypeId, Arc<Value>>> = Mutex::new(BTreeMap::new());
    SCHEMAS
        .lock()
        .expect("no schema panicked while generated")
        .entry(TypeId::of::<T>())
        .or_insert_with(|| {
            // The values as the API writes them (schemars' default describes what deserializes).
            // Serializing (not `Schema::to_value`) applies schemars' canonical keyword order.
            let schema = SchemaSettings::default()
                .for_serialize()
                .into_generator()
                .into_root_schema_for::<T>();
            Arc::new(to_value(schema).expect("a schema serializes to JSON"))
        })
        .clone()
}

/// A vec published as one series leaf. `stored` vecs also yield themselves for writes.
#[macro_export]
macro_rules! leaf {
    (@ {$($stored:tt)*} [$($g:tt)*] $ty:ty $(where $($bounds:tt)+)?) => {
        impl<$($g)*> $crate::Traversable for $ty
        $(where
            $($bounds)+)?
        {
            fn iter_any_exportable(
                &self,
            ) -> impl Iterator<Item = &dyn $crate::AnyExportableVec> {
                ::std::iter::once(self as &dyn $crate::AnyExportableVec)
            }

            $($stored)*

            fn to_tree_node(&self) -> $crate::TreeNode {
                $crate::make_leaf(self)
            }
        }
    };
    (stored $($rest:tt)+) => {
        $crate::leaf!(@ {
            fn iter_any_stored_mut(
                &mut self,
            ) -> impl Iterator<Item = &mut dyn $crate::AnyStoredVec> {
                ::std::iter::once(self as &mut dyn $crate::AnyStoredVec)
            }
        } $($rest)+);
    };
    ($($rest:tt)+) => {
        $crate::leaf!(@ {} $($rest)+);
    };
}

leaf!(stored [I, T, C] BytesVec<I, T, C> where
    I: VecIndex,
    T: BytesVecValue + Formattable + Serialize + JsonSchema,
    C: CachePolicy,
);

#[cfg(feature = "zerocopy")]
leaf!(stored [I, T, C] ZeroCopyVec<I, T, C> where
    I: VecIndex,
    T: ZeroCopyVecValue + Formattable + Serialize + JsonSchema,
    C: CachePolicy,
);

#[cfg(feature = "pco")]
leaf!(stored [I, T, C] PcoVec<I, T, C> where
    I: VecIndex,
    T: PcoVecValue + Formattable + Serialize + JsonSchema,
    C: CachePolicy,
);

#[cfg(feature = "lz4")]
leaf!(stored [I, T, C] LZ4Vec<I, T, C> where
    I: VecIndex,
    T: BytesVecValue + Formattable + Serialize + JsonSchema,
    C: CachePolicy,
);

#[cfg(feature = "zstd")]
leaf!(stored [I, T, C] ZstdVec<I, T, C> where
    I: VecIndex,
    T: BytesVecValue + Formattable + Serialize + JsonSchema,
    C: CachePolicy,
);

leaf!(stored [V] MutableVec<V> where
    V: TypedVec,
    MutableVec<V>: ReadableVec<V::I, V::T> + AnyStoredVec,
    V::T: Formattable + Serialize + JsonSchema,
);

leaf!(stored [I, T] OverflowVec<I, T> where
    I: VecIndex,
    T: OverflowVecValue + Formattable + Serialize + JsonSchema,
);

leaf!([V] ReadOnlyMutableVec<V> where
    V: TypedVec + ReadableVec<V::I, V::T> + Clone,
    V::T: Formattable + Serialize + JsonSchema,
);

leaf!([I, T] ReadOnlyOverflowVec<I, T> where
    I: VecIndex,
    T: OverflowVecValue + Formattable + Serialize + JsonSchema,
);

// PcoVec::ReadOnly, LZ4Vec::ReadOnly, ZstdVec::ReadOnly
leaf!([I, T, S, C] ReadOnlyCompressedVec<I, T, S, C> where
    I: VecIndex,
    T: VecValue + Formattable + Serialize + JsonSchema,
    S: CompressionStrategy<T>,
    C: CachePolicy,
);

// BytesVec::ReadOnly, ZeroCopyVec::ReadOnly
leaf!([I, T, S, C] ReadOnlyRawVec<I, T, S, C> where
    I: VecIndex,
    T: VecValue + Formattable + Serialize + JsonSchema,
    S: RawStrategy<T>,
    C: CachePolicy,
);

leaf!([I, T, S] IndexVec<I, T, S> where
    I: VecIndex,
    T: VecValue + Formattable + Serialize + JsonSchema,
    S: TypedVec<I = I>,
);

leaf!([I, T, S] LazyVec<I, T, S> where
    I: VecIndex,
    T: VecValue + Formattable + Serialize + JsonSchema,
    S: VecValue,
);

leaf!([I, S, T, Op] LazyDeltaVec<I, S, T, Op> where
    I: VecIndex,
    S: VecValue + Default,
    T: VecValue + Formattable + Serialize + JsonSchema,
    Op: DeltaOp<S, T>,
);

impl<T: Traversable + ?Sized> Traversable for Box<T> {
    fn to_tree_node(&self) -> TreeNode {
        (**self).to_tree_node()
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        (**self).iter_any_exportable()
    }

    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        (**self).iter_any_visible()
    }

    fn iter_any_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        (**self).iter_any_stored_mut()
    }

    fn collect_series_metadata<'a>(
        &'a self,
        path_fragments: &mut Vec<MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<MetadataFragment>>,
    ) {
        (**self).collect_series_metadata(path_fragments, metadata);
    }
}

/// A series that may be absent: nothing, or an empty branch a flattened field merges away.
impl<T: Traversable> Traversable for Option<T> {
    fn to_tree_node(&self) -> TreeNode {
        self.as_ref()
            .map_or_else(|| ().to_tree_node(), Traversable::to_tree_node)
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.iter().flat_map(|value| value.iter_any_exportable())
    }

    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.iter().flat_map(|value| value.iter_any_visible())
    }

    fn iter_any_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.iter_mut()
            .flat_map(|value| value.iter_any_stored_mut())
    }

    fn collect_series_metadata<'a>(
        &'a self,
        path_fragments: &mut Vec<MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<MetadataFragment>>,
    ) {
        if let Some(value) = self {
            value.collect_series_metadata(path_fragments, metadata);
        }
    }
}

impl<K: Display, V: Traversable> Traversable for BTreeMap<K, V> {
    fn to_tree_node(&self) -> TreeNode {
        let mut branch = TreeBranch::default();
        for (key, value) in self {
            branch.merge_field(key.to_string(), value.to_tree_node());
        }
        TreeNode::Branch(branch)
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.values().flat_map(|value| value.iter_any_exportable())
    }

    fn iter_any_visible(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        self.values().flat_map(|value| value.iter_any_visible())
    }

    fn iter_any_stored_mut(&mut self) -> impl Iterator<Item = &mut dyn AnyStoredVec> {
        self.values_mut()
            .flat_map(|value| value.iter_any_stored_mut())
    }

    fn collect_series_metadata<'a>(
        &'a self,
        path_fragments: &mut Vec<MetadataFragment>,
        metadata: &mut BTreeMap<&'a str, Vec<MetadataFragment>>,
    ) {
        for value in self.values() {
            value.collect_series_metadata(path_fragments, metadata);
        }
    }
}

/// An empty branch, for generic fields instantiated as `()`.
impl Traversable for () {
    fn to_tree_node(&self) -> TreeNode {
        TreeNode::branch(IndexMap::new())
    }

    fn iter_any_exportable(&self) -> impl Iterator<Item = &dyn AnyExportableVec> {
        iter::empty()
    }
}
