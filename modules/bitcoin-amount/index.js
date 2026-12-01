// @ts-check
// How a bitcoin amount is written, once for the whole site: a value in a unit (₿ before the number as "$" is, "sats"
// after it), and a full amount's zeros that don't count, to draw faint.

/** @typedef {"btc" | "sats"} Unit */
/**
 * @typedef {object} Parts what a renderer styles apart; joined, the amount as written
 * @property {string} sign "−", "+" (only when asked) or ""
 * @property {string} symbol "₿" or ""
 * @property {string} number the digits, grouped
 * @property {string} unit " sat", " sats" or ""
 */
/**
 * @typedef {object} Style
 * @property {"exact" | "trim" | number} [decimals] "trim" (default): to the sat, trailing zeros dropped; "exact": to the
 *   sat, all of them (8 in ₿); a number: that many significant digits (a summary, an axis, a column)
 * @property {boolean} [compact] letters past a thousand (12.3K, 19.8M): a tile or an axis
 * @property {boolean} [grouped] ₿'s decimals in groups of 2, 3, 3 apart by a thin space (0.00 164 000), so its sats read
 *   in it
 * @property {boolean} [signed] "+" before a positive amount
 */

export const SATS_PER_BTC = 100_000_000;
const THIN = " ";

const grouping = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** @type {Map<string, Intl.NumberFormat>} */
const rounders = new Map();
/** @param {number} significant @param {boolean} compact */
function rounder(significant, compact) {
  const key = `${significant} ${compact}`;
  let format = rounders.get(key);
  if (!format) rounders.set(key, (format = new Intl.NumberFormat("en-US", { maximumSignificantDigits: significant, notation: compact ? "compact" : "standard" })));
  return format;
}

/**
 * `sats` (a whole number, or an average's fraction where rounded) written in `unit`, in parts.
 * @param {number} sats
 * @param {Unit} unit
 * @param {Style} [style]
 * @returns {Parts}
 */
export function parts(sats, unit, { decimals = "trim", compact = false, grouped = false, signed = false } = {}) {
  if (!Number.isFinite(sats)) throw new Error(`bitcoin-amount: not an amount (${sats})`);
  const sign = sats < 0 ? "−" : signed && sats > 0 ? "+" : "";
  const size = Math.abs(sats);
  let number;
  if (typeof decimals === "number" || compact) {
    const value = unit === "btc" ? size / SATS_PER_BTC : size;
    number = rounder(typeof decimals === "number" ? decimals : 4, compact).format(value);
  } else if (unit === "sats") number = grouping.format(Math.round(size));
  else {
    const whole = Math.round(size);
    let fraction = String(whole % SATS_PER_BTC).padStart(8, "0");
    if (decimals === "trim") fraction = fraction.replace(/0+$/, "");
    if (grouped) fraction = [fraction.slice(0, 2), fraction.slice(2, 5), fraction.slice(5)].filter(Boolean).join(THIN);
    number = grouping.format(Math.floor(whole / SATS_PER_BTC)) + (fraction ? `.${fraction}` : "");
  }
  return { sign, symbol: unit === "btc" ? "₿" : "", number, unit: unit === "sats" ? (number === "1" ? " sat" : " sats") : "" };
}

/** `sats` written in `unit`: "₿0.5", "163,973 sats", "1 sat". @param {number} sats @param {Unit} unit @param {Style} [style] */
export const written = (sats, unit, style) => {
  const p = parts(sats, unit, style);
  return p.sign + p.symbol + p.number + p.unit;
};

/**
 * What of a full ₿ amount (`parts(sats, "btc", { decimals: "exact" })`, grouped or not) is drawn faint, so the digits
 * that count stand out: under ₿1 the ₿ and the leading "0.00 " (what's left reads as sats: ₿0.00 164 000), from ₿1 the
 * trailing zeros and the point when nothing follows it (₿1.50 000 000, ₿21.00 000 000), the ₿ bright.
 * @param {string} number
 * @returns {{ symbol: boolean, lead: number, trail: number }} whether the ₿ is faint, and how many characters at the
 *   number's start and end are
 */
export function faintEnds(number) {
  if (number.startsWith("0.")) {
    const first = number.search(/[1-9]/);
    return { symbol: true, lead: first < 0 ? number.length : first, trail: 0 };
  }
  const trail = number.length - number.search(/\.?[0\s]*$/);
  return { symbol: false, lead: 0, trail: number.includes(".") ? trail : 0 };
}
