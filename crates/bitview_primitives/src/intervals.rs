use brk_types::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::INDEX_EPOCH;

#[cfg(feature = "storage")]
use vecdb::Pco;

/// A fixed-length period index counted from [`INDEX_EPOCH`], with its `Index` name.
macro_rules! fixed_interval {
    (
        $(#[$meta:meta])* $name:ident,
        $interval_vis:vis $interval:ident = $seconds:literal,
        $index_name:literal
    ) => {
        $interval_vis const $interval: u32 = $seconds;

        $(#[$meta])*
        #[derive(
            Debug, Default, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
        )]
        #[cfg_attr(feature = "storage", derive(Pco))]
        pub struct $name(u32);

        impl $name {
            pub fn from_timestamp(ts: Timestamp) -> Self {
                Self((*ts - INDEX_EPOCH) / $interval)
            }

            pub fn to_timestamp(&self) -> Timestamp {
                Timestamp::new(INDEX_EPOCH + self.0 * $interval)
            }
        }

        brk_types::impl_integer_index!($name, u32);
        brk_types::impl_index!(pub(crate) $name, $index_name);
    };
}

fixed_interval!(
    /// Index of a 10-minute period.
    Minute10, pub(crate) MINUTE10_INTERVAL = 600, "minute10"
);
fixed_interval!(
    /// Index of a 30-minute period.
    Minute30, pub(crate) MINUTE30_INTERVAL = 1800, "minute30"
);
fixed_interval!(
    /// Index of an hour.
    Hour1, pub(crate) HOUR1_INTERVAL = 3600, "hour1"
);
fixed_interval!(
    /// Index of a 4-hour period.
    Hour4, pub HOUR4_INTERVAL = 14400, "hour4"
);
fixed_interval!(
    /// Index of a 12-hour period.
    Hour12, pub(crate) HOUR12_INTERVAL = 43200, "hour12"
);
