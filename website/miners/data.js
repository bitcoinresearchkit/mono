// @ts-check
// What the Miners pages read: each function asks Bitview's API and hands back plain values a page can draw. Nothing
// here touches the document.

/** @typedef {{ slug: string, name: string, link: string, blocks: number, share: number, empty: number }} Pool */
/** @typedef {{ key: string, label: string, said: string, total: number, pools: Pool[] }} Frame */

const FRAMES = /** @type {const} */ ([
  ["24h", "Day", "the last day"],
  ["1w", "Week", "the last week"],
  ["1m", "Month", "the last month"],
  ["1y", "Year", "the last year"],
  ["all", "All", "all time"],
]);

const DAY0 = Date.UTC(2009, 0, 1);
/** A `day1` index as a date. */
export const dayDate = (/** @type {number} */ day) => new Date(DAY0 + day * 864e5);

/** @returns {Promise<any>} */
export async function get(/** @type {string} */ path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

/**
 * Several series at one index, as `{ start, data }` each, in the order asked.
 * @param {string[]} ids @param {string} index @param {string} [range]
 * @returns {Promise<{ start: number, end: number, data: any[] }[]>}
 */
export const bulk = (ids, index, range = "") => get(`/api/series/bulk?series=${ids.join()}&index=${index}${range}`);

/** Every time frame's pools. */
export async function frames() {
  const lists = await Promise.all(FRAMES.map(([key]) => get(`/api/v1/mining/pools/${key}`)));
  return FRAMES.map(([key, label, said], i) => {
    const total = lists[i].blockCount;
    /** @type {Pool[]} */
    const pools = lists[i].pools.map((/** @type {any} */ p) => ({ slug: p.slug, name: p.slug === "unknown" ? "No known pool" : p.name, link: p.link, blocks: p.blockCount, share: p.blockCount / total, empty: p.emptyBlocks }));
    return /** @type {Frame} */ ({ key, label, said, total, pools });
  });
}

/** Fifteen full blocks from `height` down (the tip's when none), newest first. @param {number} [height] */
export const blocks = (height) => get(`/api/v1/blocks${height === undefined ? "" : `/${height}`}`);

/**
 * The readable part of a coinbase's text: its longest run of printable characters, without the few stray bytes that
 * happen to be printable just outside a tag's own delimiters ("e/Foundry USA Pool/@" is "/Foundry USA Pool/").
 */
export const tagText = (/** @type {string} */ raw) =>
  ((raw.match(/[\x20-\x7e]{3,}/g) ?? []).sort((a, b) => b.length - a.length)[0] ?? "").replace(/^[^/<[(]{1,3}(?=[/<[(])/, "").replace(/(?<=[/>\])])[^/>\])]{1,3}$/, "").trim();

/**
 * The share of each trailing 30 days' blocks found by the 2 largest pools of each day, and by the 2 largest builders:
 * one value per day from `start` (a `day1` index).
 */
export async function history() {
  const ids = ["top_2_pools_block_count", "top_2_pools_antpool_group_as_one_block_count"];
  const [cumulative, ...tops] = await bulk(["block_count_cumulative", ...ids], "day1");
  const days = cumulative.data.length, daily = cumulative.data.map((c, i) => c - (i ? cumulative.data[i - 1] : 0));
  const rolling = (/** @type {number[]} */ v) => {
    const out = new Float64Array(days);
    for (let i = 0, sum = 0; i < days; i++) sum += v[i] - (i >= 30 ? v[i - 30] : 0), out[i] = sum;
    return out;
  };
  const all = rolling(daily);
  const [top2, builders2] = tops.map((t) => Array.from(rolling(t.data), (v, i) => (all[i] ? v / all[i] : 0)));
  return { start: cumulative.start, heights: /** @type {number[]} */ (cumulative.data), top2, builders2 };
}

/**
 * One series' values at each height from `from` to `to` (excluded), asked in runs short enough for the server to answer.
 * @param {string} id @param {number} from @param {number} to @returns {Promise<any[]>}
 */
export async function byHeight(id, from, to) {
  const CAP = 300_000, parts = [];
  for (let start = from; start < to; start += CAP) parts.push(get(`/api/series/${id}/height?start=${start}&end=${Math.min(start + CAP, to)}`));
  return (await Promise.all(parts)).flatMap((part) => part.data);
}

/**
 * Every pool's first and last block and the pool leading each month.
 * @param {string[]} slugs every block's pool, by height @param {number[]} heights the chain's height at each day's end, from day 0
 */
export function lifespans(slugs, heights) {
  /** @type {Map<string, { first: number, last: number }>} */
  const spans = new Map();
  /** @type {Map<string, number>[]} */
  const months = [];
  let day = 0, tallied = -1, tally = new Map();
  for (let height = 0; height < slugs.length; height++) {
    const slug = slugs[height];
    while (heights[day] <= height) day++;
    const span = spans.get(slug);
    if (span) span.last = day;
    else spans.set(slug, { first: day, last: day });
    // (`day` only rises: its month is found once a day, not once a block.)
    if (day !== tallied) {
      const d = dayDate((tallied = day));
      tally = months[(d.getUTCFullYear() - 2009) * 12 + d.getUTCMonth()] ??= new Map();
    }
    tally.set(slug, (tally.get(slug) ?? 0) + 1);
  }
  const leaders = months.map((tally) => {
    let total = 0, top = "unknown", most = 0;
    for (const [slug, n] of tally) total += n, n > most && ((top = slug), (most = n));
    return { slug: top, share: most / total };
  });
  return { spans, leaders, days: heights.length };
}

/** One pool: what the server says of it, its last hundred blocks, and its daily series from its first block, null where a day has no value. */
export async function pool(/** @type {string} */ slug) {
  const ids = ["block_share_1m", "block_count_cumulative", "coinbase_sum_1m", "coinbase_cumulative", "fees_cumulative", "hashrate_1m", "empty_block_count_cumulative", "bip54_coinbase_locktime_block_count_sum_1m", "block_count_sum_1m"].map((id) => `pool_${slug}_${id}`);
  // (Three asks: the bulk route's cap per ask is about three of a pool's series over the whole chain.)
  const [about, found, ...parts] = await Promise.all([get(`/api/v1/mining/pool/${slug}`), get(`/api/v1/mining/pool/${slug}/blocks`), ...[0, 3, 6].map((i) => bulk(ids.slice(i, i + 3), "day1"))]);
  const all = parts.flat();
  const [share, count, coinbaseMonth, coinbase, fees, hashrate, empty, bip54, month] = all.map((s) => /** @type {(number | null)[]} */ (s.data));
  const first = count.findIndex((c) => c !== null && c > 0);
  if (first < 0) throw new Error(`${slug}: no day in its block count has a block`);
  const cut = (/** @type {(number | null)[]} */ v) => v.slice(first), months = cut(month);
  const daily = cut(count).map((c, i, a) => {
    const before = i ? a[i - 1] : 0;
    return c === null || before === null ? null : c - before;
  });
  return {
    about, found, start: all[0].start + first,
    share: cut(share).map((v) => (v === null ? null : v / 100)), count: cut(count), daily, coinbaseMonth: cut(coinbaseMonth), coinbase: cut(coinbase), fees: cut(fees), hashrate: cut(hashrate), empty: cut(empty),
    // A month without one of its blocks has no share of them that did.
    bip54: cut(bip54).map((v, i) => (v === null || !months[i] ? null : v / /** @type {number} */ (months[i]))),
  };
}

/** A pool's runs in the last year's blocks: its longest streak, its longest wait, and the blocks since its last. */
export async function runs(/** @type {string} */ slug) {
  const year = await get("/api/series/block_pool/height?start=-52560");
  let streak = 0, run = 0, wait = 0, gap = 0, streakEnd = 0;
  /** @type {string[]} */ (year.data).forEach((s, i) => {
    if (s === slug) run++, (gap = 0), run > streak && ((streak = run), (streakEnd = year.start + i));
    else gap++, (run = 0), gap > wait && (wait = gap);
  });
  return { streak, streakEnd, wait, since: gap };
}
