/// Formats values as UTF-8 bytes directly into a buffer, avoiding the `std::fmt` machinery for
/// numbers. JSON and CSV bodies are built as bytes, so no method needs a `String`.
pub trait Formattable {
    /// Whether this type has an undefined value of its own (NaN, or a sentinel such as
    /// `u64::MAX`), written as JSON `null`.
    const UNDEFINED: bool = false;

    /// Whether a value can be missing (`Option`), written as JSON `null`.
    const MISSING: bool = false;

    /// Whether this value is undefined (NaN, or the type's sentinel): JSON `null`, an empty CSV
    /// cell, and a value statistics leave out. A type that has one declares [`Self::UNDEFINED`].
    #[inline(always)]
    fn is_undefined(&self) -> bool {
        false
    }

    /// Write formatted UTF-8 bytes; the default `fmt_csv` and `fmt_json` delegate here for a
    /// defined value.
    fn write_to(&self, buf: &mut Vec<u8>);

    /// Write one CSV cell, empty for an undefined value. Override for types needing CSV escaping
    /// ([`escape_csv_cell`]).
    #[inline(always)]
    fn fmt_csv(&self, buf: &mut Vec<u8>) {
        if !crate::unlikely(self.is_undefined()) {
            self.write_to(buf);
        }
    }

    /// Write in JSON format, `null` for an undefined value. Override for types needing JSON
    /// wrapping (e.g., string quotes).
    #[inline(always)]
    fn fmt_json(&self, buf: &mut Vec<u8>) {
        if crate::unlikely(self.is_undefined()) {
            buf.extend_from_slice(b"null");
        } else {
            self.write_to(buf);
        }
    }
}

/// An empty cell standing alone on its line: a blank line is no record to most readers (Python's
/// `DictReader`, pandas), which would drop the row.
pub(crate) const EMPTY_CSV_CELL: &[u8] = b"\"\"";

/// Makes the bytes written from `start` one CSV cell: when they hold a comma, quote or line
/// break, they are quoted and their quotes doubled, in place.
pub fn escape_csv_cell(buf: &mut Vec<u8>, start: usize) {
    let cell = &buf[start..];
    if !cell
        .iter()
        .any(|byte| matches!(byte, b',' | b'"' | b'\n' | b'\r'))
    {
        return;
    }
    let quotes = cell.iter().filter(|&&byte| byte == b'"').count();
    let end = buf.len();
    buf.resize(end + quotes + 2, 0);
    // Shift the cell right, back to front, doubling quotes on the way.
    let mut write = buf.len() - 1;
    buf[write] = b'"';
    for read in (start..end).rev() {
        let byte = buf[read];
        write -= 1;
        buf[write] = byte;
        if byte == b'"' {
            write -= 1;
            buf[write] = b'"';
        }
    }
    write -= 1;
    buf[write] = b'"';
    debug_assert_eq!(write, start);
}

/// Whether `T`'s JSON values can be `null`: missing or undefined.
pub const fn nullable<T: Formattable>() -> bool {
    T::MISSING || T::UNDEFINED
}

macro_rules! impl_formattable_int {
    ($($t:ty),*) => {
        $(
            impl Formattable for $t {
                #[inline(always)]
                fn write_to(&self, buf: &mut Vec<u8>) {
                    let mut b = itoa::Buffer::new();
                    buf.extend_from_slice(b.format(*self).as_bytes());
                }
            }
        )*
    };
}

impl_formattable_int!(
    u8, u16, u32, u64, u128, usize, i8, i16, i32, i64, i128, isize
);

/// A non-finite float is undefined: JSON `null`, an empty CSV cell.
macro_rules! impl_formattable_float {
    ($($t:ty),*) => {
        $(
            impl Formattable for $t {
                const UNDEFINED: bool = true;

                #[inline(always)]
                fn is_undefined(&self) -> bool {
                    !self.is_finite()
                }

                #[inline(always)]
                fn write_to(&self, buf: &mut Vec<u8>) {
                    if self.is_finite() {
                        buf.extend_from_slice(ryu::Buffer::new().format_finite(*self).as_bytes());
                    }
                }

                /// One finiteness check on the hot path.
                #[inline(always)]
                fn fmt_json(&self, buf: &mut Vec<u8>) {
                    if self.is_finite() {
                        buf.extend_from_slice(ryu::Buffer::new().format_finite(*self).as_bytes());
                    } else {
                        buf.extend_from_slice(b"null");
                    }
                }
            }
        )*
    };
}

impl_formattable_float!(f32, f64);

impl Formattable for bool {
    #[inline(always)]
    fn write_to(&self, buf: &mut Vec<u8>) {
        buf.extend_from_slice(if *self { b"true" } else { b"false" });
    }
}

impl<T: Formattable, const N: usize> Formattable for [T; N] {
    fn write_to(&self, buf: &mut Vec<u8>) {
        buf.push(b'[');
        for (index, value) in self.iter().enumerate() {
            if index > 0 {
                buf.push(b',');
            }
            value.fmt_json(buf);
        }
        buf.push(b']');
    }

    fn fmt_csv(&self, buf: &mut Vec<u8>) {
        let start = buf.len();
        self.write_to(buf);
        escape_csv_cell(buf, start);
    }
}

impl<T: Formattable> Formattable for Option<T> {
    const UNDEFINED: bool = T::UNDEFINED;
    const MISSING: bool = true;

    /// A present value's own; a missing one is missing, not undefined.
    #[inline]
    fn is_undefined(&self) -> bool {
        self.as_ref().is_some_and(T::is_undefined)
    }

    #[inline]
    fn write_to(&self, buf: &mut Vec<u8>) {
        if let Some(v) = self {
            v.write_to(buf);
        }
    }

    #[inline]
    fn fmt_csv(&self, buf: &mut Vec<u8>) {
        if let Some(v) = self {
            v.fmt_csv(buf);
        }
    }

    #[inline]
    fn fmt_json(&self, buf: &mut Vec<u8>) {
        match self {
            Some(v) => v.fmt_json(buf),
            None => buf.extend_from_slice(b"null"),
        }
    }
}
