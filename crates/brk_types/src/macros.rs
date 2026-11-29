//! Impl macros shared by the type crates. Lossless conversions are derived (`derive_more`'s
//! `From`/`Into`); any cast that can lose, round or clamp is written out at its type.

/// `Display` and `Formattable` for an integer newtype `$t(int)`: the integer's decimal digits.
///
/// `nullable`: the type's `is_nan()` sentinel is undefined, written as JSON `null` and an empty CSV
/// cell; the raw writer stays branch-free.
///
/// The `vecdb` impl follows the calling crate's `storage` feature, which must enable `vecdb`; the
/// calling crate gets `itoa` through `brk_types`.
#[macro_export]
macro_rules! impl_int_format {
    (@display $t:ty) => {
        impl ::std::fmt::Display for $t {
            #[inline]
            fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
                f.write_str($crate::__private::itoa::Buffer::new().format(self.0))
            }
        }
    };
    ($t:ty) => {
        $crate::impl_int_format!(@display $t);

        #[cfg(feature = "storage")]
        impl vecdb::Formattable for $t {
            #[inline(always)]
            fn write_to(&self, buf: &mut Vec<u8>) {
                vecdb::Formattable::write_to(&self.0, buf)
            }
        }
    };
    ($t:ty, nullable) => {
        $crate::impl_int_format!(@display $t);

        #[cfg(feature = "storage")]
        impl vecdb::Formattable for $t {
            const UNDEFINED: bool = true;

            #[inline(always)]
            fn is_undefined(&self) -> bool {
                self.is_nan()
            }

            #[inline(always)]
            fn write_to(&self, buf: &mut Vec<u8>) {
                vecdb::Formattable::write_to(&self.0, buf)
            }
        }
    };
}

/// `CheckedSub` for newtypes `$t(inner)`: the inner value's checked subtraction, `None` on
/// underflow. NaN-aware types and mixed-type subtractions keep their own impl. The `@int` arm gives
/// the integers the trait in builds without `storage` (with it, `vecdb`'s identical trait has them).
#[macro_export]
macro_rules! impl_checked_sub {
    (@int $($t:ty)*) => {$(
        impl $crate::CheckedSub for $t {
            #[inline]
            fn checked_sub(self, rhs: Self) -> Option<Self> {
                <$t>::checked_sub(self, rhs)
            }
        }
    )*};
    ($($t:ty),+) => {$(
        impl $crate::CheckedSub for $t {
            #[inline]
            fn checked_sub(self, rhs: Self) -> Option<Self> {
                $crate::CheckedSub::checked_sub(self.0, rhs.0).map(Self)
            }
        }
    )+};
}

/// `AddAssign` / `SubAssign` through the type's own `Add` / `Sub` (`*self = *self + rhs`), so a
/// NaN-aware or clamping operator keeps its rule.
#[macro_export]
macro_rules! impl_op_assign {
    ($t:ty: $($op:ident),+) => {$( $crate::impl_op_assign!(@$op $t); )+};
    (@AddAssign $t:ty) => {
        impl ::std::ops::AddAssign for $t {
            #[inline]
            fn add_assign(&mut self, rhs: Self) {
                *self = *self + rhs;
            }
        }
    };
    (@SubAssign $t:ty) => {
        impl ::std::ops::SubAssign for $t {
            #[inline]
            fn sub_assign(&mut self, rhs: Self) {
                *self = *self - rhs;
            }
        }
    };
}

/// A series index: its name (`index_name()`, at `$vis`, also used without `storage`),
/// `PrintableIndex` and `VecIndex`, with an optional initial capacity.
///
/// The `vecdb` impls follow the calling crate's `storage` feature, which must enable `vecdb`.
#[macro_export]
macro_rules! impl_index {
    ($vis:vis $t:ty, $name:literal $(, capacity = $capacity:expr)?) => {
        impl $t {
            $vis fn index_name() -> &'static str {
                $name
            }
        }

        #[cfg(feature = "storage")]
        impl vecdb::PrintableIndex for $t {
            fn to_string() -> &'static str {
                Self::index_name()
            }
        }

        #[cfg(feature = "storage")]
        impl vecdb::VecIndex for $t {
            $(const INITIAL_CAPACITY: usize = $capacity;)?
        }
    };
}

/// The impls every integer index newtype (`struct $t($inner)`) shares: arithmetic with itself and
/// `usize`, checked subtraction, conversions with `$inner` and `usize` (a `usize` is cast to
/// `$inner`, so it must fit), and formatting through [`impl_int_format`]. Sentinels, other
/// conversions, capacity and aliases stay on each type.
#[macro_export]
macro_rules! impl_integer_index {
    ($t:ident, $inner:ty) => {
        impl ::std::ops::Add<$t> for $t {
            type Output = Self;
            #[inline]
            fn add(self, rhs: $t) -> Self::Output {
                Self(self.0 + rhs.0)
            }
        }

        impl ::std::ops::Add<usize> for $t {
            type Output = Self;
            #[inline]
            fn add(self, rhs: usize) -> Self::Output {
                Self(self.0 + rhs as $inner)
            }
        }

        impl ::std::ops::AddAssign<$t> for $t {
            #[inline]
            fn add_assign(&mut self, rhs: $t) {
                self.0 += rhs.0
            }
        }

        $crate::impl_checked_sub!($t);

        impl From<$inner> for $t {
            #[inline]
            fn from(value: $inner) -> Self {
                Self(value)
            }
        }
        impl From<$t> for $inner {
            #[inline]
            fn from(value: $t) -> Self {
                value.0
            }
        }

        impl From<usize> for $t {
            #[inline]
            fn from(value: usize) -> Self {
                Self(value as $inner)
            }
        }
        impl From<$t> for usize {
            #[inline]
            fn from(value: $t) -> Self {
                value.0 as usize
            }
        }

        $crate::impl_int_format!($t);
    };
}

/// NaN-aware total order and formatting for a float newtype `$t(float)`: NaN equals itself and
/// orders first, and a non-finite value is written as JSON `null` / an empty CSV cell (an
/// undefined value: `Formattable::UNDEFINED`).
///
/// The `vecdb` impl follows the calling crate's `storage` feature, which must enable `vecdb`; the
/// calling crate gets `ryu` through `brk_types`.
#[macro_export]
macro_rules! impl_float_ord_format {
    ($t:ty) => {
        impl PartialEq for $t {
            #[inline]
            fn eq(&self, other: &Self) -> bool {
                match (self.0.is_nan(), other.0.is_nan()) {
                    (true, true) => true,
                    (false, false) => self.0 == other.0,
                    _ => false,
                }
            }
        }

        impl Eq for $t {}

        impl PartialOrd for $t {
            #[inline]
            fn partial_cmp(&self, other: &Self) -> Option<::std::cmp::Ordering> {
                Some(self.cmp(other))
            }
        }

        impl Ord for $t {
            #[inline]
            fn cmp(&self, other: &Self) -> ::std::cmp::Ordering {
                match (self.0.is_nan(), other.0.is_nan()) {
                    (true, true) => ::std::cmp::Ordering::Equal,
                    (true, false) => ::std::cmp::Ordering::Less,
                    (false, true) => ::std::cmp::Ordering::Greater,
                    (false, false) => self.0.partial_cmp(&other.0).unwrap(),
                }
            }
        }

        impl ::std::fmt::Display for $t {
            fn fmt(&self, f: &mut ::std::fmt::Formatter<'_>) -> ::std::fmt::Result {
                f.write_str($crate::__private::ryu::Buffer::new().format(self.0))
            }
        }

        #[cfg(feature = "storage")]
        impl vecdb::Formattable for $t {
            const UNDEFINED: bool = true;

            #[inline(always)]
            fn is_undefined(&self) -> bool {
                vecdb::Formattable::is_undefined(&self.0)
            }

            #[inline(always)]
            fn write_to(&self, buf: &mut Vec<u8>) {
                vecdb::Formattable::write_to(&self.0, buf)
            }

            /// The float's own: one finiteness check on the hot path.
            #[inline(always)]
            fn fmt_json(&self, buf: &mut Vec<u8>) {
                vecdb::Formattable::fmt_json(&self.0, buf)
            }
        }
    };
}
