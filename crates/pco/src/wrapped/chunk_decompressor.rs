use std::{any, marker::PhantomData};

use better_io::BetterBufRead;

use crate::{
  chunk_latent_decompressor::DynChunkLatentDecompressor,
  data_types::Number,
  errors::{PcoError, PcoResult},
  metadata::{
    delta_encoding::LatentVarDeltaEncoding, ChunkLatentVarMeta, ChunkMeta, LatentVarKey, Mode,
    PerLatentVar,
  },
  wrapped::PageDecompressor,
};

#[derive(Clone, Debug)]
pub struct ChunkDecompressorInner {
  pub(crate) meta: ChunkMeta,
  pub(crate) per_latent_var: PerLatentVar<DynChunkLatentDecompressor>,
}

fn reset_optional_latent_var(
  slot: &mut Option<DynChunkLatentDecompressor>,
  meta: Option<&ChunkLatentVarMeta>,
  delta_encoding: LatentVarDeltaEncoding,
) {
  match (slot, meta) {
    (Some(existing), Some(latent_var)) => {
      DynChunkLatentDecompressor::reset_or_create(existing, latent_var, delta_encoding);
    }
    (slot, Some(latent_var)) => {
      *slot = Some(DynChunkLatentDecompressor::create(
        latent_var,
        delta_encoding,
      ));
    }
    (slot, None) => {
      *slot = None;
    }
  }
}

impl ChunkDecompressorInner {
  fn new(meta: ChunkMeta) -> Self {
    let per_latent_var = meta.per_latent_var.as_ref().map(|key, latent_var| {
      let delta_encoding = meta.delta_encoding.for_latent_var(key);
      DynChunkLatentDecompressor::create(latent_var, delta_encoding)
    });

    Self {
      meta,
      per_latent_var,
    }
  }

  fn reset(&mut self, meta: ChunkMeta) {
    reset_optional_latent_var(
      &mut self.per_latent_var.delta,
      meta.per_latent_var.delta.as_ref(),
      meta.delta_encoding.for_latent_var(LatentVarKey::Delta),
    );
    DynChunkLatentDecompressor::reset_or_create(
      &mut self.per_latent_var.primary,
      &meta.per_latent_var.primary,
      meta.delta_encoding.for_latent_var(LatentVarKey::Primary),
    );
    reset_optional_latent_var(
      &mut self.per_latent_var.secondary,
      meta.per_latent_var.secondary.as_ref(),
      meta.delta_encoding.for_latent_var(LatentVarKey::Secondary),
    );
    self.meta = meta;
  }

  pub fn n_latents_per_delta_state(&self) -> usize {
    self
      .meta
      .delta_encoding
      .for_latent_var(LatentVarKey::Primary)
      .n_latents_per_state()
  }
}

/// Holds metadata about a chunk and can produce page decompressors.
#[derive(Clone, Debug)]
pub struct ChunkDecompressor<T: Number> {
  pub(crate) inner: ChunkDecompressorInner,
  phantom: PhantomData<T>,
}

impl<T: Number> ChunkDecompressor<T> {
  fn validate_mode(mode: &Mode) -> PcoResult<()> {
    if !T::mode_is_valid(mode) {
      return Err(PcoError::corruption(format!(
        "invalid mode for {} number type: {:?}",
        any::type_name::<T>(),
        mode
      )));
    }
    Ok(())
  }

  pub(crate) fn new(meta: ChunkMeta) -> PcoResult<Self> {
    Self::validate_mode(&meta.mode)?;

    Ok(Self {
      inner: ChunkDecompressorInner::new(meta),
      phantom: PhantomData,
    })
  }

  pub(crate) fn reset(&mut self, meta: ChunkMeta) -> PcoResult<()> {
    Self::validate_mode(&meta.mode)?;

    self.inner.reset(meta);
    Ok(())
  }

  /// Reads metadata for a page and returns a `PageDecompressor` and the
  /// remaining input.
  ///
  /// Will return an error if corruptions or insufficient data are found.
  ///
  /// Even though this takes `&mut self`, the page decompressor only mutates the
  /// chunk decompressor's scratch buffers and has no effect on the
  /// decompression of later pages.
  pub fn page_decompressor<R: BetterBufRead>(
    &mut self,
    src: R,
    n: usize,
  ) -> PcoResult<PageDecompressor<'_, T, R>> {
    PageDecompressor::<T, R>::new(src, self, n)
  }
}
