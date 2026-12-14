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
 * @property {"exact" | "trim"} [decimals] "trim" (default): to the sat, trailing zeros dropped; "exact": to the sat, all
 *   of them (8 in ₿)
 * @property {boolean} [grouped] ₿'s decimals in groups of 2, 3, 3 apart by a thin space (0.00 164 000), so its sats read
 *   in it
 * @property {boolean} [signed] "+" before a positive amount
 */

export const SATS_PER_BTC = 100_000_000;
const THIN = " ";

const grouping = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/**
 * `sats` (a whole number, or an average's fraction where rounded) written in `unit`, in parts.
 * @param {number} sats
 * @param {Unit} unit
 * @param {Style} [style]
 * @returns {Parts}
 */
export function parts(sats, unit, { decimals = "trim", grouped = false, signed = false } = {}) {
  if (!Number.isFinite(sats)) throw new Error(`bitcoin-amount: not an amount (${sats})`);
  const sign = sats < 0 ? "−" : signed && sats > 0 ? "+" : "";
  const size = Math.abs(sats);
  let number;
  if (unit === "sats") number = grouping.format(Math.round(size));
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

// Amounts in words, where a reader takes in a size rather than an exact figure. A share of bitcoin never stands bare on
// a page: it is said with these beside its coins and their dollars.

const SCALES = /** @type {const} */ ([[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"], [1, ""]]);
/** @typedef {"halfExpand" | "floor"} Rounding to the nearest (half up), or down: a sure least never said above itself */
/** @param {Rounding} roundingMode */
const formats = (roundingMode) => [1, 2, 3].map((digits) => new Intl.NumberFormat("en-US", { maximumSignificantDigits: digits, roundingMode }));
const significant = { halfExpand: formats("halfExpand"), floor: formats("floor") };
/** @typedef {{ hi?: number, digits?: 1 | 2 | 3, rounding?: Rounding }} Said a range's top end (none: one amount), its figures, and its rounding */
/** An amount, or a range's two ends in one unit, to `digits` figures: 3.02M, 290–350B, 0.94; one figure where the ends agree.
 * @param {number} lo @param {Said} [said] */
export const figures = (lo, { hi = lo, digits = 3, rounding = "halfExpand" } = {}) => {
  const f = significant[rounding][digits - 1], rounded = (/** @type {number} */ d) => +f.format(hi / d).replaceAll(",", "");
  // (The largest scale the top end rounds to 1 or more of, and below 1,000 of: 999.6K says 1M.)
  const [d, unit] = SCALES.find(([d]) => d === 1 || (rounded(d) >= 1 && rounded(d) < 1000)) ?? SCALES[0], a = f.format(lo / d), b = f.format(hi / d);
  return `${a === b ? b : `${a}–${b}`}${unit}`;
};
/** Dollars, or a range of them, as `figures` says them: $321B, $96B, $3.02M, $290–350B.
 * @param {number} lo @param {Said} [said] */
export const usd = (lo, said) => `$${figures(lo, said)}`;
/** Bitcoin, or a range's two ends in one unit: sats under 0.001 BTC, one figure under 1, two above: 3.2–3.9M BTC, 0.5 BTC, 47K sats.
 * @param {number} lo @param {number} [hi] */
export const coins = (lo, hi = lo) => (hi < 1e-3 ? `${figures(lo * 1e8, { hi: hi * 1e8, digits: 2 })} sats` : `${figures(lo, { hi, digits: hi < 1 ? 1 : 2 })} BTC`);
/** Bitcoin said in full at a price, never as a bare share: its coins, their dollars, then with `all` (the whole supply)
 * their share of all bitcoin. 3.2–3.9M BTC ($290–350B), 16–20% of all bitcoin. @param {number} price */
export const worthAt = (price) => (/** @type {number} */ lo, hi = lo, all = 0) => `${coins(lo, hi)} (${usd(lo * price, { hi: hi * price, digits: 2 })})${all ? `, ${share(lo / all, hi / all)} of all bitcoin` : ""}`;

const percents = [0, 1].map((d) => new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
/** A share (0 to 1), or a range's two ends, in percents to `decimals` places: 16%, 50–61%, 57.3%. Never rounded to all or
 * none: short of all says ">99%", above none "<1%" (">99.9%", "<0.1%" at one place); 0% and 100% only when exact. A
 * range with such an end is said with "to": "<1% to 3%".
 * @param {number} lo @param {number} [hi] @param {0 | 1} [decimals] */
export const share = (lo, hi = lo, decimals = 0) => {
  const f = percents[decimals], step = 10 ** -decimals;
  const end = (/** @type {number} */ x) => {
    const p = x * 100;
    return p <= 0 ? "0" : p >= 100 ? "100" : p < step / 2 ? `<${f.format(step)}` : p >= 100 - step / 2 ? `>${f.format(100 - step)}` : f.format(p);
  };
  const a = end(lo), b = end(hi);
  return a === b ? `${b}%` : /[<>]/.test(a + b) ? `${a}% to ${b}%` : `${a}–${b}%`;
};
