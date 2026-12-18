use bitview_traversable::Traversable;
use brk_types::Version;
use derive_more::{Deref, DerefMut};
use schemars::JsonSchema;
use vecdb::{CheckedSub, Formattable, VecValue};

use bitview_primitives::with_resolution_fields;

use crate::{LazyPreviousDeltaVec, Resolutions, SubOption, shapes::PerResolution};

macro_rules! define_period_sums {
    (
        periods { $($field:ident: $index:ident => $param:ident,)* }
        epochs { $($epoch:ident: $epoch_index:ident => $epoch_param:ident,)* }
    ) => {
        use bitview_primitives::{$($index,)* $($epoch_index,)*};

        /// A flow's total over each period: its running total at the period's end less at the
        /// previous one's, so a period without a block holds zero.
        #[derive(Clone, Deref, DerefMut, Traversable)]
        pub struct PeriodSums<T>(
            pub PerResolution<
                $(LazyPreviousDeltaVec<$index, Option<T>, SubOption>,)*
                $(LazyPreviousDeltaVec<$epoch_index, T>,)*
            >,
        )
        where
            T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema;

        impl<T> PeriodSums<T>
        where
            T: VecValue + CheckedSub + Default + Formattable + PartialOrd + JsonSchema + 'static,
        {
            /// Over a running total's period views, each the value at the period's last block.
            pub fn from_cumulative(name: &str, version: Version, cumulative: &Resolutions<T>) -> Self {
                Self(PerResolution {
                    $($field: LazyPreviousDeltaVec::new(name, version, &cumulative.$field),)*
                    $($epoch: LazyPreviousDeltaVec::new(name, version, &cumulative.$epoch),)*
                })
            }
        }
    };
}

with_resolution_fields!(define_period_sums);
