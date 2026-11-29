// @ts-check
// Never's arithmetic, shared by its page and anything checking it: each completed day's close held against every
// N-week average (the 7N-day simple average of daily closes, that day included, as charts draw it). A break is a
// close under the average. Sums are kept in whole cents, so every comparison is exact.

export const WEEK = 7;

/**
 * @typedef {{ from: number, to: number, last: number }} Run averages `from` to `to` weeks, all last closed under on day `last` (-1: never)
 * @typedef {{ weeks: number, from: number, to: number }} Reign the title holder, the shortest average not yet closed under, from day `from` to day `to`
 */

/**
 * Every average against every close, from each average's first value (its first full window) on.
 * @param {ArrayLike<number>} close daily closes in dollars, from the first priced day, completed days only
 * @param {ArrayLike<number>} [held] what is held against the averages of closes: the closes themselves, or the lows
 */
export function sweep(close, held = close) {
  const days = close.length, cents = new Float64Array(days), sums = new Float64Array(days + 1);
  for (let i = 0; i < days; i++) (cents[i] = Math.round(held[i] * 100)), (sums[i + 1] = sums[i] + Math.round(close[i] * 100));
  const born = (/** @type {number} */ weeks) => weeks * WEEK - 1;
  // (-1: never closed under.)
  const longest = Math.floor(days / WEEK), firstBreak = new Int32Array(longest + 1).fill(-1), lastBreak = new Int32Array(longest + 1).fill(-1);
  let shortest = 0;
  for (let weeks = 1; weeks <= longest; weeks++) {
    const span = weeks * WEEK;
    for (let i = span - 1; i < days; i++)
      if (cents[i] * span < sums[i + 1] - sums[i + 1 - span]) {
        if (firstBreak[weeks] < 0) firstBreak[weeks] = i;
        lastBreak[weeks] = i;
      }
    if (!shortest && lastBreak[weeks] < 0) shortest = weeks;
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
 * The day1 series the page reads, cut to the priced, completed days. Price is 0 before August 2010. The last day the
 * server has is the one still open, whatever the visitor's clock says: a day is there once a block falls in it, so
 * dropping it leaves a finished day out only until the next day's first block, and never counts an open one.
 * @param {{ getJson: (path: string) => Promise<unknown> }} client a bitview-client
 */
export async function read(client) {
  const ask = (/** @type {string} */ id) => client.getJson(`/api/series/${id}/day1`).then((answer) => /** @type {{ data: any[] }} */ (answer).data);
  const [open, high, low, close, date] = await Promise.all(["price_open", "price_high", "price_low", "price_close", "date"].map(ask));
  const end = Math.min(open.length, high.length, low.length, close.length, date.length) - 1, start = close.findIndex((v) => v > 0);
  if (start < 0 || end <= start) throw new Error(`never: no priced, completed day in price_close/day1 (${close.length} days read)`);
  const unpriced = close.slice(start, end).findIndex((/** @type {number} */ v) => !(v > 0));
  if (unpriced >= 0) throw new Error(`never: price_close/day1 has no price on ${date[start + unpriced]}, after its first`);
  const cut = (/** @type {number[]} */ values) => Float64Array.from(values.slice(start, end));
  return { open: cut(open), high: cut(high), low: cut(low), close: cut(close), date: /** @type {string[]} */ (date.slice(start, end)) };
}
