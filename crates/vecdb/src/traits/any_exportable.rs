use std::any::Any;

use crate::{
    AnyVec, Error, Formattable, ReadableVec, Result, TypedVec, ValueWriter, nullable,
    traits::formattable::EMPTY_CSV_CELL,
};

use super::chunk_folds::chunk_end;

/// Type-erased trait for vectors that serialize their values (JSON, CSV, value by value). [`Any`]
/// gives the vector itself back to a reader that knows its type.
pub trait AnyExportableVec: AnyVec + Any {
    /// Whether JSON values can be `null`: missing or undefined (see [`Formattable`]).
    fn nullable(&self) -> bool;

    /// Write JSON array to output buffer
    fn write_json(&self, from: Option<usize>, to: Option<usize>, buf: &mut Vec<u8>) -> Result<()>;

    /// Write one value as raw JSON, if the index is in bounds.
    fn write_json_value_at(&self, index: usize, buf: &mut Vec<u8>) -> Result<()>;

    /// Write the range as CSV cells, one per line, an empty one as [`EMPTY_CSV_CELL`].
    fn write_csv_column(
        &self,
        from: Option<usize>,
        to: Option<usize>,
        buf: &mut Vec<u8>,
    ) -> Result<()>;

    fn create_writer(&self, from: Option<i64>, to: Option<i64>) -> Box<dyn ValueWriter + '_>;
}

impl<V> AnyExportableVec for V
where
    V: TypedVec,
    V: ReadableVec<V::I, V::T>,
    V::T: Formattable,
{
    fn nullable(&self) -> bool {
        nullable::<V::T>()
    }

    fn write_json(&self, from: Option<usize>, to: Option<usize>, buf: &mut Vec<u8>) -> Result<()> {
        let len = self.len();
        let from_idx = from.unwrap_or(0);
        let to_idx = to.unwrap_or(len).min(len);

        let count = to_idx.saturating_sub(from_idx);
        buf.reserve(count * 20 + 2);

        buf.push(b'[');
        self.for_each_range_at(from_idx, to_idx, |value: V::T| {
            value.fmt_json(buf);
            // Clients type `null` only where a type declares it.
            debug_assert!(
                nullable::<V::T>() || !buf.ends_with(b"null"),
                "a JSON `null` from a type that declares neither `MISSING` nor `UNDEFINED`"
            );
            buf.push(b',');
        });
        if buf.last() == Some(&b',') {
            buf.pop();
        }
        buf.push(b']');

        Ok(())
    }

    fn write_json_value_at(&self, index: usize, buf: &mut Vec<u8>) -> Result<()> {
        if let Some(value) = self.collect_one_at(index) {
            value.fmt_json(buf);
        }
        Ok(())
    }

    fn write_csv_column(
        &self,
        from: Option<usize>,
        to: Option<usize>,
        buf: &mut Vec<u8>,
    ) -> Result<()> {
        let len = self.len();
        let from_idx = from.unwrap_or(0);
        let to_idx = to.unwrap_or(len).min(len);

        let count = to_idx.saturating_sub(from_idx);
        buf.reserve(count * 20);

        self.for_each_range_at(from_idx, to_idx, |value: V::T| {
            let start = buf.len();
            value.fmt_csv(buf);
            if buf.len() == start {
                buf.extend_from_slice(EMPTY_CSV_CELL);
            }
            buf.push(b'\n');
        });
        Ok(())
    }

    fn create_writer(&self, from: Option<i64>, to: Option<i64>) -> Box<dyn ValueWriter + '_> {
        let at = from.map(|i| self.i64_to_usize(i)).unwrap_or(0);
        let to = to
            .map(|i| self.i64_to_usize(i))
            .unwrap_or_else(|| self.len());
        let chunk_size = self.cursor_chunk_size().max(1);
        Box::new(ChunkWriter {
            vec: self,
            at,
            to,
            chunk_size,
            values: Vec::with_capacity(chunk_size.min(to.saturating_sub(at))),
            next: 0,
        })
    }
}

/// Streams a range through one reusable chunk buffer.
struct ChunkWriter<'a, V, T> {
    vec: &'a V,
    at: usize,
    to: usize,
    chunk_size: usize,
    values: Vec<T>,
    next: usize,
}

impl<V> ValueWriter for ChunkWriter<'_, V, V::T>
where
    V: TypedVec + ReadableVec<V::I, V::T>,
    V::T: Formattable,
{
    fn write_next(&mut self, buf: &mut Vec<u8>) -> Result<()> {
        while self.next == self.values.len() {
            if self.at >= self.to {
                return Err(Error::IteratorEnded);
            }
            let end = chunk_end(self.at, self.chunk_size, self.to);
            self.values.clear();
            self.next = 0;
            self.vec.read_into_at(self.at, end, &mut self.values);
            self.at = end;
        }
        let value = &self.values[self.next];
        self.next += 1;
        value.fmt_csv(buf);
        Ok(())
    }
}
