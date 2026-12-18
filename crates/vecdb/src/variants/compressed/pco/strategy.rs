use std::{
    marker::PhantomData,
    mem::{MaybeUninit, align_of, size_of},
    slice,
};

use pco::{
    ChunkConfig, PagingSpec,
    wrapped::{ChunkCompressor, ChunkDecompressor, EncodeScratch, FileCompressor, FileDecompressor},
};

use super::{super::inner::CompressionStrategy, value::PcoVecValue};
use crate::{EncodedChunk, Error, Format, Result, likely};

/// PCO level of every vecdb series, kept for read speed. On live per-input chunks (40 GB, m6-2,
/// 2026-11-17) level 8 saves 1.2-1.7% (0.47-0.69 GB) but cold page reads take +1-6 µs (+14-85%)
/// and compression 1.5-1.9x as long; level 3 is 16% larger.
const LEVEL: usize = 6;

#[derive(Debug, Clone, Copy)]
pub struct PcodecStrategy<T>(PhantomData<T>);

impl_bytes_value_strategy!(PcodecStrategy, PcoVecValue);

impl<T> PcodecStrategy<T>
where
    T: PcoVecValue,
{
    #[inline]
    fn decode_uninit(
        decoder: &mut ChunkDecompressor<T::NumberType>,
        body: &[u8],
        expected_len: usize,
        dst: &mut [MaybeUninit<T::NumberType>],
    ) -> Result<()> {
        let decode_len = dst.len();
        debug_assert!(decode_len <= expected_len);

        let mut page = decoder.page_decompressor(body, expected_len)?;
        let progress = page.read_uninit(dst)?;

        if likely(progress.n_processed == decode_len) {
            Ok(())
        } else {
            Err(Error::DecompressionMismatch {
                expected_len: decode_len,
                actual_len: progress.n_processed,
            })
        }
    }

    #[inline]
    fn decode_numbers(
        decoder: &mut ChunkDecompressor<T::NumberType>,
        body: &[u8],
        expected_len: usize,
        decode_len: usize,
        dst: &mut Vec<T::NumberType>,
    ) -> Result<()> {
        dst.clear();
        dst.reserve(decode_len);
        Self::decode_uninit(
            decoder,
            body,
            expected_len,
            &mut dst.spare_capacity_mut()[..decode_len],
        )?;
        // SAFETY: decode_uninit initialized the complete spare-capacity slice.
        unsafe { dst.set_len(decode_len) };
        Ok(())
    }

    #[inline]
    fn decode_transparent_append(
        decoder: &mut ChunkDecompressor<T::NumberType>,
        body: &[u8],
        expected_len: usize,
        decode_len: usize,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        debug_assert!(T::IS_TRANSPARENT);
        debug_assert_eq!(size_of::<T>(), size_of::<T::NumberType>());
        debug_assert_eq!(align_of::<T>(), align_of::<T::NumberType>());

        let initial_len = dst.len();
        dst.reserve(decode_len);
        let spare = &mut dst.spare_capacity_mut()[..decode_len];
        // SAFETY: The Pco contract guarantees identical layouts and valid bit
        // patterns when IS_TRANSPARENT is true. MaybeUninit preserves the
        // underlying value layout.
        let numbers = unsafe {
            slice::from_raw_parts_mut(
                spare.as_mut_ptr().cast::<MaybeUninit<T::NumberType>>(),
                spare.len(),
            )
        };
        Self::decode_uninit(decoder, body, expected_len, numbers)?;
        // SAFETY: decode_uninit initialized the complete spare-capacity slice
        // with NumberType values, which are valid T values by the Pco contract.
        unsafe { dst.set_len(initial_len + decode_len) };
        Ok(())
    }
}

fn encode_pco_chunk(
    file: &FileCompressor,
    chunk: &mut ChunkCompressor,
    scratch: &mut EncodeScratch,
) -> Result<EncodedChunk> {
    let n_pages = chunk.n_pages();
    let mut bytes = Vec::with_capacity(
        pco::wrapped::guarantee::header_size() + chunk.size_hint() + n_pages,
    );
    bytes = file.write_header(bytes)?;
    bytes = chunk.write_meta_with_scratch(bytes, scratch)?;
    let header_len = bytes.len();
    let mut page_ends = Vec::with_capacity(n_pages);
    for page_index in 0..n_pages {
        let page_start = bytes.len();
        bytes = chunk.write_page_with_scratch(page_index, bytes, scratch)?;
        // VecDB reserves a zero-length body for unused page records.
        // PCO can encode constant pages entirely in the chunk header, so
        // give those valid pages one ignored padding byte.
        if bytes.len() == page_start {
            bytes.push(0);
        }
        page_ends.push(u32::try_from(bytes.len()).map_err(|_| Error::Overflow)?);
    }
    EncodedChunk::new(bytes, header_len, page_ends)
}

impl<T> CompressionStrategy<T> for PcodecStrategy<T>
where
    T: PcoVecValue,
{
    /// Reusable PCO encode scratch and converted-number buffer per worker.
    type Encoder = (EncodeScratch, Vec<T::NumberType>);

    /// The current chunk's decompressor and a number scratch buffer.
    type Decoder = (Option<ChunkDecompressor<T::NumberType>>, Vec<T::NumberType>);

    const FORMAT: Format = Format::Pco;

    const MAX_UNCOMPRESSED_CHUNK_SIZE: usize = 128 * 1024;

    fn compress_chunk(
        (scratch, converted): &mut Self::Encoder,
        values: &[T],
        values_per_page: usize,
    ) -> Result<EncodedChunk> {
        let config = ChunkConfig::default()
            .with_compression_level(LEVEL)
            .with_enable_8_bit(true)
            .with_paging_spec(PagingSpec::EqualPagesUpTo(values_per_page));
        let file = FileCompressor::default();
        let numbers = if T::IS_TRANSPARENT {
            debug_assert_eq!(size_of::<T>(), size_of::<T::NumberType>());
            debug_assert_eq!(align_of::<T>(), align_of::<T::NumberType>());
            // SAFETY: The Pco contract guarantees identical layouts and valid
            // bit patterns when IS_TRANSPARENT is true.
            unsafe { slice::from_raw_parts(values.as_ptr().cast::<T::NumberType>(), values.len()) }
        } else {
            converted.clear();
            converted.extend(values.iter().copied().map(T::to_number));
            converted.as_slice()
        };
        let mut chunk = file.chunk_compressor_with_scratch(numbers, &config, scratch)?;
        encode_pco_chunk(&file, &mut chunk, scratch)
    }

    fn reset_decoder(decoder: &mut Self::Decoder, header: &[u8]) -> Result<()> {
        let (file, rest) = match FileDecompressor::new(header) {
            Ok(v) => v,
            Err(e) => {
                decoder.0 = None;
                return Err(e.into());
            }
        };
        let res = match &mut decoder.0 {
            Some(chunk) => file.reset_chunk_decompressor(rest, chunk),
            None => file.chunk_decompressor(rest).map(|(chunk, rest)| {
                decoder.0 = Some(chunk);
                rest
            }),
        };
        match res {
            Ok([]) => Ok(()),
            Ok(_) => {
                decoder.0 = None;
                Err(Error::InvalidArgument("trailing PCO chunk header bytes"))
            }
            Err(e) => {
                decoder.0 = None;
                Err(e.into())
            }
        }
    }

    #[inline]
    fn decompress_page_append(
        decoder: &mut Self::Decoder,
        body: &[u8],
        expected_len: usize,
        needed_len: usize,
        dst: &mut Vec<T>,
    ) -> Result<()> {
        let (Some(decompressor), numbers) = decoder else {
            unreachable!("pages decode after their chunk's reset");
        };
        let decode_len = needed_len
            .next_multiple_of(pco::FULL_BATCH_N)
            .min(expected_len);
        if T::IS_TRANSPARENT {
            return Self::decode_transparent_append(
                decompressor,
                body,
                expected_len,
                decode_len,
                dst,
            );
        }

        Self::decode_numbers(decompressor, body, expected_len, decode_len, numbers)?;
        dst.reserve(decode_len);
        for &number in numbers.iter() {
            dst.push(T::from_number(number)?);
        }
        Ok(())
    }
}
