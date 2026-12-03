// @ts-check
// The floor's tunnel (the study's round 5, C2), a rough guide to where the floor is heading, never a forecast: the
// floor's straight power law of Bitcoin's age,
//   ln v = a + k·ln(age),
// age in years since the genesis block (2009-01-03), fitted by least squares on daily values from 2013 up to a cut, with
// edges at the 5th and 95th percentiles of the floor's distance from it (in ln), each day weighted by half every two
// years before the cut: as wide as the floor has ranged lately. Refitted each month on the days before that month.
// Days are day1 indexes (0 = 2009-01-01). No DOM; the page and its checks share it.
import { dayOf, dateOf } from "../assets/lines/lines.js";

const GENESIS = dayOf("2009-01-03");
export const FIT_FROM = dayOf("2013-01-01");
/** The first monthly version drawn and scored, where the tunnel starts: the first fitted on a full four-year cycle of
 * the floor (2013–2016); the 2016 versions, fitted on three, missed the floor on almost half of that year's days. */
export const FREEZE_FROM = dayOf("2017-01-01");
export const YEAR = 365.25;
export const FOUR_YEARS = Math.round(4 * YEAR);
/** The edges' percentiles and the weights' half-life, in years. */
export const LOW = 0.05, HIGH = 0.95, HALF_LIFE = 2;

export const age = (/** @type {number} */ day) => (day - GENESIS) / YEAR;

/** @typedef {{ a: number, k: number, lo: number, hi: number, to: number }} Law  fitted on days FIT_FROM ≤ day < to; lo and hi the edges' distance from the law, in ln */
/** The law's value on a day. */
export const at = (/** @type {{ a: number, k: number }} */ law, /** @type {number} */ day) => Math.exp(law.a + law.k * Math.log(age(day)));
/** The tunnel's lower and upper edge on a day. */
export const edges = (/** @type {Law} */ law, /** @type {number} */ day) => /** @type {[number, number]} */ ([at(law, day) * Math.exp(law.lo), at(law, day) * Math.exp(law.hi)]);
/** A line's growth a year over the four years to `day`. */
export const rate = (/** @type {(day: number) => number} */ value, /** @type {number} */ day) => (value(day) / value(day - FOUR_YEARS)) ** (1 / 4) - 1;
/** The law's growth a year over the four years to `day` (the edges grow the same). */
export const growth = (/** @type {{ a: number, k: number }} */ law, /** @type {number} */ day) => rate((d) => at(law, d), day);
/** Measured growth a year over the four years to `day`. */
export const measured = (/** @type {Float64Array} */ v, /** @type {number} */ day) => rate((d) => v[d], day);

/** The straight law on FIT_FROM ≤ day < to, by least squares on ln–ln. */
function trend(/** @type {Float64Array} */ v, /** @type {number} */ to) {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let d = FIT_FROM; d < to; d++) {
    if (!(v[d] > 0)) throw new Error(`growth: the floor has no value on day ${d}`);
    const x = Math.log(age(d)), y = Math.log(v[d]);
    n++, (sx += x), (sy += y), (sxx += x * x), (sxy += x * y);
  }
  const k = (sxy - (sx * sy) / n) / (sxx - (sx * sx) / n);
  return { a: (sy - k * sx) / n, k };
}

/** The tunnel on FIT_FROM ≤ day < to. @returns {Law} */
export function tunnel(/** @type {Float64Array} */ v, /** @type {number} */ to) {
  const { a, k } = trend(v, to), n = to - FIT_FROM;
  // (The weighted percentile as the study takes it: the first distance, from the bottom or the top, at which the
  // weights passed reach the share.)
  const r = Array.from({ length: n }, (_, i) => ({ e: Math.log(v[FIT_FROM + i]) - a - k * Math.log(age(FIT_FROM + i)), w: 2 ** (-(to - FIT_FROM - i) / YEAR / HALF_LIFE) }));
  r.sort((p, q) => p.e - q.e);
  const W = r.reduce((s, p) => s + p.w, 0);
  const first = (/** @type {typeof r} */ seq, /** @type {number} */ share) => {
    let sum = 0;
    for (const p of seq) if ((sum += p.w) / W >= share) return p.e;
    throw new Error(`growth: no weighted percentile ${share} on ${n} days`);
  };
  return { a, k, lo: first(r, LOW), hi: first(r.toReversed(), 1 - HIGH), to };
}

/** Month starts from `from` up to `to`, as day1 indexes. */
export function months(/** @type {number} */ from, /** @type {number} */ to) {
  const out = [], date = dateOf(from);
  for (let y = date.getUTCFullYear(), m = date.getUTCMonth(); ; m++) {
    const day = dayOf(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
    if (day > to) return out;
    if (day >= from) out.push(day);
  }
}

/**
 * The law's uncertainty: a circular block bootstrap of its daily residuals (one-year blocks, as the study), its two
 * coefficients redrawn, with a fixed seed so every visitor sees the same range. Gives k's 5th and 95th percentiles, and
 * the growth a year's on `day`.
 * @param {Float64Array} v @param {Law} law @param {number} day
 * @returns {{ k: [number, number], low: number, high: number }}
 */
export function band(v, law, day, draws = 1000, block = 365) {
  const n = law.to - FIT_FROM, x = Float64Array.from({ length: n }, (_, i) => Math.log(age(FIT_FROM + i)));
  const r = Float64Array.from(x, (xi, i) => Math.log(v[FIT_FROM + i]) - law.a - law.k * xi);
  const sx = x.reduce((s, xi) => s + xi, 0), sxx = x.reduce((s, xi) => s + xi * xi, 0), det = n * sxx - sx * sx;
  const random = seeded(), ks = new Float64Array(draws), rates = new Float64Array(draws);
  for (let b = 0; b < draws; b++) {
    let s0 = 0, s1 = 0;
    for (let i = 0; i < n; ) for (let s = Math.floor(random() * n), j = 0; j < block && i < n; j++, i++) (s0 += r[(s + j) % n]), (s1 += x[i] * r[(s + j) % n]);
    const drawn = { a: law.a + (sxx * s0 - sx * s1) / det, k: law.k + (n * s1 - sx * s0) / det };
    ks[b] = drawn.k;
    rates[b] = growth(drawn, day);
  }
  const at5 = Math.floor(draws * 0.05), at95 = Math.floor(draws * 0.95);
  ks.sort(), rates.sort();
  return { k: [ks[at5], ks[at95]], low: rates[at5], high: rates[at95] };
}

/** The share of the price paths left free to fall under the tunnel, at least one: the tunnel is taken as most likely
 * right (price hasn't closed under it since its start), not as certain. */
export const FREE = 0.05;

/** A fixed-seed uniform draw in [0, 1), so every visitor sees the same draws: the C library's linear congruential
 * generator, mod 2^31, exact in 32-bit integers (a product in doubles would round, and no other language could
 * reproduce the draws). */
const seeded = (seed = 1) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff), seed / 2147483648);

/**
 * Some of the ways price could go from today, none a forecast: each path strings runs of `block` days of price's own
 * daily moves over its trend (both days on the version in force, so a refit's step is never a move) from `from` to
 * `done`, drawn at random with a fixed seed and centred, so no path leans up or down; pulled back toward price's own height over
 * the trend on those days, at the rate it came back to it (least squares of each move on where price stood over its trend), so
 * none drifts off for good; and bounced off the tunnel's lower edge, all but the last FREE of them (one at least),
 * left free to fall under it. Values are ln(price ÷ today's trend), day by day from today to `to`.
 * @param {Float64Array} close @param {(day: number) => Law} inForce @param {Law} law today's version
 * @param {number} from @param {number} latest @param {number} done @param {number} to
 */
export function paths(close, inForce, law, from, latest, done, to, count = 5, block = 365) {
  const n = done - from, x = new Float64Array(n), move = new Float64Array(n);
  for (let d = from; d < done; d++) {
    const v = inForce(d);
    x[d - from] = Math.log(close[d] / at(v, d)), (move[d - from] = Math.log(close[d + 1] / close[d]) - Math.log(at(v, d + 1) / at(v, d)));
  }
  const mean = (/** @type {Float64Array} */ a) => a.reduce((s, v) => s + v, 0) / a.length, mx = mean(x), mm = mean(move);
  let sxx = 0, sxm = 0;
  for (let i = 0; i < n; i++) (sxx += (x[i] - mx) ** 2), (sxm += (x[i] - mx) * (move[i] - mm));
  // (The level each move's fit comes back to: price's own height over the trend on those days, where the fitted move is
  // nil.)
  const pull = -sxm / sxx, level = mx + mm / pull, random = seeded(), start = Math.log(close[latest] / at(law, latest));
  const lines = Array.from({ length: count }, (_, i) => {
    const line = new Float64Array(to - latest + 1), floor = i < count - Math.max(1, Math.round(count * FREE)) ? law.lo : -Infinity;
    line[0] = start;
    for (let t = 1; t < line.length; ) {
      for (let s = Math.floor(random() * (n - block)), j = 0; j < block && t < line.length; j++, t++) {
        const next = line[t - 1] + move[s + j] - mm - pull * (line[t - 1] - level);
        line[t] = next < floor ? 2 * floor - next : next;
      }
    }
    return line;
  });
  return { lines, pull, from, at: (/** @type {Float64Array} */ line, /** @type {number} */ d) => at(law, d) * Math.exp(line[d - latest]) };
}
