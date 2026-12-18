use bitview_compute::{NumericValue, Quantity};
use bitview_traversable::Traversable;
use brk_error::Result;
use brk_exit::Exit;
use brk_types::{Height, Version};
use schemars::JsonSchema;
use vecdb::{Database, Ident, ReadableCloneableVec, Rw, StorageMode};

use crate::{
    IndexSources, LazyFlow, LazyPerBlock, Resolutions, RollingComplete, WindowStarts,
    shapes::Windows,
};

/// Per-block and rolling views backed by one canonical cumulative source.
#[derive(Traversable)]
#[traversable(client = "FlowStats")]
pub struct PerBlockFullFromCumulative<T, M: StorageMode = Rw>
where
    T: NumericValue + JsonSchema + Quantity,
{
    /// Value for the represented block. At time-period indexes, the total over the period.
    #[traversable(accumulation = Flow)]
    pub block: LazyFlow<T::Sum>,
    /// Cumulative value through the represented block. At time-period indexes,
    /// the value is taken at the last block at or before the period's end.
    #[traversable(accumulation = Cumulative)]
    pub cumulative: LazyPerBlock<T::Sum>,
    #[traversable(flatten)]
    pub rolling: RollingComplete<T, M>,
}

impl<T> PerBlockFullFromCumulative<T>
where
    T: NumericValue + JsonSchema + Quantity,
{
    pub fn import<V>(
        db: &Database,
        name: &str,
        version: Version,
        cumulative_source: &V,
        indexes: &IndexSources,
        window_starts: &Windows<&impl ReadableCloneableVec<Height, Height>>,
    ) -> Result<Self>
    where
        V: ReadableCloneableVec<Height, T::Sum> + ?Sized,
    {
        let cumulative_name = format!("{name}_cumulative");
        let resolutions =
            Resolutions::from_source(&cumulative_name, cumulative_source, version, indexes);
        let block = LazyFlow::new(name, version, &resolutions);
        let cumulative =
            LazyPerBlock::from_resolutions::<Ident>(&cumulative_name, version, &resolutions);
        let rolling = RollingComplete::import(
            db,
            name,
            version,
            indexes,
            &cumulative.height,
            window_starts,
        )?;

        Ok(Self {
            block,
            cumulative,
            rolling,
        })
    }

    pub fn compute(
        &mut self,
        max_from: Height,
        windows: &WindowStarts<'_>,
        exit: &Exit,
    ) -> Result<()>
    where
        f64: From<T::Sum>,
    {
        self.rolling
            .compute(max_from, windows, &self.block.height, exit)
    }
}
