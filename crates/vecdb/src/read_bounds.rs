use std::{
    any::Any,
    cell::{Cell, RefCell},
    collections::BTreeMap,
    marker::PhantomData,
    sync::Arc,
};

use crate::AnyExportableVec;

mod bounded_vec;
mod bounded_writer;

pub use bounded_vec::BoundedVec;
pub use bounded_writer::BoundedWriter;

/// What a publication's reads need besides their bounds, published with them by a crate above
/// vecdb (bitview_vecs' open days): `dyn Any` because vecdb can't name that crate's types, so the
/// vectors that read it downcast it.
pub type ReadSnapshot = Arc<dyn Any + Send + Sync>;

#[derive(Clone, Default)]
struct Inner {
    limits: BTreeMap<&'static str, usize>,
    snapshot: Option<ReadSnapshot>,
}

type Bounds = Arc<Inner>;

thread_local! {
    /// This thread's live scopes, newest last, each with its number of guards: the newest applies.
    static SCOPES: RefCell<Vec<(u64, Bounds, usize)>> = const { RefCell::new(Vec::new()) };
    static NEXT_SCOPE: Cell<u64> = const { Cell::new(0) };
}

/// Per-index limits applied while serving one published read snapshot, and that publication's
/// [`ReadSnapshot`].
#[derive(Clone, Default)]
pub struct ReadBounds(Bounds);

/// Bounds this thread's reads until dropped; the newest live scope applies, whatever order scopes
/// drop in. Not `Send`: the bounds live in a thread-local.
#[must_use = "the bounds apply only while the guard lives"]
pub struct ReadScope {
    id: u64,
    _thread: PhantomData<*const ()>,
}

impl ReadBounds {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set(&mut self, index: &'static str, len: usize) {
        Arc::make_mut(&mut self.0).limits.insert(index, len);
    }

    pub fn set_snapshot(&mut self, snapshot: Option<ReadSnapshot>) {
        Arc::make_mut(&mut self.0).snapshot = snapshot;
    }

    /// Bind an exported vector to explicit limits. An unspecified index is
    /// rejected rather than silently exposing the vector's full length.
    pub fn bind<'a>(&'a self, source: &'a dyn AnyExportableVec) -> Option<BoundedVec<'a>> {
        self.0
            .limits
            .get(source.index_type_name())
            .map(|&limit| BoundedVec::new(source, self, limit))
    }

    pub fn scope<T>(&self, f: impl FnOnce() -> T) -> T {
        let _scope = self.enter();
        f()
    }

    /// Bounds this thread's reads until the returned guard drops. Entering the bounds that
    /// already apply joins their scope (no registration): a writer's scope per value inside
    /// one around the whole serialization costs a check.
    pub fn enter(&self) -> ReadScope {
        let id = SCOPES.with(|scopes| {
            let mut scopes = scopes.borrow_mut();
            if let Some((id, bounds, guards)) = scopes.last_mut()
                && Arc::ptr_eq(bounds, &self.0)
            {
                *guards += 1;
                return *id;
            }
            let id = NEXT_SCOPE.replace(NEXT_SCOPE.get() + 1);
            scopes.push((id, Arc::clone(&self.0), 1));
            id
        });
        ReadScope {
            id,
            _thread: PhantomData,
        }
    }
}

impl Drop for ReadScope {
    fn drop(&mut self) {
        SCOPES.with(|scopes| {
            let mut scopes = scopes.borrow_mut();
            if let Some(at) = scopes.iter().rposition(|(id, ..)| *id == self.id) {
                scopes[at].2 -= 1;
                if scopes[at].2 == 0 {
                    scopes.remove(at);
                }
            }
        });
    }
}

/// `len` capped by this thread's bound for `index`, if a [`ReadScope`] sets one.
pub fn visible_len(index: &str, len: usize) -> usize {
    read_scope(index, |bound, _| bound).map_or(len, |bound| len.min(bound))
}

/// `f` of this thread's bound for `index` and its publication's snapshot, both `None` outside a
/// [`ReadScope`]. `f` runs inside the thread-local's borrow: it copies out what it needs, and
/// enters or drops no scope.
pub fn read_scope<R>(index: &str, f: impl FnOnce(Option<usize>, Option<&ReadSnapshot>) -> R) -> R {
    SCOPES.with(|scopes| {
        let scopes = scopes.borrow();
        let bounds = scopes.last().map(|(_, bounds, _)| bounds);
        f(
            bounds.and_then(|bounds| bounds.limits.get(index).copied()),
            bounds.and_then(|bounds| bounds.snapshot.as_ref()),
        )
    })
}
