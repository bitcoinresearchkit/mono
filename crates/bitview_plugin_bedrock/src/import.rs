use bitview_plugin::ImportContext;
use bitview_plugin_mappings::Vecs as MappingsVecs;
use bitview_vecs::{
    DayVec, IndexSources, LazyPerBlock, OpenDayBook, Price, import_cached, ops::BoundedToPercent,
};
use brk_error::Result;
use brk_types::{Cents, Height, Version};
use vecdb::{Database, Ident, ReadableBoxedVec, ReadableCloneableVec};

use crate::{
    EarlierIds, EntryVecs, MeasureId, MeasureVecs, Measures, ModeVecs, Modes, Percentiles,
    PriceBands, ProfitPercentiles, STORAGE, Vecs,
};

impl ModeVecs {
    /// `name` is the mode's (`bedrock_awake`).
    pub fn import(
        db: &Database,
        name: &str,
        version: Version,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let version = version + Version::new(4);
        let measures = Measures::try_from_fn(|measure| {
            MeasureVecs::import(db, name, measure, version, mappings, spot_price, open_days)
        })?;
        let earlier = EarlierIds::new(name, version, &measures.supply, mappings, spot_price);
        Ok(Self { measures, earlier })
    }
}

impl MeasureVecs {
    fn import(
        db: &Database,
        name: &str,
        measure: MeasureId,
        version: Version,
        mappings: &IndexSources,
        spot_price: &ReadableBoxedVec<Height, Cents>,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let named = format!("{name}_{}", measure.name());
        let in_loss_share_threshold_stored = Percentiles::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{named}_in_loss_share_threshold_{}_bounded", id.name()),
                version,
                mappings,
            )
        })?;
        let in_loss_share_threshold = Percentiles::from_fn(|id| {
            LazyPerBlock::from_height_source::<BoundedToPercent>(
                &format!("{named}_in_loss_share_threshold_{}", id.name()),
                version,
                in_loss_share_threshold_stored.select(id),
                mappings,
            )
        });
        let in_profit_share_threshold = ProfitPercentiles::from_fn(|id| {
            LazyPerBlock::from_height_source::<BoundedToPercent<true>>(
                &format!("{named}_in_profit_share_threshold_{}", id.name()),
                version,
                in_loss_share_threshold_stored.select(id.loss()),
                mappings,
            )
        });
        let prices_stored = PriceBands::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{name}_{}_cents", id.suffix(measure)),
                version,
                mappings,
            )
        })?;
        let prices = PriceBands::from_fn(|id| {
            Price::from_height_source(
                &format!("{name}_{}", id.suffix(measure)),
                version,
                prices_stored.select(id),
                mappings,
            )
        });
        let block_count_stored = Percentiles::try_from_fn(|id| {
            import_cached(
                db,
                &format!("{named}_in_loss_share_threshold_{}_block_count", id.name()),
                version,
                mappings,
            )
        })?;
        let in_loss_share_threshold_block_count = Percentiles::from_fn(|id| {
            LazyPerBlock::from_height_source::<Ident>(
                &format!("{named}_in_loss_share_threshold_{}_block_count", id.name()),
                version,
                block_count_stored.select(id),
                mappings,
            )
        });
        let depth_id = format!("{named}_in_loss_share_depth");
        let depth_stored = import_cached(db, &depth_id, version, mappings)?;
        let in_loss_share_depth =
            LazyPerBlock::from_height_source::<Ident>(&depth_id, version, &depth_stored, mappings);
        let marks_at_spot_stored =
            import_cached(db, &format!("{named}_marks_at_spot"), version, mappings)?;
        let entry = EntryVecs::import(db, name, measure, version, mappings, spot_price)?;
        Ok(Self {
            in_profit_share_rank: DayVec::import(
                db,
                &format!("{named}_in_profit_share_rank"),
                version,
                open_days,
            )?,
            in_profit_share_low: DayVec::import(
                db,
                &format!("{named}_in_profit_share_low"),
                version,
                open_days,
            )?,
            in_profit_share_low_rank: DayVec::import(
                db,
                &format!("{named}_in_profit_share_low_rank"),
                version,
                open_days,
            )?,
            in_profit_share_threshold,
            in_loss_share_threshold,
            in_loss_share_threshold_block_count,
            in_loss_share_depth,
            prices,
            entry,
            in_loss_share_threshold_stored,
            prices_stored,
            block_count_stored,
            depth_stored,
            marks_at_spot_stored,
        })
    }
}

impl Vecs {
    pub fn import(
        context: ImportContext<'_>,
        mappings: &MappingsVecs,
        spot_price: &ReadableBoxedVec<Height, Cents>,
        open_days: &OpenDayBook,
    ) -> Result<Self> {
        let db = STORAGE.open_database(context, 100_000)?;
        let version = STORAGE.schema_version();

        let modes = Modes::try_from_fn(|mode| {
            let name = mode.name();
            ModeVecs::import(
                &db,
                &format!("bedrock_{name}"),
                version,
                mappings,
                spot_price,
                open_days,
            )
        })?;
        let this = Self {
            db,
            modes,
            day_of_height: mappings.height.day1.read_only_boxed_clone(),
            first_height: mappings.day1.first_height.read_only_boxed_clone(),
            timestamps: mappings.timestamp.monotonic.read_only_boxed_clone(),
            calibration: None,
            walk: Default::default(),
            entry_supply: Default::default(),
        };
        STORAGE.finalize_database(&this.db)?;
        Ok(this)
    }
}
