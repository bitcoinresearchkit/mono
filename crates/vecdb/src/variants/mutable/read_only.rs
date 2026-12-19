use std::{
    collections::BTreeSet,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use parking_lot::RwLock;

use crate::{
    AnyVec, ReadableBoxedVec, ReadableCloneableVec, ReadableVec, StoredVec, TypedVec, Version,
    vec_region_name_with,
};

use super::{MutableRawVec, MutableVec, PublishedState};

const READ_CHUNK: usize = 4096;

#[derive(Debug, Clone)]
pub struct ReadOnlyMutableVec<V: TypedVec> {
    vec: V,
    published: Arc<RwLock<PublishedState<V::T>>>,
    has_pending: Arc<AtomicBool>,
}

impl<V: TypedVec> ReadOnlyMutableVec<V> {
    /// Crate-internal access to the underlying raw vec for [`crate::ReadOnlyOverflowVec`],
    /// which never installs a pending overlay.
    #[inline]
    pub(crate) fn inner(&self) -> &V {
        debug_assert!(!self.has_pending.load(Ordering::Acquire));
        &self.vec
    }
}

impl<V> StoredVec for MutableVec<V>
where
    V: MutableRawVec,
{
    type ReadOnly = ReadOnlyMutableVec<V::ReadOnly>;

    #[inline]
    fn read_only_clone(&self) -> Self::ReadOnly {
        ReadOnlyMutableVec {
            vec: self.vec.read_only_clone(),
            published: Arc::clone(&self.published),
            has_pending: Arc::clone(&self.has_pending),
        }
    }
}

impl<V> ReadableCloneableVec<V::I, V::T> for MutableVec<V>
where
    V: MutableRawVec,
{
    #[inline]
    fn read_only_boxed_clone(&self) -> ReadableBoxedVec<V::I, V::T> {
        ReadableBoxedVec::from_read_only(self.read_only_clone())
    }
}

impl<V> AnyVec for ReadOnlyMutableVec<V>
where
    V: TypedVec,
{
    #[inline]
    fn version(&self) -> Version {
        self.vec.version()
    }

    #[inline]
    fn name(&self) -> &str {
        self.vec.name()
    }

    #[inline]
    fn len(&self) -> usize {
        if self.has_pending.load(Ordering::Acquire)
            && let Some(pending) = self.published.read().pending.as_ref()
        {
            return pending.len();
        }
        self.vec.len()
    }

    #[inline]
    fn is_mutable(&self) -> bool {
        true
    }

    crate::any_vec_type_methods!(V::I, V::T);

    fn region_names(&self) -> Vec<String> {
        let mut names = self.vec.region_names();
        if !self.published.read().holes.is_empty() {
            names.push(format!(
                "{}_holes",
                vec_region_name_with::<V::I>(self.vec.name())
            ));
        }
        names
    }
}

impl<V: TypedVec> TypedVec for ReadOnlyMutableVec<V> {
    type I = V::I;
    type T = V::T;
}

impl<V> ReadOnlyMutableVec<V>
where
    V: TypedVec + ReadableVec<V::I, V::T>,
{
    /// Reads `[from, to)` under `published.read()` into `buf`, clamping to the visible length.
    fn read_chunk_into(&self, from: usize, to: usize, buf: &mut Vec<V::T>) {
        let state = self.published.read();
        if let Some(overlay) = state.pending.as_ref() {
            let to = to.min(overlay.len());
            if from >= to {
                return;
            }
            let stored_end = to.min(overlay.base_len);
            let mut u = overlay.updates.partition_point(|(k, _)| *k < from);
            let mut cursor = from;
            while u < overlay.updates.len() && overlay.updates[u].0 < stored_end {
                let (index, ref value) = overlay.updates[u];
                if cursor < index {
                    self.vec.read_into_at(cursor, index, buf);
                }
                buf.push(value.clone());
                cursor = index + 1;
                u += 1;
            }
            if cursor < stored_end {
                self.vec.read_into_at(cursor, stored_end, buf);
            }
            let pushed_start = from.max(overlay.base_len);
            if pushed_start < to {
                buf.extend_from_slice(
                    &overlay.pushed[pushed_start - overlay.base_len..to - overlay.base_len],
                );
            }
            return;
        }
        self.read_stored_into(&state.holes, from, to, buf);
    }

    fn read_stored_into(
        &self,
        holes: &BTreeSet<usize>,
        from: usize,
        to: usize,
        buf: &mut Vec<V::T>,
    ) {
        let to = to.min(self.vec.len());
        if from >= to {
            return;
        }
        if holes.is_empty() {
            self.vec.read_into_at(from, to, buf);
            return;
        }
        buf.reserve(to - from);
        let mut start = from;
        for &hole in holes.range(from..to) {
            if start < hole {
                self.vec.read_into_at(start, hole, buf);
            }
            start = hole + 1;
        }
        if start < to {
            self.vec.read_into_at(start, to, buf);
        }
    }
}

impl<V> ReadableVec<V::I, V::T> for ReadOnlyMutableVec<V>
where
    V: TypedVec + ReadableVec<V::I, V::T>,
{
    #[inline(always)]
    fn cursor_chunk_size(&self) -> usize {
        self.vec.cursor_chunk_size()
    }

    #[inline(always)]
    fn collect_one_at(&self, index: usize) -> Option<V::T> {
        let state = self.published.read();
        if let Some(overlay) = state.pending.as_ref() {
            if let Some(value) = overlay.get(index) {
                return Some(value);
            }
            if index >= overlay.base_len {
                return None;
            }
            return self.vec.collect_one_at(index);
        }
        if !state.holes.is_empty() && state.holes.contains(&index) {
            return None;
        }
        self.vec.collect_one_at(index)
    }

    fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<V::T>) {
        let state = self.published.read();
        if state.pending.is_none() {
            self.read_stored_into(&state.holes, from, to, buf);
            return;
        }
        drop(state);
        let to = to.min(self.len());
        if from >= to {
            return;
        }
        buf.reserve(to - from);
        let mut pos = from;
        while pos < to {
            let end = (pos + READ_CHUNK).min(to);
            self.read_chunk_into(pos, end, buf);
            pos = end;
        }
    }

    #[inline]
    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<V::T>) {
        let state = self.published.read();
        if state.pending.is_none() {
            if state.holes.is_empty() {
                self.vec.read_sorted_into_at(indices, out);
                return;
            }
            let valid = &indices[..indices.partition_point(|&i| i < self.vec.len())];
            let (Some(&first), Some(&last)) = (valid.first(), valid.last()) else {
                return;
            };
            if last - first < valid.len() && valid.len() > 1 {
                let mut holes = state.holes.range(first..=last).peekable();
                let requested: Vec<_> = valid
                    .iter()
                    .copied()
                    .filter(|&index| {
                        while holes.peek().is_some_and(|&&hole| hole < index) {
                            holes.next();
                        }
                        holes.peek() != Some(&&index)
                    })
                    .collect();
                self.vec.read_sorted_into_at(&requested, out);
                return;
            }
            out.reserve(valid.len());
            for &index in valid {
                if !state.holes.contains(&index)
                    && let Some(value) = self.vec.collect_one_at(index)
                {
                    out.push(value);
                }
            }
            return;
        }
        drop(state);
        out.reserve(indices.len());
        for chunk in indices.chunks(READ_CHUNK) {
            let state = self.published.read();
            if let Some(overlay) = state.pending.as_ref() {
                let len = overlay.len();
                let valid = &chunk[..chunk.partition_point(|&i| i < len)];
                for &index in valid {
                    if let Some(value) = overlay.get(index) {
                        out.push(value);
                    } else if index < overlay.base_len
                        && let Some(value) = self.vec.collect_one_at(index)
                    {
                        out.push(value);
                    }
                }
                continue;
            }
            debug_assert!(state.holes.is_empty());
            self.vec.read_sorted_into_at(chunk, out);
        }
    }

    #[inline]
    fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(V::T)) {
        self.fold_range_at(from, to, (), |(), value| f(value));
    }

    fn try_fold_range_at<B, E, F>(&self, from: usize, to: usize, init: B, mut f: F) -> Result<B, E>
    where
        Self: Sized,
        F: FnMut(B, V::T) -> Result<B, E>,
    {
        // Holds `published.read()` across `f`; callers must not re-enter this vec from `f`.
        let state = self.published.read();
        if state.pending.is_none() {
            let len = self.vec.len();
            let from = from.min(len);
            let to = to.min(len);
            if from >= to {
                return Ok(init);
            }
            if state.holes.is_empty() {
                return self.vec.try_fold_range_at(from, to, init, f);
            }
            let mut start = from;
            let mut acc = init;
            for &hole in state.holes.range(from..to) {
                if start < hole {
                    acc = self.vec.try_fold_range_at(start, hole, acc, &mut f)?;
                }
                start = hole + 1;
            }
            return self.vec.try_fold_range_at(start, to, acc, f);
        }
        drop(state);
        let len = self.len();
        let from = from.min(len);
        let to = to.min(len);
        if from >= to {
            return Ok(init);
        }

        let mut acc = init;
        let mut chunk = Vec::with_capacity(READ_CHUNK.min(to - from));
        let mut pos = from;
        while pos < to {
            let end = (pos + READ_CHUNK).min(to);
            chunk.clear();
            self.read_chunk_into(pos, end, &mut chunk);
            for value in chunk.drain(..) {
                acc = f(acc, value)?;
            }
            pos = end;
        }
        Ok(acc)
    }
}
