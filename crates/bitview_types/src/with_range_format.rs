/// Expands a struct definition by appending shared range/format fields
/// (`start`, `end`, `limit`, `format`). Used to keep `DataRangeFormat` and
/// `SeriesSelection` in sync without `#[serde(flatten)]`, since `deny_unknown_fields` is
/// silently inert through any flatten chain. A renamed field's former name goes in the server's
/// `FORMER_PARAMS` (`json_error.rs`), so its 400 names the fix.
macro_rules! with_range_format {
    (
        $(#[$attr:meta])*
        pub struct $name:ident {
            $($body:tt)*
        }
    ) => {
        $(#[$attr])*
        pub struct $name {
            $($body)*
            /// Inclusive start: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end. A date or timestamp selects the time bucket that holds it; on `height`, the first block at or after it (a date is midnight UTC) by the running maximum of block times, so a block in range can be stamped a little before it; on `difficulty_epoch` and `halving_epoch`, the epoch holding that block.
            #[serde(default)]
            pub start: Option<$crate::RangeIndex>,

            /// Exclusive end: integer index, date (YYYY-MM-DD), or UTC timestamp (YYYY-MM-DDTHH:MM:SSZ, optionally with a fraction of 1 to 9 digits before the Z). Negative integers count from end. A date or timestamp selects a row as `start` does, and that row is left out: on `month1`, `end=2025-02-28` still falls in February, so with `start=2025-02-01` nothing returns; `end=2025-03-01` includes February.
            #[serde(default)]
            pub end: Option<$crate::RangeIndex>,

            /// Maximum number of values to return; with `end` too, the tighter of the two applies. Omitted, the rest of the range.
            #[serde(default, deserialize_with = "crate::de_plain")]
            pub limit: Option<$crate::Limit>,

            #[serde(default)]
            pub format: $crate::Format,
        }
    };
}
