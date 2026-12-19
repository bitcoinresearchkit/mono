use crate::bit_writer::BitWriter;
use crate::chunk_config::PagingSpec;
use crate::data_types::{Number, NumberType};
use crate::dyn_slices::DynNumberSlice;
use crate::errors::{PcoError, PcoResult};
use crate::macros::match_number_enum;
use crate::metadata::ChunkMeta;
use crate::standalone::constants::*;
use crate::{bits, wrapped, ChunkConfig};
use std::io::Write;

unsafe fn write_varint<W: Write>(n: u64, writer: &mut BitWriter<W>) {
  let power = if n == 0 { 1 } else { n.ilog2() + 1 };
  writer.write_uint(power - 1, BITS_TO_ENCODE_VARINT_POWER);
  writer.write_uint(bits::lowest_bits(n, power), power);
}

/// Top-level entry point for compressing standalone .pco files.
///
/// Example of the lowest level API for writing a .pco file:
/// ```
/// use pco::ChunkConfig;
/// use pco::standalone::FileCompressor;
/// # use pco::errors::PcoResult;
///
/// # fn main() -> PcoResult<()> {
/// let mut compressed = Vec::new();
/// let file_compressor = FileCompressor::default();
/// file_compressor.write_header(&mut compressed)?;
/// for chunk in [vec![1, 2, 3], vec![4, 5]] {
///   file_compressor.chunk_compressor::<i64>(
///     &chunk,
///     &ChunkConfig::default(),
///   )?.write(&mut compressed)?;
/// }
/// file_compressor.write_footer(&mut compressed)?;
/// // now `compressed` is a complete .pco file with 2 chunks
/// # Ok(())
/// # }
/// ```
///
/// A .pco file should contain a header, followed by any number of chunks,
/// followed by a footer.
#[derive(Clone, Debug, Default)]
pub struct FileCompressor {
  inner: wrapped::FileCompressor,
  n_hint: usize,
  uniform_type: Option<NumberType>,
}

impl FileCompressor {
  /// Optionally specify a hint for the count of numbers in this entire file.
  ///
  /// If set correctly, this can improve performance of decompressing the
  /// entire file at once.
  pub(crate) fn with_n_hint(mut self, n: usize) -> Self {
    self.n_hint = n;
    self
  }

  /// Optionally specify a [`NumberType`][crate::data_types::NumberType] that
  /// all chunks in this file must share.
  ///
  /// This allows decompressors to know with certainty that all chunks will
  /// share this number type and also allows for typed empty files, which are
  /// otherwise impossible.
  pub fn with_uniform_type(mut self, number_type: Option<NumberType>) -> Self {
    self.uniform_type = number_type;
    self
  }

  /// Writes a short header to the destination.
  ///
  /// Will return an error if the provided `Write` errors.
  pub fn write_header<W: Write>(&self, dst: W) -> PcoResult<W> {
    let mut writer = BitWriter::new(dst, STANDALONE_HEADER_PADDING);
    writer.write_aligned_bytes(&MAGIC_HEADER)?;
    unsafe {
      writer.write_usize(
        CURRENT_STANDALONE_VERSION,
        BITS_TO_ENCODE_STANDALONE_VERSION,
      );
      let uniform_number_type_byte = match self.uniform_type {
        Some(number_type) => number_type as u8,
        None => 0,
      };
      writer.write_aligned_bytes(&[uniform_number_type_byte])?;

      write_varint(self.n_hint as u64, &mut writer);
    }
    writer.finish_byte();
    writer.flush()?;
    let dst = writer.into_inner();
    self.inner.write_header(dst)
  }

  /// Creates a `ChunkCompressor` that can be used to write entire chunks
  /// at a time.
  ///
  /// Will return an error if any arguments provided are invalid.
  ///
  /// Although this doesn't write anything yet, it does the bulk of
  /// compute necessary for the compression.
  /// The config's paging spec does not affect this; it will always produce a
  /// single chunk.
  pub fn chunk_compressor<T: Number>(
    &self,
    src: &[T],
    config: &ChunkConfig,
  ) -> PcoResult<ChunkCompressor> {
    let mut scratch = wrapped::EncodeScratch::default();
    self.chunk_compressor_dyn(DynNumberSlice::new(src), config, &mut scratch)
  }

  pub(crate) fn chunk_compressor_with_scratch<T: Number>(
    &self,
    src: &[T],
    config: &ChunkConfig,
    scratch: &mut wrapped::EncodeScratch,
  ) -> PcoResult<ChunkCompressor> {
    self.chunk_compressor_dyn(DynNumberSlice::new(src), config, scratch)
  }

  pub(crate) fn chunk_compressor_dyn(
    &self,
    src: DynNumberSlice,
    config: &ChunkConfig,
    scratch: &mut wrapped::EncodeScratch,
  ) -> PcoResult<ChunkCompressor> {
    let (number_type, n) = match_number_enum!(
      src,
      DynNumberSlice<T>(inner) => {
        (NumberType::new::<T>(), inner.len())
      }
    );
    if let Some(uniform_type) = self.uniform_type {
      if number_type != uniform_type {
        return Err(PcoError::corruption(format!(
          "number type {:?} does not match uniform type {:?}",
          number_type, uniform_type,
        )));
      }
    }

    let mut config = config.clone();
    config.paging_spec = PagingSpec::Exact(vec![n]);

    let cc = wrapped::ChunkCompressor::new(src, &config, scratch)?;
    Ok(ChunkCompressor {
      inner: cc,
      number_type,
    })
  }

  /// Writes a short footer to the destination.
  ///
  /// Will return an error if the provided `Write` errors.
  pub fn write_footer<W: Write>(&self, mut dst: W) -> PcoResult<W> {
    dst.write_all(&[MAGIC_TERMINATION_BYTE])?;
    Ok(dst)
  }
}

/// Holds metadata about a chunk and supports compression.
#[derive(Clone, Debug)]
pub struct ChunkCompressor {
  inner: wrapped::ChunkCompressor,
  number_type: NumberType,
}

impl ChunkCompressor {
  /// Returns pre-computed information about the chunk.
  pub fn meta(&self) -> &ChunkMeta {
    self.inner.meta()
  }

  /// Returns an estimate of the overall size of the chunk.
  ///
  /// This can be useful when building the file as a `Vec<u8>` in memory;
  /// you can `.reserve(chunk_compressor.size_hint())` ahead of time.
  pub(crate) fn size_hint(&self) -> usize {
    1 + BITS_TO_ENCODE_N_ENTRIES.div_ceil(8) as usize + self.inner.size_hint()
  }

  /// Writes an entire chunk to the destination.
  ///
  /// Will return an error if the provided `Write` errors.
  pub fn write<W: Write>(&mut self, dst: W) -> PcoResult<W> {
    let mut scratch = wrapped::EncodeScratch::default();
    self.write_with_scratch(dst, &mut scratch)
  }

  pub(crate) fn write_with_scratch<W: Write>(
    &mut self,
    mut dst: W,
    scratch: &mut wrapped::EncodeScratch,
  ) -> PcoResult<W> {
    let n = self.inner.page_n(0);
    let n_m1 = (n - 1) as u32;
    let [b0, b1, b2, _] = n_m1.to_le_bytes();
    dst.write_all(&[self.number_type as u8, b0, b1, b2])?;
    let dst = self.inner.write_meta_with_scratch(dst, scratch)?;
    self.inner.write_page_with_scratch(0, dst, scratch)
  }
}
