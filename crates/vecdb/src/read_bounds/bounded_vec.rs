use crate::{
    AnyExportableVec, Error, Result, ValueWriter, Version, i64_to_usize,
    traits::formattable::EMPTY_CSV_CELL,
};

use super::{BoundedWriter, ReadBounds};

/// An exported vector read through explicit per-index bounds.
///
/// Every operation reinstalls these bounds for nested lazy inputs, including
/// after a thread handoff. This deliberately does not implement the unbounded
/// vector traits or expose the underlying vector.
#[derive(Clone, Copy)]
pub struct BoundedVec<'a> {
    source: &'a dyn AnyExportableVec,
    bounds: &'a ReadBounds,
    limit: usize,
    null_values: bool,
}

impl<'a> BoundedVec<'a> {
    pub(super) fn new(
        source: &'a dyn AnyExportableVec,
        bounds: &'a ReadBounds,
        limit: usize,
    ) -> Self {
        Self {
            source,
            bounds,
            limit,
            null_values: false,
        }
    }

    pub fn with_null_values(mut self, null_values: bool) -> Self {
        self.null_values = null_values;
        self
    }

    pub fn name(&self) -> &str {
        self.source.name()
    }

    /// The bounds every operation installs: entering them once around many operations makes
    /// theirs join that scope.
    pub fn bounds(&self) -> &'a ReadBounds {
        self.bounds
    }

    pub fn version(&self) -> Version {
        self.source.version()
    }

    pub fn value_type_name(&self) -> &'static str {
        self.source.value_type_name()
    }

    pub fn visible_len(&self) -> usize {
        self.bounds.scope(|| self.source.len().min(self.limit))
    }

    /// The published bound of this vector's index: [`Self::visible_len`] ends below it where the
    /// vector holds fewer rows.
    pub fn bound(&self) -> usize {
        self.limit
    }

    fn range(&self, from: Option<usize>, to: Option<usize>) -> (usize, usize) {
        let len = self.visible_len();
        let to = to.unwrap_or(len).min(len);
        (from.unwrap_or(0).min(to), to)
    }

    fn signed_range(&self, from: Option<i64>, to: Option<i64>) -> (usize, usize) {
        let len = self.visible_len();
        let to = to.map(|to| i64_to_usize(to, len)).unwrap_or(len);
        let from = from.map(|from| i64_to_usize(from, len)).unwrap_or(0);
        (from.min(to), to)
    }

    fn range_count(&self, from: Option<i64>, to: Option<i64>) -> usize {
        let (from, to) = self.signed_range(from, to);
        to - from
    }

    pub fn range_weight(&self, from: Option<i64>, to: Option<i64>) -> usize {
        self.range_count(from, to)
            .saturating_mul(self.source.value_size())
    }

    pub fn write_json(
        &self,
        from: Option<usize>,
        to: Option<usize>,
        buf: &mut Vec<u8>,
    ) -> Result<()> {
        let (from, to) = self.range(from, to);
        if self.null_values {
            buf.push(b'[');
            for row in from..to {
                if row > from {
                    buf.push(b',');
                }
                buf.extend_from_slice(b"null");
            }
            buf.push(b']');
            return Ok(());
        }
        self.bounds
            .scope(|| self.source.write_json(Some(from), Some(to), buf))
    }

    pub fn write_json_value_at(&self, index: usize, buf: &mut Vec<u8>) -> Result<()> {
        if index >= self.visible_len() {
            return Ok(());
        }
        if self.null_values {
            buf.extend_from_slice(b"null");
            return Ok(());
        }
        self.bounds
            .scope(|| self.source.write_json_value_at(index, buf))
    }

    pub fn write_csv_column(
        &self,
        from: Option<usize>,
        to: Option<usize>,
        buf: &mut Vec<u8>,
    ) -> Result<()> {
        let (from, to) = self.range(from, to);
        if self.null_values {
            for _ in from..to {
                buf.extend_from_slice(EMPTY_CSV_CELL);
                buf.push(b'\n');
            }
            return Ok(());
        }
        self.bounds
            .scope(|| self.source.write_csv_column(Some(from), Some(to), buf))
    }

    pub fn create_writer(&self, from: Option<i64>, to: Option<i64>) -> BoundedWriter<'a> {
        let (from, to) = self.signed_range(from, to);
        let writer = if self.null_values {
            Box::new(NullWriter(to - from))
        } else {
            self.bounds.scope(|| self.source.create_writer(Some(from as i64), Some(to as i64)))
        };
        BoundedWriter::new(writer, self.bounds)
    }
}

struct NullWriter(usize);

impl ValueWriter for NullWriter {
    fn write_next(&mut self, _: &mut Vec<u8>) -> Result<()> {
        self.0 = self.0.checked_sub(1).ok_or(Error::IteratorEnded)?;
        Ok(())
    }
}
