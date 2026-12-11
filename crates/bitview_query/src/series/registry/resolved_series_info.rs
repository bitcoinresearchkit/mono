use std::sync::Arc;

use bitview_primitives::SeriesName;
use bitview_types::SeriesInfo;

use super::{SeriesRegistry, series::Series};

/// Borrowed metadata resolution; materialize the response only when needed.
pub struct ResolvedSeriesInfo<'a> {
    series: &'a Series<'a>,
    value_type: &'static str,
    unit: Option<&'a Arc<str>>,
    aliases: Vec<&'a str>,
}

impl SeriesRegistry<'_> {
    pub(crate) fn resolve_series_info(
        &self,
        series: &SeriesName,
    ) -> Option<ResolvedSeriesInfo<'_>> {
        let name = series.as_str();
        let series = self.series(name)?;
        let value_type = series.first()?.vec.value_type_name();
        let unit = series.unit.as_ref().or_else(|| self.units.get(value_type));
        let aliases = self.aliases_of(self.canonical(name).unwrap_or(name));
        Some(ResolvedSeriesInfo {
            series,
            value_type,
            unit,
            aliases,
        })
    }
}

impl ResolvedSeriesInfo<'_> {
    pub fn into_info(self) -> SeriesInfo {
        SeriesInfo {
            description: self.series.description.clone(),
            indexes: self.series.indexes().collect(),
            nullable: self.series.nullable().collect(),
            value_type: self.value_type.into(),
            unit: self.unit.cloned(),
            accumulation: self.series.accumulation,
            aliases: self.aliases.into_iter().map(Into::into).collect(),
        }
    }
}
