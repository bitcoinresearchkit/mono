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

/// Two-digit ASCII lookup table for direct decimal formatting into a `Vec<u8>`'s spare capacity.
const DEC_DIGITS_LUT: &[u8; 200] = b"\
0001020304050607080910111213141516171819\
2021222324252627282930313233343536373839\
4041424344454647484950515253545556575859\
6061626364656667686970717273747576777879\
8081828384858687888990919293949596979899";

/// Writes `value` in base 10 into `dst` (which must hold at least 20 bytes) and returns bytes written.
#[inline]
unsafe fn write_u64_raw(mut value: u64, dst: *mut u8) -> usize {
    let mut tmp = [0u8; 20];
    let mut pos = 20usize;
    let lut = DEC_DIGITS_LUT.as_ptr();
    while value >= 100 {
        let pair = ((value % 100) * 2) as usize;
        value /= 100;
        pos -= 2;
        unsafe {
            std::ptr::copy_nonoverlapping(lut.add(pair), tmp.as_mut_ptr().add(pos), 2);
        }
    }
    if value < 10 {
        pos -= 1;
        tmp[pos] = b'0' + value as u8;
    } else {
        let pair = (value * 2) as usize;
        pos -= 2;
        unsafe {
            std::ptr::copy_nonoverlapping(lut.add(pair), tmp.as_mut_ptr().add(pos), 2);
        }
    }
    let len = 20 - pos;
    unsafe {
        std::ptr::copy_nonoverlapping(tmp.as_ptr().add(pos), dst, len);
    }
    len
}

/// Formats `value` as ASCII decimal into `buf` via the shared 2-digit LUT.
fn write_u64(value: u64, buf: &mut Vec<u8>) {
    buf.reserve(20);
    let len = buf.len();
    // SAFETY: `buf` has at least 20 bytes of spare capacity; `write_u64_raw` initializes `n <= 20`.
    unsafe {
        let n = write_u64_raw(value, buf.as_mut_ptr().add(len));
        buf.set_len(len + n);
    }
}

/// Formats signed `value` as ASCII decimal directly into `buf`.
fn write_i64(value: i64, buf: &mut Vec<u8>) {
    buf.reserve(21);
    let len = buf.len();
    // SAFETY: `buf` has at least 21 bytes of spare capacity (optional `-` + up to 20 digits).
    unsafe {
        let mut ptr = buf.as_mut_ptr().add(len);
        let mut written = 0;
        if value < 0 {
            *ptr = b'-';
            ptr = ptr.add(1);
            written = 1;
        }
        written += write_u64_raw(value.unsigned_abs(), ptr);
        buf.set_len(len + written);
    }
}

/// Formats a scaled fixed-point unsigned integer `whole` and 2-digit `frac` (`0..100`) identically
/// to `ryu`: trailing fractional zero stripped, whole numbers kept as `.0`.
#[inline]
unsafe fn write_fixed_2_raw(neg: bool, whole: u64, frac: usize, mut dst: *mut u8) -> usize {
    let mut n = 0usize;
    if neg {
        unsafe { *dst = b'-' };
        dst = unsafe { dst.add(1) };
        n += 1;
    }
    let w = unsafe { write_u64_raw(whole, dst) };
    dst = unsafe { dst.add(w) };
    n += w;
    unsafe { *dst = b'.' };
    dst = unsafe { dst.add(1) };
    n += 1;
    if frac == 0 {
        unsafe { *dst = b'0' };
        n + 1
    } else if frac.is_multiple_of(10) {
        unsafe { *dst = b'0' + (frac / 10) as u8 };
        n + 1
    } else {
        unsafe {
            std::ptr::copy_nonoverlapping(DEC_DIGITS_LUT.as_ptr().add(frac * 2), dst, 2);
        }
        n + 2
    }
}

/// Formats a fixed-point 8-decimal amount (satoshis -> BTC) directly into `buf`: always writes a
/// decimal point (`.0` for whole amounts), stripping trailing fractional zeros.
pub fn write_fixed_8(sats: u64, buf: &mut Vec<u8>) {
    const SCALE: u64 = 100_000_000;
    buf.reserve(22);
    let len = buf.len();
    let whole = sats / SCALE;
    let frac = (sats % SCALE) as u32;
    // SAFETY: `buf` has >= 22 spare bytes (up to 12 whole + 1 dot + 8 frac = 21 bytes).
    unsafe {
        let base = buf.as_mut_ptr().add(len);
        let w = write_u64_raw(whole, base);
        let mut ptr = base.add(w);
        *ptr = b'.';
        ptr = ptr.add(1);
        if frac == 0 {
            *ptr = b'0';
            buf.set_len(len + w + 2);
            return;
        }
        let lut = DEC_DIGITS_LUT.as_ptr();
        let hi = frac / 10_000;
        let lo = frac % 10_000;
        std::ptr::copy_nonoverlapping(lut.add(((hi / 100) * 2) as usize), ptr, 2);
        std::ptr::copy_nonoverlapping(lut.add(((hi % 100) * 2) as usize), ptr.add(2), 2);
        std::ptr::copy_nonoverlapping(lut.add(((lo / 100) * 2) as usize), ptr.add(4), 2);
        std::ptr::copy_nonoverlapping(lut.add(((lo % 100) * 2) as usize), ptr.add(6), 2);
        let mut flen = 8usize;
        while flen > 1 && *ptr.add(flen - 1) == b'0' {
            flen -= 1;
        }
        buf.set_len(len + w + 1 + flen);
    }
}

/// Byte-identical fast path to `ryu::raw::format64` for finite `f64` values, falling back to
/// `ryu::raw::format64` directly into `buf`.
///
/// Acceptance invariant: accepts a finite `f64` iff it is `±0.0`, or `|x| < 8e12` with
/// `|x| == (k as f64) / 100.0` for a nonzero integer `k` (half-ULP <= `2^-11 < 0.0005`, `-1 <= kk <= 13`),
/// or `8e12 <= |x| < 1e15` with `|x|` an exact integer (half-ULP <= `2^-4 < 0.5`, `kk <= 15 <= 16`),
/// so in every accepted case `ryu::raw::format64` emits plain decimal and has no shorter representation.
fn write_finite_f64(value: f64, buf: &mut Vec<u8>) {
    const EXACT_2DEC_MAX: f64 = 8_000_000_000_000.0;
    const EXACT_INT_MAX: f64 = 1_000_000_000_000_000.0;

    buf.reserve(24);
    let len = buf.len();
    // SAFETY: `buf` has >= 24 bytes of spare capacity; every branch writes <= 24 bytes.
    unsafe {
        let ptr = buf.as_mut_ptr().add(len);
        if value == 0.0 {
            if value.is_sign_negative() {
                std::ptr::copy_nonoverlapping(b"-0.0".as_ptr(), ptr, 4);
                buf.set_len(len + 4);
            } else {
                std::ptr::copy_nonoverlapping(b"0.0".as_ptr(), ptr, 3);
                buf.set_len(len + 3);
            }
            return;
        }
        let abs = value.abs();
        if abs < EXACT_2DEC_MAX {
            let scaled = (abs * 100.0).round() as u64;
            if scaled != 0 && (scaled as f64) / 100.0 == abs {
                let n = write_fixed_2_raw(
                    value.is_sign_negative(),
                    scaled / 100,
                    (scaled % 100) as usize,
                    ptr,
                );
                buf.set_len(len + n);
                return;
            }
        } else if abs < EXACT_INT_MAX {
            let whole = abs as u64;
            if (whole as f64) == abs {
                let n = write_fixed_2_raw(value.is_sign_negative(), whole, 0, ptr);
                buf.set_len(len + n);
                return;
            }
        }
        let n = ryu::raw::format64(value, ptr);
        buf.set_len(len + n);
    }
}

/// Byte-identical fast path to `ryu::raw::format32` for finite `f32` values, falling back to
/// `ryu::raw::format32` directly into `buf`.
///
/// Acceptance invariant: accepts a finite `f32` iff it is `±0.0`, or `|x| < 8192` with
/// `|x| == (k as f32) / 100.0` for a nonzero integer `k` (half-ULP <= `2^-12 < 0.00025`, `-1 <= kk <= 4`),
/// or `8192 <= |x| < 2^24` with `|x|` an exact integer (half-ULP <= `0.5` contains no other integer or
/// shorter non-integer, `kk <= 8 <= 13`), so in every accepted case `ryu::raw::format32` emits plain
/// decimal and has no shorter representation.
fn write_finite_f32(value: f32, buf: &mut Vec<u8>) {
    const EXACT_2DEC_MAX: f32 = 8_192.0;
    const EXACT_INT_MAX: f32 = 16_777_216.0;

    buf.reserve(16);
    let len = buf.len();
    // SAFETY: `buf` has >= 16 bytes of spare capacity; every branch writes <= 16 bytes.
    unsafe {
        let ptr = buf.as_mut_ptr().add(len);
        if value == 0.0 {
            if value.is_sign_negative() {
                std::ptr::copy_nonoverlapping(b"-0.0".as_ptr(), ptr, 4);
                buf.set_len(len + 4);
            } else {
                std::ptr::copy_nonoverlapping(b"0.0".as_ptr(), ptr, 3);
                buf.set_len(len + 3);
            }
            return;
        }
        let abs = value.abs();
        if abs < EXACT_2DEC_MAX {
            let scaled = (abs * 100.0).round() as u32;
            if scaled != 0 && (scaled as f32) / 100.0 == abs {
                let n = write_fixed_2_raw(
                    value.is_sign_negative(),
                    u64::from(scaled / 100),
                    (scaled % 100) as usize,
                    ptr,
                );
                buf.set_len(len + n);
                return;
            }
        } else if abs < EXACT_INT_MAX {
            let whole = abs as u32;
            if (whole as f32) == abs {
                let n = write_fixed_2_raw(value.is_sign_negative(), u64::from(whole), 0, ptr);
                buf.set_len(len + n);
                return;
            }
        }
        let n = ryu::raw::format32(value, ptr);
        buf.set_len(len + n);
    }
}

macro_rules! impl_formattable_uint {
    ($($t:ty),*) => {
        $(
            impl Formattable for $t {
                #[inline(always)]
                fn write_to(&self, buf: &mut Vec<u8>) {
                    write_u64(*self as u64, buf);
                }
            }
        )*
    };
}

macro_rules! impl_formattable_sint {
    ($($t:ty),*) => {
        $(
            impl Formattable for $t {
                #[inline(always)]
                fn write_to(&self, buf: &mut Vec<u8>) {
                    write_i64(*self as i64, buf);
                }
            }
        )*
    };
}

macro_rules! impl_formattable_int128 {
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

impl_formattable_uint!(u8, u16, u32, u64, usize);
impl_formattable_sint!(i8, i16, i32, i64, isize);
impl_formattable_int128!(u128, i128);

/// A non-finite float is undefined: JSON `null`, an empty CSV cell.
macro_rules! impl_formattable_float {
    ($t:ty, $writer:ident) => {
        impl Formattable for $t {
            const UNDEFINED: bool = true;

            #[inline(always)]
            fn is_undefined(&self) -> bool {
                !self.is_finite()
            }

            #[inline(always)]
            fn write_to(&self, buf: &mut Vec<u8>) {
                if self.is_finite() {
                    $writer(*self, buf);
                }
            }

            /// One finiteness check on the hot path.
            #[inline(always)]
            fn fmt_json(&self, buf: &mut Vec<u8>) {
                if self.is_finite() {
                    $writer(*self, buf);
                } else {
                    buf.extend_from_slice(b"null");
                }
            }
        }
    };
}

impl_formattable_float!(f32, write_finite_f32);
impl_formattable_float!(f64, write_finite_f64);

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

#[cfg(test)]
mod tests {
    use super::*;

    fn check_f64(v: f64) {
        let mut got = Vec::new();
        v.fmt_json(&mut got);
        let expected = if v.is_finite() {
            ryu::Buffer::new().format_finite(v).to_owned()
        } else {
            "null".to_owned()
        };
        assert_eq!(
            std::str::from_utf8(&got).unwrap(),
            expected,
            "f64 mismatch for {v:?} (bits={:#018x})",
            v.to_bits()
        );
    }

    fn check_f32(v: f32) {
        let mut got = Vec::new();
        v.fmt_json(&mut got);
        let expected = if v.is_finite() {
            ryu::Buffer::new().format_finite(v).to_owned()
        } else {
            "null".to_owned()
        };
        assert_eq!(
            std::str::from_utf8(&got).unwrap(),
            expected,
            "f32 mismatch for {v:?} (bits={:#010x})",
            v.to_bits()
        );
    }

    #[test]
    fn f32_exact_2dec_and_int_matches_ryu_exhaustively() {
        check_f32(0.0);
        check_f32(-0.0);
        check_f32(f32::NAN);
        check_f32(f32::INFINITY);
        check_f32(f32::NEG_INFINITY);
        check_f32(f32::MIN_POSITIVE);
        check_f32(f32::MAX);
        for k in 0u32..=820_000 {
            let v = (k as f32) / 100.0;
            check_f32(v);
            check_f32(-v);
        }
        for i in [
            0u32, 1, 9, 10, 99, 100, 8191, 8192, 8193, 65535, 65536, 1_000_000,
            8_388_607, 8_388_608, 8_388_609, 8_388_610, 9_999_999, 10_000_000,
            16_777_214, 16_777_215, 16_777_216, 16_777_218, 100_000_000,
        ] {
            let v = i as f32;
            for x in [v, -v, v.next_up(), v.next_down(), (-v).next_up(), (-v).next_down()] {
                check_f32(x);
            }
        }
        // Edges around 0, subnormals, 0.005, 0.01, 8192.0, 1e13, 1e14 + random bit patterns
        for v in [
            f32::from_bits(1),
            0.0049_f32,
            0.005_f32,
            0.0099_f32,
            0.01_f32,
            8191.99_f32,
            8192.0_f32,
            8192.01_f32,
            1e12_f32,
            1e13_f32,
            1e14_f32,
        ] {
            for x in [v, -v, v.next_up(), v.next_down()] {
                check_f32(x);
            }
        }
        let mut s = 0x9e37_79b9_7f4a_7c15_u64;
        for _ in 0..50_000 {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            check_f32(f32::from_bits(s as u32));
        }
    }

    #[test]
    fn f64_exact_2dec_and_int_matches_ryu() {
        let specials = [
            0.0,
            -0.0,
            f64::NAN,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::from_bits(1),
            f64::MIN_POSITIVE,
            f64::MAX,
            1e-6,
            1e-5,
            1e-4,
            0.0049,
            0.005,
            0.009999999999999998,
            0.01,
            0.1,
            0.2,
            0.3,
            1e12,
            7_999_999_999_999.98,
            7_999_999_999_999.99,
            8_000_000_000_000.0,
            8_000_000_000_000.01,
            1e13,
            1e14,
            999_999_999_999_998.0,
            999_999_999_999_999.0,
            1_000_000_000_000_000.0,
            1_000_000_000_000_001.0,
            9_007_199_254_740_991.0, // 2^53 - 1
            9_007_199_254_740_992.0, // 2^53
            9_007_199_254_740_994.0, // 2^53 + 2
            9_999_999_999_999_998.0,
            1e16,
            1e17,
            1e20,
        ];
        for v in specials {
            check_f64(v);
            check_f64(-v);
            if v.is_finite() {
                check_f64(v.next_up());
                check_f64(v.next_down());
                check_f64((-v).next_up());
                check_f64((-v).next_down());
            }
        }
        // Deterministic random bit patterns across all exponents & scales
        let mut s = 0x243f_6a88_85a3_08d3_u64;
        for _ in 0..50_000 {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            check_f64(f64::from_bits(s));
        }
        // Dense cents sweep 0..200_000 ($0.00..$2,000.00) + high BTC/market-cap ranges
        for k in 0u64..=200_000 {
            let v = (k as f64) / 100.0;
            check_f64(v);
            check_f64(-v);
        }
        for base in [
            10_000_000u64,        // $100,000.00
            1_000_000_000_000,    // $10B
            200_000_000_000_000,  // $2T
            799_999_999_999_000,  // ~$8T boundary
        ] {
            for d in 0u64..2_000 {
                let v = ((base + d) as f64) / 100.0;
                check_f64(v);
                check_f64(-v);
            }
        }
    }

    #[test]
    fn write_fixed_8_and_ints_match_itoa() {
        for sats in [
            0u64,
            1,
            10,
            100,
            12345678,
            99_999_999,
            100_000_000,
            100_000_001,
            150_000_000,
            2_100_000_000_000_000,
            u64::MAX,
        ] {
            let mut got = Vec::new();
            write_fixed_8(sats, &mut got);
            let mut exp = Vec::new();
            exp.extend_from_slice(itoa::Buffer::new().format(sats / 100_000_000).as_bytes());
            exp.push(b'.');
            let mut fb = itoa::Buffer::new();
            let d = fb.format(100_000_000 + sats % 100_000_000)[1..].trim_end_matches('0');
            exp.extend_from_slice(if d.is_empty() { b"0" } else { d.as_bytes() });
            assert_eq!(got, exp, "sats={sats}");
        }
        for v in [i64::MIN, i64::MIN + 1, -100, -1, 0, 1, 9, 10, 99, 100, i64::MAX] {
            let mut got = Vec::new();
            v.write_to(&mut got);
            assert_eq!(std::str::from_utf8(&got).unwrap(), v.to_string());
        }
        for v in [0u64, 1, 9, 10, 99, 100, 9999, u64::MAX] {
            let mut got = Vec::new();
            v.write_to(&mut got);
            assert_eq!(std::str::from_utf8(&got).unwrap(), v.to_string());
        }
    }
}
