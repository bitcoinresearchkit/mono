use std::{marker::PhantomData, mem, sync::Arc};

use schemars::JsonSchema;
use vecdb::{
    AnyVec, CheckedSub, Cursor, Formattable, READ_CHUNK_SIZE, ReadableBoxedVec,
    ReadableCloneableVec, ReadableVec, SparseRead, TypedVec, VecIndex, VecValue, Version,
};

/// How a value is taken from the one before it.
pub trait PreviousDelta<S>: Send + Sync + 'static {
    fn delta(current: S, previous: S) -> S;
}

/// `current - previous`, zero where it would go below zero.
pub struct Sub;

impl<S: CheckedSub + Default> PreviousDelta<S> for Sub {
    #[inline]
    fn delta(current: S, previous: S) -> S {
        current.checked_sub(previous).unwrap_or_default()
    }
}

/// [`Sub`] over values that may be missing: a missing current stays missing, a missing previous
/// counts as zero (a running total read before its first block).
pub struct SubOption;

impl<S: CheckedSub + Default> PreviousDelta<Option<S>> for SubOption {
    #[inline]
    fn delta(current: Option<S>, previous: Option<S>) -> Option<S> {
        current.map(|current| Sub::delta(current, previous.unwrap_or_default()))
    }
}

/// Lazy `source[index] - source[index - 1]` by `D`, with the default value before the first.
pub struct LazyPreviousDeltaVec<I, S, D = Sub>
where
    I: VecIndex,
    S: VecValue,
{
    name: Arc<str>,
    base_version: Version,
    source: ReadableBoxedVec<I, S>,
    _delta: PhantomData<fn() -> D>,
}

impl<I: VecIndex, S: VecValue, D> Clone for LazyPreviousDeltaVec<I, S, D> {
    fn clone(&self) -> Self {
        Self {
            name: self.name.clone(),
            base_version: self.base_version,
            source: self.source.clone(),
            _delta: PhantomData,
        }
    }
}

impl<I, S, D> LazyPreviousDeltaVec<I, S, D>
where
    I: VecIndex,
    S: VecValue,
{
    pub fn new(
        name: &str,
        version: Version,
        source: &(impl ReadableCloneableVec<I, S> + ?Sized),
    ) -> Self {
        Self {
            name: Arc::from(name),
            base_version: version,
            source: source.read_only_boxed_clone(),
            _delta: PhantomData,
        }
    }
}

impl<I, S, D> AnyVec for LazyPreviousDeltaVec<I, S, D>
where
    I: VecIndex,
    S: VecValue,
    D: 'static,
{
    fn version(&self) -> Version {
        self.base_version + self.source.version()
    }

    fn name(&self) -> &str {
        &self.name
    }

    fn len(&self) -> usize {
        self.source.len()
    }

    fn is_mutable(&self) -> bool {
        self.source.is_mutable()
    }

    vecdb::any_vec_type_methods!(I, S);
}

impl<I, S, D> TypedVec for LazyPreviousDeltaVec<I, S, D>
where
    I: VecIndex,
    S: VecValue,
    D: 'static,
{
    type I = I;
    type T = S;
}

impl<I, S, D> LazyPreviousDeltaVec<I, S, D>
where
    I: VecIndex,
    S: VecValue + Default,
    D: PreviousDelta<S>,
{
    fn for_each_input(&self, from: usize, to: usize, mut each: impl FnMut(usize, &[S], &mut S)) {
        let to = to.min(self.len());
        if from >= to {
            return;
        }
        let mut previous = if from == 0 { Some(S::default()) } else { None };
        let mut emitted = from;
        self.source
            .for_each_chunk_at(from.saturating_sub(1), to, &mut |_, mut values| {
                if previous.is_none() {
                    previous = Some(values[0].clone());
                    values = &values[1..];
                }
                if !values.is_empty() {
                    each(emitted, values, previous.as_mut().unwrap());
                    emitted += values.len();
                }
            });
    }

    fn append_delta(values: &[S], previous: &mut S, out: &mut Vec<S>) {
        let (first, rest) = values.split_first().expect("input chunks are nonempty");
        out.push(D::delta(first.clone(), previous.clone()));
        out.extend(
            rest.iter()
                .cloned()
                .zip(values.iter().cloned())
                .map(|(current, previous)| D::delta(current, previous)),
        );
        *previous = values.last().unwrap().clone();
    }
}

impl<I, S, D> ReadableVec<I, S> for LazyPreviousDeltaVec<I, S, D>
where
    I: VecIndex,
    S: VecValue + Default,
    D: PreviousDelta<S>,
{
    fn cursor_chunk_size(&self) -> usize {
        self.source.cursor_chunk_size()
    }

    fn read_into_at(&self, from: usize, to: usize, buf: &mut Vec<S>) {
        buf.reserve(to.min(self.len()).saturating_sub(from));
        self.for_each_input(from, to, |_, values, previous| {
            Self::append_delta(values, previous, buf);
        });
    }

    fn for_each_chunk_at(&self, from: usize, to: usize, f: &mut dyn FnMut(usize, &[S])) {
        let chunk_size = self.cursor_chunk_size().clamp(1, READ_CHUNK_SIZE);
        let mut output = Vec::new();
        self.for_each_input(from, to, |at, values, previous| {
            for (offset, values) in values.chunks(chunk_size).enumerate() {
                output.clear();
                Self::append_delta(values, previous, &mut output);
                f(at + offset * chunk_size, &output);
            }
        });
    }

    fn for_each_range_dyn_at(&self, from: usize, to: usize, f: &mut dyn FnMut(S)) {
        self.for_each_chunk_at(from, to, &mut |_, values| {
            values.iter().cloned().for_each(&mut *f);
        });
    }

    fn try_fold_range_at<B, E, G: FnMut(B, S) -> Result<B, E>>(
        &self,
        from: usize,
        to: usize,
        init: B,
        mut fold: G,
    ) -> Result<B, E> {
        let mut accumulator = Some(Ok(init));
        self.for_each_input(from, to, |_, values, previous| {
            accumulator = Some(accumulator.take().unwrap().and_then(|accumulator| {
                values
                    .iter()
                    .cloned()
                    .try_fold(accumulator, |accumulator, current| {
                        let previous = mem::replace(previous, current.clone());
                        fold(accumulator, D::delta(current, previous))
                    })
            }));
        });
        accumulator.unwrap()
    }

    fn collect_one_at(&self, index: usize) -> Option<S> {
        let current = self.source.collect_one_at(index)?;
        let previous = index
            .checked_sub(1)
            .and_then(|index| self.source.collect_one_at(index))
            .unwrap_or_default();
        Some(D::delta(current, previous))
    }

    fn read_sorted_into_at(&self, indices: &[usize], out: &mut Vec<S>) {
        let len = self.len();
        let indices = &indices[..indices.partition_point(|&i| i < len)];
        if indices.len() > 1
            && indices.windows(2).all(|pair| pair[1] == pair[0] + 1)
            && !self.source.is_mutable()
        {
            self.read_into_at(indices[0], indices[indices.len() - 1] + 1, out);
            return;
        }
        if let (Some(&first), Some(&last)) = (indices.first(), indices.last())
            && last - first >= indices.len()
            && !self.source.is_mutable()
            && let Some(values) = SparseRead::try_new(&*self.source, indices, |i| i.checked_sub(1))
        {
            out.extend((0..indices.len()).map(|slot| {
                D::delta(
                    values.current(slot),
                    values.previous(slot).unwrap_or_default(),
                )
            }));
            return;
        }
        let mut source = Cursor::new(&*self.source);
        let mut cached: Option<(usize, S)> = None;

        out.reserve(indices.len());
        for &index in indices {
            if let Some((cached_index, ref value)) = cached
                && cached_index == index
            {
                out.push(value.clone());
                continue;
            }

            let previous = index
                .checked_sub(1)
                .and_then(|index| source.get(index))
                .unwrap_or_default();
            let Some(current) = source.get(index) else {
                continue;
            };
            let value = D::delta(current, previous);
            cached = Some((index, value.clone()));
            out.push(value);
        }
    }
}

bitview_traversable::leaf!([I, S, D] LazyPreviousDeltaVec<I, S, D> where
    I: VecIndex,
    S: VecValue + Default + Formattable + JsonSchema,
    D: PreviousDelta<S>,
);
