use std::marker::PhantomData;

use lz4_flex::{compress_prepend_size, decompress_size_prepended};

use super::super::inner::CompressionStrategy;
use crate::{BytesVecValue, EncodedChunk, Format, Result, ValueStrategy};

#[derive(Debug, Clone, Copy)]
pub struct LZ4Strategy<T>(PhantomData<T>);

impl_bytes_value_strategy!(LZ4Strategy, BytesVecValue);

impl<T> CompressionStrategy<T> for LZ4Strategy<T>
where
    T: BytesVecValue,
{
    type Encoder = ();
    type Decoder = ();

    const FORMAT: Format = Format::LZ4;

    const MAX_UNCOMPRESSED_CHUNK_SIZE: usize = 8 * 1024;

    fn compress_chunk(
        _encoder: &mut Self::Encoder,
        values: &[T],
        _values_per_page: usize,
    ) -> Result<EncodedChunk> {
        EncodedChunk::single_page(compress_prepend_size(&Self::values_bytes(values)))
    }

    fn reset_decoder(_decoder: &mut Self::Decoder, _header: &[u8]) -> Result<()> {
        Ok(())
    }

    fn decompress_page_append(
        _decoder: &mut Self::Decoder,
        body: &[u8],
        expected_len: usize,
        _needed_len: usize,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        let decompressed = decompress_size_prepended(body)?;
        Self::bytes_to_values_append(&decompressed, expected_len, dst)
    }
}
