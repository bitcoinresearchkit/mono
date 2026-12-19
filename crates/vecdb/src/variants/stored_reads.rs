//! Reads of the raw and compressed stored vecs and their read-only clones: the retained cache
//! when there is one, else the format's persisted values below the stored length, then the
//! pushed values after it (none for read-only clones).

use std::{ops::Range, result::Result};

use crate::{
    READ_CHUNK_SIZE, VecValue,
    cache::{Cache, Request},
    traits::chunk_folds::chunk_end,
};

/// A format's persisted values. Every read is bounded by `stored`, then again by what is on
/// disk: a truncation may land after a caller's length.
pub(crate) trait PersistedReads<T: VecValue> {
    /// Decodes the ranges missing from a cache, each into its own buffer.
    fn load(&self, stored: usize, missing: &[Range<usize>]) -> Vec<(usize, Vec<T>)>;

    fn read(&self, stored: usize, from: usize, to: usize, out: &mut Vec<T>);

    /// The value at `index`, below `stored`.
    fn collect_one(&self, stored: usize, index: usize) -> Option<T>;

    /// The values at sorted `indices`, all below `stored`.
    fn read_sorted(&self, stored: usize, indices: &[usize], out: &mut Vec<T>);

    /// Starts reading the stored pages of point reads at sorted `indices`; those at or past
    /// `stored` are pushed values and need none.
    fn prefetch(&self, stored: usize, indices: impl Iterator<Item = usize>);

    /// Like [`Self::prefetch`], including a lone page run for cross-column prefetching.
    fn prefetch_all(&self, stored: usize, indices: impl Iterator<Item = usize>);

    /// Lends `[from, to)` in chunks; false, visiting nothing, when only a buffered read can.
    fn for_each_chunk(
        &self,
        stored: usize,
        from: usize,
        to: usize,
        f: &mut dyn FnMut(usize, &[T]),
    ) -> bool;

    fn try_fold<B, E, F: FnMut(B, T) -> Result<B, E>>(
        &self,
        stored: usize,
        from: usize,
        to: usize,
        init: B,
        f: F,
    ) -> Result<B, E>;
}

pub(crate) trait StoredReads<T: VecValue> {
    type Persisted<'a>: PersistedReads<T>
    where
        Self: 'a;

    /// Values per cursor refill (see [`ReadableVec::cursor_chunk_size`]).
    const CHUNK_SIZE: usize = READ_CHUNK_SIZE;
    /// Pushed values lent per chunk.
    const PUSHED_CHUNK: usize = usize::MAX;

    fn cache(&self) -> Option<&Cache<T>>;

    /// The stored length and the pushed values after it.
    fn layers(&self) -> (usize, &[T]);

    fn persisted(&self) -> Self::Persisted<'_>;
}

pub(crate) fn read_cached<T: VecValue>(
    v: &impl StoredReads<T>,
    from: usize,
    to: usize,
    out: &mut Vec<T>,
) -> bool {
    v.cache()
        .is_some_and(|cache| cache.try_read_range(from, to, || v.layers().0, out))
}

#[inline(always)]
pub(crate) fn collect_one<T: VecValue>(v: &impl StoredReads<T>, index: usize) -> Option<T> {
    if let Some(cache) = v.cache() {
        return cache.get_source(
            index,
            || v.layers(),
            |stored, missing| v.persisted().load(stored, missing),
        );
    }
    let (stored, pushed) = v.layers();
    if index >= stored {
        return pushed.get(index - stored).cloned();
    }
    v.persisted().collect_one(stored, index)
}

fn read_persisted_and_pushed<T: VecValue>(
    v: &impl StoredReads<T>,
    from: usize,
    to: usize,
    buf: &mut Vec<T>,
) {
    let (stored, pushed) = v.layers();
    let len = stored + pushed.len();
    let from = from.min(len);
    let to = to.min(len);
    if from >= to {
        return;
    }
    buf.reserve(to - from);
    v.persisted().read(stored, from, to, buf);
    if to > stored {
        buf.extend_from_slice(&pushed[from.max(stored) - stored..to - stored]);
    }
}

#[inline(always)]
pub(crate) fn read_into<T: VecValue>(
    v: &impl StoredReads<T>,
    from: usize,
    to: usize,
    buf: &mut Vec<T>,
) {
    if let Some(cache) = v.cache() {
        return cache.read_source(
            Request::Range(from, to),
            buf,
            || v.layers(),
            |stored, missing| v.persisted().load(stored, missing),
        );
    }
    read_persisted_and_pushed(v, from, to, buf);
}

/// Reads `[from, to)` directly from persisted + pushed storage without populating the cache,
/// still taking `cache.read_scope` so concurrent writer updates stay synchronized.
pub(crate) fn read_into_uncached<T: VecValue>(
    v: &impl StoredReads<T>,
    from: usize,
    to: usize,
    buf: &mut Vec<T>,
) {
    match v.cache() {
        Some(cache) => cache.read_scope(|| read_persisted_and_pushed(v, from, to, buf)),
        None => read_persisted_and_pushed(v, from, to, buf),
    }
}

/// Each chunk's pages are asked for together before any is read, so a sparse read is served as one
/// batch rather than one fault at a time, cached or not. The chunk bounds how much is asked at
/// once; a compressed page that straddles two chunks is decoded once per chunk, one extra page
/// decode per 4,096 values.
#[inline]
pub(crate) fn read_sorted<T: VecValue>(
    v: &impl StoredReads<T>,
    indices: &[usize],
    out: &mut Vec<T>,
) {
    if let Some(cache) = v.cache() {
        for batch in indices.chunks(READ_CHUNK_SIZE) {
            cache.read_source(
                Request::Sorted(batch),
                out,
                || v.layers(),
                |stored, missing| {
                    let persisted = v.persisted();
                    persisted.prefetch(stored, missing.iter().flat_map(Range::clone));
                    persisted.load(stored, missing)
                },
            );
        }
        return;
    }
    let (stored, pushed) = v.layers();
    let indices = &indices[..indices.partition_point(|&i| i < stored + pushed.len())];
    let split = indices.partition_point(|&i| i < stored);
    out.reserve(indices.len());
    let persisted = v.persisted();
    for batch in indices[..split].chunks(READ_CHUNK_SIZE) {
        persisted.prefetch(stored, batch.iter().copied());
        persisted.read_sorted(stored, batch, out);
    }
    out.extend(indices[split..].iter().map(|&i| pushed[i - stored].clone()));
}

/// Starts reading the stored pages that point reads at sorted `indices` will touch: the retained
/// cache needs none.
pub(crate) fn prefetch<T: VecValue>(v: &impl StoredReads<T>, indices: impl Iterator<Item = usize>) {
    let stored = v.layers().0;
    match v.cache() {
        Some(cache) => v
            .persisted()
            .prefetch(stored, cache.missing(indices).into_iter()),
        None => v.persisted().prefetch(stored, indices),
    }
}

/// Like [`prefetch`], including a lone page run, capped to the first read chunk for cross-column
/// prefetching before [`read_sorted`].
pub(crate) fn prefetch_all<T: VecValue>(v: &impl StoredReads<T>, indices: &[usize]) {
    if indices.is_empty() {
        return;
    }
    let batch = &indices[..indices.len().min(READ_CHUNK_SIZE)];
    let stored = v.layers().0;
    match v.cache() {
        Some(cache) => v
            .persisted()
            .prefetch_all(stored, cache.missing(batch.iter().copied()).into_iter()),
        None => v.persisted().prefetch_all(stored, batch.iter().copied()),
    }
}

fn for_each_chunk_direct<T: VecValue, V: StoredReads<T>>(
    v: &V,
    stored: usize,
    pushed: &[T],
    from: usize,
    to: usize,
    f: &mut dyn FnMut(usize, &[T]),
) {
    if from >= to {
        return;
    }
    if !v.persisted().for_each_chunk(stored, from, to, f) {
        let mut buf = Vec::with_capacity(V::CHUNK_SIZE.min(to - from));
        let mut at = from;
        while at < to {
            let end = chunk_end(at, V::CHUNK_SIZE, to);
            buf.clear();
            read_persisted_and_pushed(v, at, end, &mut buf);
            if buf.is_empty() {
                break;
            }
            f(at, &buf);
            at = end;
        }
        return;
    }
    if to > stored {
        let mut at = from.max(stored);
        for values in pushed[at - stored..to - stored].chunks(V::PUSHED_CHUNK) {
            f(at, values);
            at += values.len();
        }
    }
}

pub(crate) fn for_each_chunk<T: VecValue, V: StoredReads<T>>(
    v: &V,
    from: usize,
    to: usize,
    f: &mut dyn FnMut(usize, &[T]),
) {
    if let Some(cache) = v.cache() {
        cache.read_scope(|| {
            let (stored, pushed) = v.layers();
            let to = to.min(stored + pushed.len());
            if cache.streams_uncached(from, to) {
                for_each_chunk_direct(v, stored, pushed, from, to, f);
            } else {
                cache.for_each_in_scope(
                    from..to,
                    V::CHUNK_SIZE,
                    (stored, pushed),
                    |stored, missing| v.persisted().load(stored, missing),
                    f,
                );
            }
        });
        return;
    }
    let (stored, pushed) = v.layers();
    let to = to.min(stored + pushed.len());
    for_each_chunk_direct(v, stored, pushed, from, to, f);
}

fn try_fold_direct<T: VecValue, B, E, F: FnMut(B, T) -> Result<B, E>>(
    v: &impl StoredReads<T>,
    stored: usize,
    pushed: &[T],
    from: usize,
    to: usize,
    init: B,
    mut f: F,
) -> Result<B, E> {
    if from >= to {
        return Ok(init);
    }
    if to <= stored {
        return v.persisted().try_fold(stored, from, to, init, f);
    }
    let mut acc = init;
    if from < stored {
        acc = v.persisted().try_fold(stored, from, stored, acc, &mut f)?;
    }
    pushed[from.max(stored) - stored..to - stored]
        .iter()
        .cloned()
        .try_fold(acc, f)
}

#[inline]
pub(crate) fn try_fold<T: VecValue, V: StoredReads<T>, B, E, F: FnMut(B, T) -> Result<B, E>>(
    v: &V,
    from: usize,
    to: usize,
    init: B,
    f: F,
) -> Result<B, E> {
    if let Some(cache) = v.cache() {
        return cache.read_scope(|| {
            let (stored, pushed) = v.layers();
            let to = to.min(stored + pushed.len());
            if cache.streams_uncached(from, to) {
                try_fold_direct(v, stored, pushed, from, to, init, f)
            } else {
                cache.try_fold_in_scope(
                    from..to,
                    V::CHUNK_SIZE,
                    init,
                    (stored, pushed),
                    |stored, missing| v.persisted().load(stored, missing),
                    f,
                )
            }
        });
    }
    let (stored, pushed) = v.layers();
    let to = to.min(stored + pushed.len());
    try_fold_direct(v, stored, pushed, from, to, init, f)
}
