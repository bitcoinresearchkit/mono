use bitview_primitives::{Multiple, PriceRatio};
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Cents, Height, Version};
use derive_more::{Deref, DerefMut};
use vecdb::{ComputeVec, Database, ReadableCloneableVec, ReadableVec, Rw, StorageMode};

use crate::{IndexSources, LazyPerBlock, Price, RatioPerBlock, ops::Quotient};

/// A lazy price view with a stored spot/price ratio.
#[derive(Deref, DerefMut, Traversable)]
pub struct PriceWithRatio<M: StorageMode = Rw> {
    #[deref]
    #[deref_mut]
    #[traversable(flatten, rename = "value")]
    price: Price<LazyPerBlock<Cents>>,
    /// Spot price divided by the price described above. Unless that description says otherwise, it is
    /// computed from cent-precision prices: null while that price rounds to zero (2010), approximate
    /// while prices are a few cents.
    #[traversable(flatten, rename = "ratio")]
    #[traversable(lead = "Its ratio: the price divided by it.")]
    pub relative: RatioPerBlock<PriceRatio, M, Multiple>,
}

impl PriceWithRatio {
    pub fn import<V>(
        db: &Database,
        name: &str,
        version: Version,
        source: &V,
        indexes: &IndexSources,
    ) -> Result<Self>
    where
        V: ReadableCloneableVec<Height, Cents> + ?Sized,
    {
        Ok(Self {
            price: Price::from_height_source(name, version, source, indexes),
            relative: RatioPerBlock::import(db, &format!("{name}_ratio"), version, indexes)?,
        })
    }

    /// Spot divided by the price, stored.
    pub fn compute_ratio(
        &mut self,
        max_from: Height,
        spot: &impl ReadableVec<Height, Cents>,
        exit: &Exit,
    ) -> Result<()> {
        self.relative
            .fixed
            .height
            .compute_binary::<_, _, Quotient<PriceRatio>>(
                max_from,
                spot,
                &self.price.cents.height,
                exit,
            )?;
        Ok(())
    }
}
