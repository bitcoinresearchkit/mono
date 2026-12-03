// @ts-check
// Never's arithmetic, shared by its page and anything checking it: each completed day's close held against every
// N-week average (the 7N-day simple average of daily closes, that day included, as charts draw it). A break is a
// close under the average. Sums are kept in whole cents, so every comparison is exact.

export const WEEK = 7;

/**
 * @typedef {{ from: number, to: number, last: number }} Run averages `from` to `to` weeks, all last closed under on day `last` (-1: never)
 * @typedef {{ weeks: number, from: number, to: number }} Reign the title holder, the shortest average not yet closed under, from day `from` to day `to`
 */

const born = (/** @type {number} */ weeks) => weeks * WEEK - 1;

/**
 * What is held against the averages, and the closes' running sums, in whole cents; `under(weeks)` the first day
 * held under that average, or with `last` the last (-1: none).
 * @param {ArrayLike<number>} close @param {ArrayLike<number>} held
 */
function against(close, held) {
  const days = close.length, cents = new Float64Array(days), sums = new Float64Array(days + 1);
  for (let i = 0; i < days; i++) (cents[i] = Math.round(held[i] * 100)), (sums[i + 1] = sums[i] + Math.round(close[i] * 100));
  const under = (/** @type {number} */ weeks, last = false) => {
    const span = weeks * WEEK, step = last ? -1 : 1;
    for (let i = last ? days - 1 : span - 1; i >= span - 1 && i < days; i += step) if (cents[i] * span < sums[i + 1] - sums[i + 1 - span]) return i;
    return -1;
  };
  return { days, cents, sums, longest: Math.floor(days / WEEK), under };
}

/** `sweep(close, held).shortest` alone, each average read only to its first close under. @param {ArrayLike<number>} close @param {ArrayLike<number>} [held] */
export function shortest(close, held = close) {
  const { longest, under } = against(close, held);
  for (let weeks = 1; weeks <= longest; weeks++) if (under(weeks) < 0) return weeks;
  return 0;
}

/**
 * Every average against every close, from each average's first value (its first full window) on.
 * @param {ArrayLike<number>} close daily closes in dollars, from the first priced day, completed days only
 * @param {ArrayLike<number>} [held] what is held against the averages of closes: the closes themselves, or the lows
 */
export function sweep(close, held = close) {
  const { days, cents, sums, longest, under } = against(close, held);
  // (-1: never closed under.)
  const firstBreak = new Int32Array(longest + 1).fill(-1), lastBreak = new Int32Array(longest + 1).fill(-1);
  let shortest = 0;
  for (let weeks = 1; weeks <= longest; weeks++) {
    firstBreak[weeks] = under(weeks);
    if (firstBreak[weeks] < 0) shortest ||= weeks;
    else lastBreak[weeks] = under(weeks, true);
  }
  /** Averages in a row sharing their last break, shortest first. @type {Run[]} */
  const runs = [];
  for (let weeks = 1; weeks <= longest; weeks++) {
    const run = runs.at(-1);
    if (run && run.last === lastBreak[weeks]) run.to = weeks;
    else runs.push({ from: weeks, to: weeks, last: lastBreak[weeks] });
  }
  // (0: every average with a value was broken. An average born later is longer than every one before it, so the
  // answer only rises, but for those days of none: one pass.)
  const asOf = new Int32Array(days);
  /** @type {Reign[]} */
  const reigns = [];
  for (let i = 0, weeks = 1; i < days; i++) {
    while (weeks <= longest && born(weeks) <= i && firstBreak[weeks] >= 0 && firstBreak[weeks] <= i) weeks++;
    asOf[i] = weeks <= longest && born(weeks) <= i ? weeks : 0;
    if (!asOf[i]) continue;
    const reign = reigns.at(-1);
    if (reign && reign.weeks === asOf[i] && reign.to === i - 1) reign.to = i;
    else reigns.push({ weeks: asOf[i], from: i, to: i });
  }
  // Counted from the first price instead: an average over every close so far until it has its 7N, so before its first
  // full window each average is the average of all closes to date. One average then outlives the rest, that of every
  // close so far (the window of all the longer ones); each shorter one is broken where it is broken from its first
  // full window, or where that average of all closes was broken before it.
  let firstEver = -1, lastEver = -1;
  for (let i = 0; i < days; i++) if (cents[i] * (i + 1) < sums[i + 1]) (lastEver = i), firstEver < 0 && (firstEver = i);
  let fromStart = 0;
  for (let weeks = 1; weeks <= longest && !fromStart; weeks++) if (lastBreak[weeks] < 0 && !(firstEver >= 0 && firstEver < born(weeks))) fromStart = weeks;
  /** In dollars; NaN before its first. */
  const average = (/** @type {number} */ weeks, /** @type {number} */ i) => (i < born(weeks) ? NaN : (sums[i + 1] - sums[i + 1 - weeks * WEEK]) / (weeks * WEEK) / 100);
  return {
    days, shortest, longest, firstBreak, lastBreak, runs, asOf, reigns, average, born,
    /** From the first price: the shortest average never closed under (0: none, every one broken, even the average of
     * all closes so far), and the last day that average of all closes was closed under (-1: never). */
    fromStart: { shortest: fromStart || (lastEver < 0 ? longest + 1 : 0), lastOfAll: lastEver },
  };
}

/**
 * The open day held against the N-week average through it, its price standing where its close will: the count's own
 * sums and test, on a day that counts only once it ends.
 * @param {Float64Array} close the completed days' closes, at least 7N - 1 of them
 * @param {number} price the open day's, in dollars
 * @param {number} weeks N
 */
export function standing(close, price, weeks) {
  const span = weeks * WEEK, held = new Float64Array(span);
  held.set(close.subarray(close.length - span + 1)), (held[span - 1] = price);
  const { sums, under } = against(held, held);
  return { average: sums[span] / span / 100, under: under(weeks) >= 0 };
}

/**
 * The day1 series the page reads, from the first priced day (price is 0 before August 2010): the completed days, which
 * alone are counted, and `now`, the one still open, which is only shown. The last day the server has is the open one
 * unless its date is past (UTC): a new day is served only from its first block, and until then the day before is the
 * last, and over, so there is no `now` (null). A date ahead of the visitor's clock is open too.
 * @param {{ getJson: (path: string) => Promise<unknown> }} client a bitview-client
 */
export async function read(client) {
  const ask = (/** @type {string} */ id) => client.getJson(`/api/series/${id}/day1`).then((answer) => /** @type {{ data: any[] }} */ (answer).data);
  const [open, high, low, close, date] = await Promise.all(["price_open", "price_high", "price_low", "price_close", "date"].map(ask));
  const served = Math.min(open.length, high.length, low.length, close.length, date.length), live = date[served - 1] >= new Date().toISOString().slice(0, 10);
  const end = live ? served - 1 : served, start = close.findIndex((v) => v > 0);
  if (start < 0 || end <= start) throw new Error(`never: no priced, completed day in price_close/day1 (${close.length} days read)`);
  const unpriced = close.slice(start, served).findIndex((/** @type {number} */ v) => !(v > 0));
  if (unpriced >= 0) throw new Error(`never: price_close/day1 has no price on ${date[start + unpriced]}, after its first`);
  const cut = (/** @type {number[]} */ values) => Float64Array.from(values.slice(start, end));
  const now = !live ? null : { open: /** @type {number} */ (open[end]), high: /** @type {number} */ (high[end]), low: /** @type {number} */ (low[end]), close: /** @type {number} */ (close[end]), date: /** @type {string} */ (date[end]) };
  return { open: cut(open), high: cut(high), low: cut(low), close: cut(close), date: /** @type {string[]} */ (date.slice(start, end)), now };
}
