use bitview_traversable::Traversable;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Cents, Height, Sats, Version};
use vecdb::{ComputeVec, Database, ReadableVec, Rw, StorageMode, VecValue};

use crate::{CumulativeState, IndexSources, LazyValueBlock, ValuePerBlock};

#[derive(Traversable)]
pub struct ValuePerBlockCumulative<M: StorageMode = Rw> {
    /// Value for the represented block. At time-period indexes, the total over the period.
    #[traversable(accumulation = Flow)]
    pub block: LazyValueBlock,
    /// Cumulative value through the represented block. At time-period indexes,
    /// the value is taken at the last block at or before the period's end.
    #[traversable(accumulation = Cumulative)]
    pub cumulative: ValuePerBlock<M>,
    last_sats: M::WriteOnly<CumulativeState<Sats>>,
    last_cents: M::WriteOnly<CumulativeState<Cents>>,
}

const VERSION: Version = Version::TWO;

impl ValuePerBlockCumulative {
    pub(crate) fn import(
        db: &Database,
        name: &str,
        version: Version,
        indexes: &IndexSources,
    ) -> Result<Self> {
        let v = version + VERSION;
        let cumulative = ValuePerBlock::import(db, &format!("{name}_cumulative"), v, indexes)?;
        let block = LazyValueBlock::from_cumulative(
            name,
            v,
            &cumulative.sats.resolutions,
            &cumulative.cents.resolutions,
        );

        Ok(Self {
            block,
            cumulative,
            last_sats: Default::default(),
            last_cents: Default::default(),
        })
    }

    /// Appends one block's sats; fiat values compute apart.
    pub fn push_sats(&mut self, value: Sats) {
        self.last_sats.push(&mut self.cumulative.sats.height, value);
    }

    pub fn compute_from<S>(
        &mut self,
        max_from: Height,
        price_cents: &impl ReadableVec<Height, Cents>,
        source: &impl ReadableVec<Height, S>,
        mut transform: impl FnMut(Height, S) -> Sats,
        exit: &Exit,
    ) -> Result<()>
    where
        S: VecValue,
    {
        let last = &mut self.last_sats;
        self.cumulative.sats.height.compute_transform(
            max_from,
            source,
            |(height, value, this)| {
                let value = transform(height, value);
                last.add_at(height, this, value)
            },
            exit,
        )?;
        self.compute_cents(max_from, price_cents, exit)
    }

    pub fn compute_from_pair<S1, S2>(
        &mut self,
        max_from: Height,
        price_cents: &impl ReadableVec<Height, Cents>,
        source1: &impl ReadableVec<Height, S1>,
        source2: &impl ReadableVec<Height, S2>,
        mut transform: impl FnMut(Height, S1, S2) -> Sats,
        exit: &Exit,
    ) -> Result<()>
    where
        S1: VecValue,
        S2: VecValue,
    {
        let last = &mut self.last_sats;
        self.cumulative.sats.height.compute_transform2(
            max_from,
            source1,
            source2,
            |(height, value1, value2, this)| {
                let value = transform(height, value1, value2);
                last.add_at(height, this, value)
            },
            exit,
        )?;
        self.compute_cents(max_from, price_cents, exit)
    }

    pub fn compute_cents(
        &mut self,
        max_from: Height,
        price_cents: &impl ReadableVec<Height, Cents>,
        exit: &Exit,
    ) -> Result<()> {
        let last = &mut self.last_cents;
        Ok(self.cumulative.cents.height.compute_transform2(
            max_from,
            &self.block.sats.height,
            price_cents,
            |(height, sats, price, this)| {
                let value = sats.value_at(price);
                last.add_at(height, this, value)
            },
            exit,
        )?)
    }
}
