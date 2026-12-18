use std::{borrow::Cow, fmt, result::Result as StdResult};

use brk_error::Updating;
use thiserror::Error as ThisError;
#[cfg(feature = "full-api")]
use vecdb::{ReadableVec, VecIndex, VecValue};

pub type Result<T> = StdResult<T, Error>;

/// The API's error vocabulary: invalid requests, missing data, temporary unavailability and
/// internal failures.
///
/// Failures from lower layers (storage, RPC, parsing of stored data) arrive as
/// [`Error::Lower`] and are always internal. The few conditions those layers name on
/// purpose keep their meaning through `From<brk_error::Error>`: an updating mempool,
/// invalid address input and a date outside the indexes.
#[derive(Debug, ThisError)]
pub enum Error {
    // Invalid requests.
    #[error("Invalid address")]
    InvalidAddress,
    #[error("Invalid network")]
    InvalidNetwork,
    #[error("{0}")]
    InvalidParam(String),
    #[error("Unsupported type ({0})")]
    UnsupportedType(String),
    #[error("No series specified")]
    NoSeries,
    #[error("'{series}' doesn't support the requested index. Try: {supported}")]
    SeriesUnsupportedIndex { series: String, supported: String },
    #[error("Request weight {requested} exceeds maximum {max}")]
    WeightExceeded { requested: usize, max: usize },
    #[error("Too many unspent transaction outputs (more than {max})")]
    TooManyUtxos { max: usize },
    #[error("{0}")]
    LimitExceeded(Cow<'static, str>),
    #[error("after_txid not found")]
    UnknownAfterTxid,

    // Missing data.
    #[error("Address has no confirmed transactions")]
    UnknownAddress,
    #[error("Transaction not found")]
    UnknownTxid,
    #[error("This mining pool does not exist: /api/v1/mining/pools lists every pool's slug")]
    UnknownPool,
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    OutOfRange(Cow<'static, str>),
    #[error("Date is outside the supported index range")]
    UnindexableDate,
    #[error("No data available")]
    NoData,
    #[error("{0}")]
    SeriesNotFound(SeriesNotFound),

    // Temporarily unavailable.
    #[error("Mempool data is not available")]
    MempoolNotAvailable,
    #[error("State is updating")]
    StateUpdating(Updating),
    #[error("Read exceeded its time limit")]
    ReadTimeout,

    // Internal failures.
    #[error("Internal error: {0}")]
    Internal(&'static str),
    #[error(transparent)]
    Lower(brk_error::Error),
}

impl Error {
    /// [`Error::StateUpdating`] at the caller's location ([`Updating::here`]).
    #[track_caller]
    #[inline]
    pub fn updating() -> Self {
        Self::StateUpdating(Updating::here())
    }

    /// Another process holds the database open: transient, never a reason to delete data.
    pub fn is_lock_error(&self) -> bool {
        matches!(self, Self::Lower(error) if error.is_lock_error())
    }
}

impl From<brk_error::Error> for Error {
    fn from(error: brk_error::Error) -> Self {
        use brk_error::Error as Lower;
        match error {
            Lower::StateUpdating(at) => Self::StateUpdating(at),
            Lower::InvalidAddress => Self::InvalidAddress,
            Lower::InvalidNetwork => Self::InvalidNetwork,
            Lower::UnindexableDate => Self::UnindexableDate,
            Lower::LimitExceeded(limit) => Self::LimitExceeded(limit),
            error => Self::Lower(error),
        }
    }
}

/// Turns a missing value into an internal error instead of a panic.
pub trait OptionData<T> {
    fn data(self) -> Result<T>;
}

impl<T> OptionData<T> for Option<T> {
    #[inline]
    fn data(self) -> Result<T> {
        self.ok_or(Error::Internal("data unavailable"))
    }
}

/// The values at sorted `rows`, read as one batch; a short read fails naming the column and the
/// row where it stopped.
#[cfg(feature = "full-api")]
pub(crate) fn read_sorted<I: VecIndex, T: VecValue>(
    column: &impl ReadableVec<I, T>,
    rows: &[usize],
) -> Result<Vec<T>> {
    let values = column.read_sorted_at(rows);
    match rows.get(values.len()) {
        None => Ok(values),
        Some(&index) => Err(vecdb::Error::IndexTooHigh {
            index,
            len: column.len(),
            name: column.name().to_owned(),
        }
        .into()),
    }
}

/// Lower-layer error types the query propagates with `?`; all are internal failures.
macro_rules! lower {
    ($($ty:ty),* $(,)?) => {$(
        impl From<$ty> for Error {
            fn from(error: $ty) -> Self {
                Self::Lower(error.into())
            }
        }
    )*};
}

lower!(
    std::io::Error,
    vecdb::Error,
    vecdb::RawDBError,
    jiff::Error,
    serde_json::Error,
);
lower!(tokio::task::JoinError);

/// Maximum length of a user-supplied series name in error messages before
/// truncating with an ellipsis.
#[cfg(feature = "series")]
const SERIES_NAME_MAX_DISPLAY_LEN: usize = 100;

/// Truncate a user-supplied series name for inclusion in an error message,
/// appending an ellipsis if it exceeds the display cap. Used for both
/// `SeriesNotFound` and `SeriesUnsupportedIndex` so far-too-long names don't
/// blow up the response body.
#[cfg(feature = "series")]
pub(crate) fn truncate_series_name(mut series: String) -> String {
    if series.len() > SERIES_NAME_MAX_DISPLAY_LEN {
        series.truncate(series.floor_char_boundary(SERIES_NAME_MAX_DISPLAY_LEN));
        series.push_str("...");
    }
    series
}

#[derive(Debug)]
pub struct SeriesNotFound {
    series: String,
    suggestions: Vec<&'static str>,
}

#[cfg(feature = "series")]
impl SeriesNotFound {
    pub(crate) fn new(series: String, suggestions: Vec<&'static str>) -> Self {
        Self {
            series: truncate_series_name(series),
            suggestions,
        }
    }
}

impl SeriesNotFound {
    /// The name asked for, as the message writes it (cut short past the display cap).
    pub fn series(&self) -> &str {
        &self.series
    }
}

impl fmt::Display for SeriesNotFound {
    /// Whole: a question, or a sentence and where to search.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "'{}' not found", self.series)?;
        if self.suggestions.is_empty() {
            // (No name near it: the search reads descriptions too. The name percent-encoded,
            // as a query value.)
            f.write_str(". Search: /api/series/search?q=")?;
            for byte in self.series.bytes() {
                if byte.is_ascii_alphanumeric() || b"-._~".contains(&byte) {
                    write!(f, "{}", char::from(byte))?;
                } else {
                    write!(f, "%{byte:02X}")?;
                }
            }
            return f.write_str(".");
        }

        f.write_str(", did you mean ")?;
        for (index, suggestion) in self.suggestions.iter().enumerate() {
            if index != 0 {
                f.write_str(", ")?;
            }
            write!(f, "'{suggestion}'")?;
        }
        f.write_str("?")
    }
}
