use std::{marker::PhantomData, ops::Range};

use super::{CompressionStrategy, Page};
use crate::{Error, Result, VecValue};

pub struct PageDecoder<T, S>
where
    T: VecValue,
    S: CompressionStrategy<T>,
{
    /// Header start of the chunk `decoder` was reset for.
    chunk_start: u64,
    decoder: S::Decoder,
    marker: PhantomData<T>,
}

impl<T, S> Default for PageDecoder<T, S>
where
    T: VecValue,
    S: CompressionStrategy<T>,
{
    fn default() -> Self {
        Self {
            chunk_start: u64::MAX,
            decoder: S::Decoder::default(),
            marker: PhantomData,
        }
    }
}

impl<T, S> PageDecoder<T, S>
where
    T: VecValue,
    S: CompressionStrategy<T>,
{
    fn decoder(&mut self, page: Page, header: &[u8]) -> Result<&mut S::Decoder> {
        if self.chunk_start != page.header_start {
            // A failed reset leaves no chunk current.
            self.chunk_start = u64::MAX;
            S::reset_decoder(&mut self.decoder, header)?;
            self.chunk_start = page.header_start;
        }
        Ok(&mut self.decoder)
    }

    /// Appends at least `needed_len.min(expected_len)` values from the start of one page.
    fn append_page_prefix(
        &mut self,
        page: Page,
        header: &[u8],
        body: &[u8],
        expected_len: usize,
        needed_len: usize,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        let min_len = needed_len.min(expected_len);
        let before = dst.len();
        if page.raw {
            if needed_len >= expected_len {
                S::bytes_to_values_append(body, expected_len, dst)?;
            } else {
                Self::raw_range_append(body, 0..min_len, dst)?;
            }
        } else {
            S::decompress_page_append(
                self.decoder(page, header)?,
                body,
                expected_len,
                min_len,
                dst,
            )?;
        }
        let actual_len = dst.len() - before;
        if actual_len < min_len || actual_len > expected_len {
            return Err(Error::DecompressionMismatch {
                expected_len: min_len,
                actual_len,
            });
        }
        Ok(())
    }

    /// Replaces `dst` with a prefix of at least `needed_len.min(expected_len)` values of one page.
    pub fn decode_into(
        &mut self,
        page: Page,
        header: &[u8],
        body: &[u8],
        expected_len: usize,
        needed_len: usize,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        dst.clear();
        self.append_page_prefix(page, header, body, expected_len, needed_len, dst)
    }

    /// Appends values `range` of one page: a raw page converts only those bytes; a compressed
    /// page decodes only up to `range.end` (rounded to the strategy's batch size), in place when
    /// the range starts the page, else through `scratch`.
    #[allow(clippy::too_many_arguments)]
    pub fn decode_range_append(
        &mut self,
        page: Page,
        header: &[u8],
        body: &[u8],
        values_count: usize,
        range: Range<usize>,
        scratch: &mut Vec<T>,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        if page.raw {
            return Self::raw_range_append(body, range, dst);
        }
        if range.start == 0 {
            let before = dst.len();
            self.append_page_prefix(page, header, body, values_count, range.end, dst)?;
            dst.truncate(before + range.end);
        } else {
            self.decode_into(page, header, body, values_count, range.end, scratch)?;
            dst.extend_from_slice(&scratch[range]);
        }
        Ok(())
    }

    /// Appends values `range` of a raw page, converting only those bytes.
    pub fn raw_range_append(body: &[u8], range: Range<usize>, dst: &mut Vec<T>) -> Result<()> {
        let size = size_of::<T>();
        S::bytes_to_values_append(
            &body[range.start * size..range.end * size],
            range.len(),
            dst,
        )
    }
}
