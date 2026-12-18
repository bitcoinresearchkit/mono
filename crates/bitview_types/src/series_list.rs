use std::{borrow::Cow, fmt};

use derive_more::Deref;
use schemars::JsonSchema;
use serde::{Deserialize, Deserializer, de::Error as _};
use serde_json::Value;

use bitview_primitives::SeriesName;

/// Comma-separated list of series names
///
/// Deserialization permits at most `bulk_series` names, each exact, and `bulk_name_bytes`
/// decoded input string bytes (both in `x-limits` of `/openapi.json`). Array members must all
/// be strings and share the byte budget.
#[derive(Clone, Debug, Deref, JsonSchema)]
#[schemars(
    with = "String",
    example = &"date,price_close",
    example = &"price_close",
    example = &"price_close,market_cap",
    example = &"realized_price,market_cap,mvrv",
    extend("maxLength" = MAX_BULK_NAME_BYTES)
)]
pub struct SeriesList(Vec<SeriesName>);

/// The most names one bulk read takes, served as `x-limits.bulk_series`.
pub const MAX_BULK_SERIES: usize = 32;
/// The most decoded bytes of those names, served as `x-limits.bulk_name_bytes`.
pub const MAX_BULK_NAME_BYTES: usize = 64 * MAX_BULK_SERIES;

impl From<SeriesName> for SeriesList {
    #[inline]
    fn from(series: SeriesName) -> Self {
        Self(vec![series])
    }
}

impl From<String> for SeriesList {
    #[inline]
    fn from(value: String) -> Self {
        Self::from(SeriesName::from(value))
    }
}

impl<'a> From<Vec<&'a str>> for SeriesList {
    #[inline]
    fn from(value: Vec<&'a str>) -> Self {
        Self(value.into_iter().map(SeriesName::from).collect())
    }
}

impl<'de> Deserialize<'de> for SeriesList {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = Value::deserialize(deserializer)?;

        match value {
            Value::String(text) if text.len() <= MAX_BULK_NAME_BYTES => sanitize(text.split(','))
                .map(Self)
                .map_err(D::Error::custom),
            Value::Array(values)
                if values.len() <= MAX_BULK_SERIES
                    && values
                        .iter()
                        .filter_map(Value::as_str)
                        .try_fold(MAX_BULK_NAME_BYTES, |remaining, text| {
                            remaining.checked_sub(text.len())
                        })
                        .is_some() =>
            {
                let names = values.into_iter().map(|value| match value {
                    Value::String(text) => Ok(text),
                    _ => Err(D::Error::custom("Expected a series name string in array")),
                }).collect::<Result<Vec<_>, D::Error>>()?;
                sanitize(names.into_iter()).map(Self).map_err(D::Error::custom)
            }
            Value::String(_) | Value::Array(_) => Err(D::Error::custom(format!(
                "Series list too long: at most {MAX_BULK_SERIES} names and {MAX_BULK_NAME_BYTES} bytes"
            ))),
            _ => Err(D::Error::custom("Expected a series name string or array")),
        }
    }
}

impl fmt::Display for SeriesList {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        for (index, name) in self.0.iter().enumerate() {
            if index != 0 {
                f.write_str(",")?;
            }
            fmt::Display::fmt(name, f)?;
        }
        Ok(())
    }
}

/// The names as given, each exact (as the single-series routes take one): split on commas only,
/// an empty one refused, as `a,` would be another spelling of `a`.
fn sanitize<'a, S: Into<Cow<'a, str>>>(
    dirty: impl Iterator<Item = S>,
) -> Result<Vec<SeriesName>, String> {
    let mut clean = Vec::new();
    for name in dirty {
        let name = name.into();
        if name.is_empty() {
            return Err("A series name is empty".to_owned());
        }
        if clean.len() == MAX_BULK_SERIES {
            return Err(format!("At most {MAX_BULK_SERIES} series may be requested"));
        }
        clean.push(SeriesName::from(name.into_owned()));
    }
    Ok(clean)
}
