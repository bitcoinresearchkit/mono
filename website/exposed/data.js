// @ts-check
// What Exposed reads: where every bitcoin's key stands week by week since 2009, and the oldest coins (the ones last
// moved in 2009 and in 2010) and pay to key day by day since 2012 and block by block. Every
// number is a served series; sums, differences, rankings and comparisons over them are the page's own composition.
//
// Requests, each under the bulk read's weight cap (320,000): the weekly history (about 221,000, 236 more a week); the three running
// totals since 2012, one each (about 87,000 each: a running total weighs 16 a day, so in one request they'd pass the cap
// within about three years); the past 31 days' spent outputs (1,500); the latest block's supplies (under 100); the past
// 28 or 30 days' blocks (the page says which), read as the latest 5,040 or 5,400 (262,000 or 281,000) beside each day's
// first block, then one read for each block shown with a pay-to-key transaction; one per page of the
// post-quantum transactions; the past 396 days per kind (about 70,000) beside the dollars, price and time at the latest
// block; post-quantum transactions' and locks' running totals since 2009 (about 64,000); then, read after the rest is
// drawn: the exposed total of every day before those 396, its dates with it (about 131,000), the years last signed weekly since 2009
// (about 160,000, as much for the never spent) and at the latest block, the three flows' running totals for the past
// year (about 18,000), what left by year (about 1,200), each block's flows over the past 30 days (six series over about
// 4,400 blocks, after each day's first block and its coins at addresses of 1,000 BTC or more), the past 7 days'
// post-quantum transactions block by block (three series over about 1,000 blocks, after each day's first block); and at
// the first touch of the change chart, each kind's exposed coins of those earlier days (a read a kind, about 99,000
// each: a series weighs 16 a day).
// Who'd be first reads the exposed balances (about 30 KB), the hash price and how few addresses hold half; on-spend
// the past year's running total (about 3,000). The address breakdown reads its route (about 300 KB), then, for its
// notes, the exposed supply's description (about 1 KB) and bare multisig's supply at the breakdown's block (under
// 100); a kind it picks, that kind's years last signed as all kinds' are read (about 160,000, once a kind).
// The Satoshi section's (`pattern`): blocks 0 to 59,999, their counters in four reads (240,000 each: a counter weighs
// 16 a block) and the list with their times in one (300,000: 1 and 4 a block), the list's coins at the latest block
// (under 100) and what they moved over the past year, day by day (under 10,000).
// (Modules named by their path from here, so scripts/home.mjs can import this file and read Who'd be first as the page does.)
import { BitviewClientBase } from "../modules/bitview-client/core.js";
import { share } from "../modules/bitcoin-amount/index.js";

const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const get = (/** @type {string} */ path) => /** @type {Promise<any>} */ (client.getJson(`/api/series/${path}`));
/** Several series in one request, each `{ start, data }`, in the order asked (a block index takes an ISO day too: its
 * first block). @param {string[]} ids @param {string} index @param {number | string} start @param {number | string} [end] */
export const bulk = (ids, index, start, end) =>
  /** @type {Promise<{ start: number, data: any[] }[]>} */ (get(`bulk?series=${ids}&index=${index}&start=${start}${end === undefined ? "" : `&end=${end}`}`));

/** Series week by week since 2009, `ids` "date" first. Each week is dated by its first day but holds its last day's
 * values: the last, still running, holds the latest block's, so it's dated by that day (a point read on it says the day
 * it shows). @param {string[]} ids */
const weekly = async (ids) => {
  if (ids[0] !== "date") throw new Error(`exposed: a weekly read starts with "date", not ${ids[0]}`);
  const [got, [day]] = await Promise.all([bulk(ids, "week1", 0), bulk(["date"], "day1", -1)]);
  got[0].data[got[0].data.length - 1] = day.data[0];
  return got;
};

/** Where the series a chart draws download, a row a day, week or block: its Download data link. (With "date" first on a
 * day's or week's index, a block's time first on a block's: the CSV has no index column of its own.)
 * @param {string[]} ids @param {string} index @param {number} start */
const csv = (ids, index, start) => `/api/series/bulk?series=${ids}&index=${index}&start=${start}&format=csv`;

/** The kinds whose output holds the key itself: all their coins are exposed. */
const DESIGN = /** @type {const} */ (["p2pk", "p2tr", "p2ms"]);
/** The hashed kinds, exposed where an earlier spend showed the key. */
const HASHED = /** @type {const} */ (["p2pkh", "p2wpkh", "p2sh", "p2wsh"]);
export const KINDS = /** @type {const} */ ([...DESIGN, ...HASHED]);
/** @typedef {(typeof KINDS)[number]} Kind */
/** Each kind's name as a sentence says it, and its code. */
export const NAMES = /** @type {const} */ ({
  p2pk: ["pay to key", "P2PK"], p2tr: ["Taproot", "P2TR"], p2ms: ["bare multisig", "P2MS"],
  p2pkh: ["key hash", "P2PKH"], p2wpkh: ["SegWit key hash", "P2WPKH"], p2sh: ["script hash", "P2SH"], p2wsh: ["SegWit script hash", "P2WSH"],
});
/** A kind's name as a label (or a sentence's first words) says it. @param {Kind} k */
export const label = (k) => NAMES[k][0].charAt(0).toUpperCase() + NAMES[k][0].slice(1);
/** The series of a kind's exposed coins. @param {Kind} k */
const exposedId = (k) => (DESIGN.includes(/** @type {any} */ (k)) ? `${k}_supply` : `${k}_exposed_address_supply`);

/** Every exposed coin, as served: the exposed addresses' and bare multisig's. With `_share`, its percent of all unspent
 * bitcoin, and `_usd`. */
const TOTAL = "exposed_supply";
/** A served percent as a part of 1, as the page's shares are told. */
const part = (/** @type {Float64Array} */ percents) => percents.map((v) => v / 100);

/** Where every bitcoin's key stands, week by week since 2009 (a day is under a pixel across 17 years, and its noise drew
 * as jitter): the exposed total and its share of all bitcoin, each kind's coins and its exposed part, the coins of
 * scripts of no known kind, and each week's date and supply. Only coins that can be spent: each kind's whole is the
 * UTXO set's (`*_supply`), so the kinds and the unknown add up to circulating supply. */
export async function history() {
  const ids = ["date", "circulating_supply", "unknown_script_supply", TOTAL, `${TOTAL}_share`, ...KINDS.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`)];
  const got = Object.fromEntries((await weekly(ids)).map((g, j) => [ids[j], g.data]));
  // (The weeks before the first block's have no supply: the timeline starts at the first week with any.)
  const all = Math.min(...ids.map((id) => got[id].length)), first = got.circulating_supply.findIndex((/** @type {number | null} */ v) => v > 0);
  if (first < 0) throw new Error("exposed: circulating_supply/week1 has no week with supply");
  /** A column from the first week with supply; a week without a value is 0 (a kind before its first coin), or with
   * `whole` an error: a gap in the total or its share would draw as a week at zero and be marked the low. */
  const n = all - first, col = (/** @type {string} */ id, whole = false) => Float64Array.from({ length: n }, (_, i) => {
    const v = got[id][first + i];
    if (whole && typeof v !== "number") throw new Error(`exposed: ${id}/week1 has no value for the week of ${got.date[first + i]}`);
    return v ?? 0;
  });
  const whole = /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(KINDS.map((k) => [k, col(`${k}_supply`)])));
  const exposed = /** @type {Record<Kind, Float64Array>} */ ({ ...whole, ...Object.fromEntries(HASHED.map((k) => [k, col(`${k}_exposed_address_supply`)])) });
  return {
    date: /** @type {string[]} */ (got.date.slice(first, all)), circulating: col("circulating_supply"), whole, exposed, csv: csv(ids, "week1", 0),
    total: col(TOTAL, true), share: part(col(`${TOTAL}_share`, true)), unknown: col("unknown_script_supply"),
  };
}

/** A series' value at one block. @param {string} id @param {number} height */
export const atBlock = async (id, height) => /** @type {number} */ ((await bulk([id], "height", height, height + 1))[0].data[0]);
/** The groups of years last active, newest first, as indices into the years from 2009 (`last`, the latest year's): this
 * year and the one before (so January, whose new year has almost nothing yet, reads as December did), the four before,
 * back to 2011, then 2009 and 2010. @param {number} last */
export const ageGroups = (last) => [{ from: last - 1, to: last }, { from: last - 5, to: last - 2 }, { from: 2, to: last - 6 }, { from: 0, to: 1 }];
/** Series' values at the latest block, in the order asked. @param {string[]} ids */
const atTip = async (ids) =>
  (await bulk(ids, "height", -1)).map(({ data: [v] }, j) => {
    if (typeof v !== "number") throw new Error(`exposed: ${ids[j]} has no value at the latest block`);
    return v;
  });
/** Height series from block `from` to the latest block all of them reach, as columns; a gap throws.
 * @param {string[]} ids @param {number} from */
const heights = async (ids, from) => {
  const got = await bulk(ids, "height", from), n = Math.min(...got.map((g) => g.data.length));
  return got.map((g, j) => Float64Array.from({ length: n }, (_, i) => {
    const v = g.data[i];
    if (typeof v !== "number") throw new Error(`exposed: ${ids[j]}/height has a gap at ${from + i}`);
    return v;
  }));
};
/** The first block of each of the past `n` days and its ISO day, the oldest first, today so far the last: a window of
 * `n` days starts at the first's, whatever the pace of blocks. With `ids`, each day's values of those day series too,
 * read in the same request. @param {number} n @param {string[]} [ids] */
const dayStarts = async (n, ids = []) => {
  const [{ start, data }, ...more] = await bulk(["first_height", ...ids], "day1", -n);
  if (more.some((g) => g.start !== start)) throw new Error(`exposed: ${ids}/day1 start on other days than first_height (${more.map((g) => g.start)}, ${start})`);
  return data.map((/** @type {number} */ height, i) => ({ height, date: iso(start + i), values: more.map((g) => g.data[i]) }));
};
/** A series' description, as the API serves it. @param {string} id */
export const description = async (id) => /** @type {string} */ ((await get(id)).description);

/** The kinds with an address, so a count of exposed addresses (bare multisig has none). */
export const ADDRESSED = /** @type {const} */ (["p2pk", "p2tr", ...HASHED]);
/** The window every normal is read over: a figure's change across this many days, against the same change on each day
 * of the past year. */
export const MONTH = 30;
/** The days a normal looks back over. */
export const YEAR = 365;

/** Day by day over the past year and a month (so every day of the year has its month before it): each kind's exposed
 * coins and exposed addresses, the exposed total and its share of all bitcoin; and, at the latest block, the exposed
 * total in dollars, the price, and the block's height and time. The last day runs to the latest block. */
export async function year() {
  const ids = ["date", TOTAL, `${TOTAL}_share`, ...DESIGN.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`), ...ADDRESSED.map((k) => `${k}_funded_exposed_address_count`)];
  const tips = [`${TOTAL}_usd`, "price", "timestamp"];
  const [days, tip] = await Promise.all([bulk(ids, "day1", -(YEAR + MONTH + 1)), bulk(tips, "height", -1)]);
  if (days.some((g) => g.start !== days[0].start)) throw new Error(`exposed: the year's series start on different days (${days.map((g) => g.start)})`);
  const got = Object.fromEntries(days.map((g, j) => [ids[j], g.data]));
  const n = Math.min(...ids.map((id) => got[id].length));
  const col = (/** @type {string} */ id) => Float64Array.from({ length: n }, (_, i) => {
    const v = got[id][i];
    if (typeof v !== "number") throw new Error(`exposed: ${id}/day1 has a gap at ${got.date[i]}`);
    return v;
  });
  const exposed = /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(KINDS.map((k) => [k, col(exposedId(k))])));
  /** The latest block's value of the tip's `j`th series. @param {number} j */
  const atTip = (j) => {
    const v = tip[j].data[0];
    if (typeof v !== "number") throw new Error(`exposed: ${tips[j]} has no value at the latest block`);
    return v;
  };
  return {
    /** The first day's `day1` index. */
    start: days[0].start, date: /** @type {string[]} */ (got.date.slice(0, n)), exposed, total: col(TOTAL), share: part(col(`${TOTAL}_share`)),
    addresses: /** @type {Record<(typeof ADDRESSED)[number], Float64Array>} */ (Object.fromEntries(ADDRESSED.map((k) => [k, col(`${k}_funded_exposed_address_count`)]))),
    /** The exposed total at the latest block, in dollars. */
    usd: atTip(0),
    /** Dollars a bitcoin at the latest block. */
    price: atTip(1),
    /** The latest block: its height, and its time in ms. */
    block: { height: tip[0].start, time: atTip(2) * 1000 },
  };
}

/** The exposed total of each day since 2009-01-01, `year()`'s from its first day on. NaN on the days before any block.
 * @param {Awaited<ReturnType<typeof year>>} y */
export async function totals(y) {
  const [{ data }] = await bulk([TOTAL], "day1", 0, y.start);
  if (data.length !== y.start) throw new Error(`exposed: the total has ${data.length} of the ${y.start} days before the year`);
  const all = new Float64Array(y.start + y.total.length);
  data.forEach((v, i) => (all[i] = v ?? NaN));
  all.set(y.total, y.start);
  return { date: Array.from(all, (_, i) => iso(i)), total: all, csv: csv(["date", TOTAL], "day1", 0) };
}

/** Each kind's exposed coins on each of `totals()`'s days, `year()`'s from its first day on. (A request a kind: a
 * series of every day weighs 99,000 of the cap's 320,000 and 16 more a day, so three in one would pass it within two
 * years.) @param {Awaited<ReturnType<typeof year>>} y */
export async function kindDays(y) {
  const before = await Promise.all(KINDS.map(async (k) => /** @type {[Kind, (number | null)[]]} */ ([k, (await bulk([exposedId(k)], "day1", 0, y.start))[0].data])));
  return /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(before.map(([k, data]) => {
    if (data.length !== y.start) throw new Error(`exposed: ${exposedId(k)} has ${data.length} of the ${y.start} days before the year`);
    const all = new Float64Array(y.start + y.total.length);
    data.forEach((v, i) => (all[i] = v ?? NaN)), all.set(y.exposed[k], y.start);
    return [k, all];
  })));
}

const OPENED = new Date().toISOString().slice(0, 10);
/** Whether a day (UTC) was still running when the page read its data: the newest one served is, but from midnight until
 * its first block, when the newest is yesterday, whole. @param {string} iso */
export const running = (iso) => iso === OPENED;

/** A figure's change over `span` days to the last day, against its own past year (`ofYear`). `changes` starts at day
 * `span`, so the series' own dates sliced by `span` date it.
 * @param {Float64Array} series daily, oldest first @param {number} [span] @param {boolean} [partial] */
export const normal = (series, span = MONTH, partial = false) => ofYear(series.subarray(span).map((v, i) => v - series[i]), partial);

/** The last day's change, and the lowest and highest of the year before it; unusual when it's past either. With `partial`
 * the last day is still running (today so far): it can already be a record away from zero, but a move merely small
 * so far is no low, so only a rise past the highest or a fall past the lowest counts.
 * @param {Float64Array} changes daily, oldest first @param {boolean} [partial] */
export function ofYear(changes, partial = false) {
  const last = changes.length - 1;
  if (last < 1) throw new Error(`exposed: a year's range needs 2 days, got ${changes.length}`);
  let low = Infinity, high = -Infinity;
  for (let i = Math.max(0, last - YEAR); i < last; i++) (low = Math.min(low, changes[i])), (high = Math.max(high, changes[i]));
  const now = changes[last];
  return { now, low, high, unusual: partial ? (now > high && now > 0) || (now < low && now < 0) : now < low || now > high, partial, changes };
}

/** The exposed coins of a kind ("" for all kinds) whose address last signed in a year, or was first paid then if it never spent. */
const lastSignedIn = (/** @type {Kind | ""} */ kind, /** @type {string} */ year) => `${kind && `${kind}_`}last_signed_${year}_exposed_address_supply`;
/** The part of all kinds' `lastSignedIn` at addresses that never spent: each in the year it was first paid. */
const neverSpentFrom = (/** @type {string} */ year) => `first_funded_${year}_never_spent_exposed_address_supply`;

/** Splits by year as read, kept by their first id: the never spent are told of all kinds' years, and a kind picked again is read once.
 * @type {Map<string, Promise<{ date: string[], weeks: (number | null)[][], now: number[] }>>} */
const yearReads = new Map();
/** A series a year, each week by week since 2009 and at the latest block. @param {string[]} ids */
const byYear = (ids) => {
  let read = yearReads.get(ids[0]);
  if (!read) {
    read = Promise.all([weekly(["date", ...ids]), atTip(ids)]).then(([weeks, now]) => {
      const n = Math.min(...weeks.map((w) => w.data.length)), [date, ...years] = weeks.map((w) => w.data.slice(0, n));
      return { date, weeks: years, now };
    });
    yearReads.set(ids[0], read);
    read.catch(() => yearReads.delete(ids[0])); // (a failed read is asked again)
  }
  return read;
};
const yearsTo = (/** @type {number} */ last) => Array.from({ length: last - 2008 }, (_, k) => String(2009 + k));

/** The exposed coins of a kind ("" for all kinds) by the calendar year their address last signed, week by week since
 * their first week with coins, and each year's at the latest block. A year only grows while it's this year, then only
 * shrinks (but for dust paid to an idle address): an old year shrinking is a long-idle signer back.
 * @param {number} last the newest day's year @param {Kind | ""} [kind] */
export async function lastSigned(last, kind = "") {
  const years = yearsTo(last), got = await byYear(years.map((y) => lastSignedIn(kind, y)));
  const weekly = got.weeks.map((w) => Float64Array.from(w, (v) => v ?? 0));
  const first = Math.max(0, weekly[0].findIndex((_, i) => weekly.some((w) => w[i] > 0)));
  return { date: got.date.slice(first), weekly: weekly.map((w) => w.subarray(first)), now: got.now };
}

/** All exposed coins in two, those at addresses that never spent and the rest: week by week since the first week with
 * any, and by year at the latest block (`all`, as `lastSigned`). Only pay to key and Taproot hold any never spent: the
 * other kinds are exposed by spending. @param {number} last the newest day's year */
export async function neverSpent(last) {
  const years = yearsTo(last), [never, all] = await Promise.all([byYear(years.map(neverSpentFrom)), byYear(years.map((y) => lastSignedIn("", y)))]);
  const length = Math.min(never.date.length, all.date.length), total = (/** @type {typeof all} */ g) => Float64Array.from({ length }, (_, i) => g.weeks.reduce((s, w) => s + (w[i] ?? 0), 0));
  const whole = total(all), kept = total(never), first = whole.findIndex((v) => v > 0);
  return {
    date: all.date.slice(first, length), never: kept.subarray(first), spent: whole.map((v, i) => v - kept[i]).subarray(first),
    now: { never: never.now, all: all.now },
  };
}

/** What each running total `ids` added each day, from a day read with "date" first and the totals after it, the day
 * before the first one told included: `n` days, their dates, and each total's additions in the order asked.
 * @param {{ data: any[] }[]} got @param {string[]} ids */
const addedByDay = (got, ids) => {
  const n = Math.min(...got.map((g) => g.data.length)) - 1;
  const added = ids.map((id, j) => Float64Array.from({ length: n }, (_, i) => {
    const [a, b] = [got[j + 1].data[i], got[j + 1].data[i + 1]];
    if (typeof a !== "number" || typeof b !== "number") throw new Error(`exposed: ${id}/day1 has a gap at ${got[0].data[i + 1]}`);
    return b - a;
  }));
  return { n, date: /** @type {string[]} */ (got[0].data.slice(1, n + 1)), added };
};

/** The flow of coins newly exposed: each block's coins left at hashed addresses by their first spend. */
const REVEALED = "exposed_address_revealed";

/** What moved the exposed coins each day of the past year, from the running totals (a day is the difference of
 * two days' totals, so the three add up to the day's change in `exposed_address_supply`): coins paid to addresses
 * already exposed, coins newly exposed, coins spent from exposed addresses. The last day is today so far. */
export async function flows() {
  const ids = ["exposed_address_inflow", REVEALED, "exposed_address_outflow"].map((id) => `${id}_cumulative`), REUSED = "output_to_exposed_address_share_1w";
  const got = await bulk(["date", ...ids, REUSED], "day1", -(YEAR + 2));
  const { n, date, added: [inflow, revealed, outflow] } = addedByDay(got, ids);
  return {
    date, inflow, revealed, outflow,
    /** The share of the week's outputs paid to an address already exposed (Taproot's and pay to key's every one), in percent. */
    reused: Float64Array.from({ length: n }, (_, i) => got[4].data[i + 1] ?? NaN),
    csv: csv(["date", ...ids, REUSED], "day1", -(YEAR + 2)),
  };
}

/** The served balance bands, in sats then BTC: a family of series a band, `balance_<band>_<suffix>`. Under 1 BTC is told
 * as one band, its eight bands of sats added, so there are seven tenfold bands: under 1 BTC, 1 to 10, ... 100,000 BTC or more. */
const SATS_BANDS = ["1_to_10", "10_to_100", "100_to_1k", "1k_to_10k", "10k_to_100k", "100k_to_1m", "1m_to_10m", "10m_to_100m"].map((b) => `${b}_sats`);
const BANDS = [...SATS_BANDS, ...["1_to_10", "10_to_100", "100_to_1k", "1k_to_10k", "10k_to_100k", "over_100k"].map((b) => `${b}_btc`)];
const bandIds = (/** @type {string} */ suffix) => BANDS.map((b) => `balance_${b}_${suffix}`);
/** The served bands' values as the seven tenfold bands. @template {number[] | Float64Array} T @param {T[]} bands */
const tenfold = (bands) => {
  const under = Float64Array.from(bands[0]);
  for (const band of bands.slice(1, SATS_BANDS.length)) band.forEach((v, i) => (under[i] += v));
  return [under, ...bands.slice(SATS_BANDS.length).map((band) => Float64Array.from(band))];
};

/** The coins at exposed addresses by what each address holds, week by week since 2009, in the seven tenfold bands, the
 * smallest first. */
export async function sizeWeeks() {
  const got = await weekly(["date", ...bandIds("exposed_address_supply")]);
  const n = Math.min(...got.map((g) => g.data.length));
  return { date: /** @type {string[]} */ (got[0].data.slice(0, n)), bands: tenfold(got.slice(1).map((g) => Array.from({ length: n }, (_, i) => g.data[i] ?? 0))) };
}

/** Every address's coins, the exposed addresses' and how many addresses hold them, in the seven tenfold bands, the
 * smallest first, at the latest block. */
export async function sizeShares() {
  const [all, exposed, addresses] = await Promise.all(["supply", "exposed_address_supply", "address_count"].map((suffix) => atTip(bandIds(suffix))));
  const seven = (/** @type {number[]} */ values) => tenfold(values.map((v) => [v])).map(([v]) => v);
  return { all: seven(all), exposed: seven(exposed), addresses: seven(addresses) };
}

/** The exposed addresses holding 1,000 BTC or more: their coins, band by band. */
const BIG = ["1k_to_10k", "10k_to_100k", "over_100k"].map((b) => `balance_${b}_btc_exposed_address_supply`);

/** Each block of the past 30 days (the days "Is it growing" tells a change over: 1, 7 and 30, today so far the last) and
 * what it did to the exposed total: coins moved out of exposed addresses and the part of them sent to hidden ones, coins
 * paid in, coins newly exposed by a first spend, and the total's own change from the block before; so a window's
 * blocks add up to the total's change over its days. With each block's time, and the first block of each day and
 * the coins at exposed addresses of 1,000 BTC or more as it ended, the day before the window first and today so far last.
 * One request for the blocks: six series over about 4,400 blocks is under the weight cap (nine would be near it). */
export async function blockFlows() {
  const days = await dayStarts(MONTH + 1, BIG);
  const big = Float64Array.from(days, ({ date, values }) => values.reduce((s, v, k) => {
    if (typeof v !== "number") throw new Error(`exposed: ${BIG[k]}/day1 has a gap at ${date}`);
    return s + v;
  }, 0));
  // (From the block before the window: the total's change in its first block.)
  const from = days[1].height - 1, ids = ["timestamp_monotonic", "exposed_address_outflow", "exposed_address_outflow_to_hidden_address", "exposed_address_inflow", REVEALED, TOTAL];
  const cols = await heights(ids, from), [time, out, hidden, inflow, revealed, total] = cols.map((c) => c.subarray(1)), before = cols[5].subarray(0, -1);
  return {
    /** The first block's height. */
    from: from + 1, time, out, hidden, inflow, revealed,
    net: total.map((v, i) => v - before[i]),
    days, big, csv: csv(ids, "height", from),
  };
}

/** The past `days` days' post-quantum transactions (today so far the last) block by block: how many, the bitcoin their
 * inputs spent, the window's blocks, the fewest of them that held half the transactions, and the block with the most:
 * its height, count and time in ms. @param {number} days */
export async function lockBlocks(days) {
  const [first] = await dayStarts(days), [n, value, time] = await heights(["post_quantum_script_tx_count", "post_quantum_script_tx_value", "timestamp"], first.height);
  const total = n.reduce((s, v) => s + v, 0), most = n.toSorted((a, b) => b - a), at = n.indexOf(most[0]);
  let half = 0;
  for (let got = 0; got * 2 < total; half++) got += most[half];
  return { total, btc: value.reduce((s, v) => s + v, 0), blocks: n.length, half, most: { height: first.height + at, count: most[0], time: time[at] * 1000 } };
}

/** What left exposed addresses each year since 2009, this one so far, and the part of it that landed on a hidden key: of
 * all exposed coins, and of pay to key, all of whose coins are exposed. */
export async function landings() {
  const ids = ["exposed_address_outflow", "exposed_address_outflow_to_hidden_address", "p2pk_transfer_volume", "p2pk_exposed_address_outflow_to_hidden_address"].map((id) => `${id}_cumulative`);
  const [date, ...runs] = (await bulk(["date", ...ids], "year1", 0)).map((g) => g.data);
  const [left, hidden, keyLeft, keyHidden] = runs.map((run, k) => Float64Array.from(date, (iso, i) => {
    if (typeof run[i] !== "number") throw new Error(`exposed: ${ids[k]}/year1 has a gap at ${iso}`);
    return run[i] - (i ? run[i - 1] : 0);
  }));
  return { years: date.map((iso) => iso.slice(0, 4)), all: { left, hidden }, key: { left: keyLeft, hidden: keyHidden } };
}

/** The exposed balances' route, also Who'd be first's Download data link (JSON: the route serves no CSV). */
export const BALANCES = "/api/address/exposed-balances";
/** The exposed addresses by balance at the latest block, the who'd-be-first curve's one source: how many and what they
 * hold, and its bins 1/64 of a decade (3.7%) wide, each holding any, smallest first, as columns. */
export const exposedBalances = () =>
  /** @type {Promise<{ count: number, supply: number, bins: Record<"min" | "max" | "count" | "supply", number[]> }>} */ (client.getJson(BALANCES));

/** Every funded address at the latest block, counted by kind, exposed or hidden, the year last active and balance bin:
 * the address breakdown's one source (see breakdown.js). */
export const addressBreakdown = () =>
  /** @type {Promise<{ height: number, date: string, count: number, supply: number, edges: number[], groups: { type: string, exposed: boolean, lastSignedYear: number, count: number, supply: number, bins: { bin: number[], count: number[], supply: number[] } }[] }>} */ (client.getJson("/api/address/breakdown"));

/** The exposed balance curve at the latest block, the one place it's read: for any size, what the addresses holding at
 * least that much hold, as a share of all exposed coins, and how many they are; and what the n biggest hold. Each is
 * [least, most]: exact at a bin's edge, bounds inside it from the bin's sum and count.
 * @param {Awaited<ReturnType<typeof exposedBalances>>} served */
export function exposure({ count: addresses, supply: total, bins: { min, max, count, supply } }) {
  const bins = min.map((lo, i) => ({ lo, hi: max[i], sum: supply[i], count: count[i] }));
  /** At or above `x` BTC. In the bin holding x, the ones under it hold under x each, so the rest hold at least
   * sum − count·x; at most, as many as can reach x do while the others sit at the bottom. And `beyond`: what they hold
   * past x each, all told, at the least, so a one-time cost under it surely pays. A bin holds at least its sum − count·x
   * past x (all of it held evenly), exactly that when all of it is above x. @param {number} x */
  const at = (x) => {
    let lo = 0, hi = 0, nLo = 0, nHi = 0, beyond = 0;
    for (const b of bins) {
      beyond += Math.max(0, b.sum - b.count * x);
      if (b.lo >= x) { lo += b.sum; hi += b.sum; nLo += b.count; nHi += b.count; continue; }
      if (b.hi <= x) continue;
      const most = Math.min(b.count, Math.floor((b.sum - b.count * b.lo) / (x - b.lo)));
      lo += Math.max(0, b.sum - b.count * x);
      hi += Math.min(b.sum - (b.count - most) * b.lo, most * b.hi);
      nLo += Math.max(0, Math.ceil((b.sum - b.count * x) / (b.hi - x)));
      nHi += most;
    }
    return { share: [lo / total, hi / total], keys: [nLo, nHi], beyond };
  };
  /** The `n` biggest addresses. In the bin where they stop, its k biggest hold at least their even part and at most
   * all but what the rest need to sit at its bottom. @param {number} n */
  const top = (n) => {
    let lo = 0, hi = 0;
    for (const b of bins.toReversed()) {
      if (n <= 0) break;
      const k = Math.min(n, b.count);
      lo += (b.sum * k) / b.count, hi += Math.min(b.sum - (b.count - k) * b.lo, k * b.hi), n -= k;
    }
    return [lo / total, Math.min(hi, total) / total];
  };
  return { at, top, total, addresses };
}

/** How few of the largest exposed addresses hold half the exposed addresses' bitcoin, at the latest block. At most that
 * many: in the balance bin the half falls in, the server counts the addresses at the bin's average, and its largest
 * hold more than that. */
export const halfAddresses = async () => (await atTip(["exposed_address_supply_half_address_count"]))[0];

/** What one SHA-256d hash costs in dollars, from mining's latest whole day (hash price: dollars a petahash a second for
 * a day), what a what-if's key is priced from. */
export async function hashCost() {
  const [hash] = await bulk(["hash_price"], "day1", -2), perDay = hash.data[0];
  if (typeof perDay !== "number") throw new Error("exposed: hash_price has no value");
  return perDay / 1e15 / 86400;
}

/** What a running total added on each day of the past year, today so far the last. @param {string} id */
const yearByDay = async (id) => {
  const { date, added: [added] } = addedByDay(await bulk(["date", id], "day1", -(YEAR + 1)), [id]);
  return { date, added };
};
/** Each day of the past year, BTC sent from addresses whose key was hidden till that spend, from its running total. */
export async function hiddenSpent() {
  const { date, added } = await yearByDay("hidden_address_outflow_cumulative");
  return { date, hidden: added };
}

/** The blocks the Satoshi section draws, from the genesis block: to mid 2010, past the list's last block (49,973). */
const PATTERN_BLOCKS = 60_000;
/** The early-mining pattern. Each block drawn: the counter its miner left in its first transaction
 * (`coinbase_extra_nonce`) and whether it's on the published list of the pattern's blocks (`is_patoshi`). Then the
 * list's blocks, the bitcoin their rewards hold unspent, have ever moved and moved over the past year, in BTC, and what
 * moved on each of that year's days. */
export async function pattern() {
  const N = PATTERN_BLOCKS, PART = N / 4, at = (/** @type {number} */ h) => `exposed: the pattern's blocks have a gap at ${h}`;
  const [[flags, times], parts, [unspent, moved], { date, added }, [days, spent]] = await Promise.all([
    bulk(["is_patoshi", "timestamp"], "height", 0, N),
    Promise.all([0, 1, 2, 3].map((i) => bulk(["coinbase_extra_nonce"], "height", i * PART, (i + 1) * PART))),
    atTip(["patoshi_supply", "patoshi_outflow_cumulative"]),
    yearByDay("patoshi_outflow_cumulative"),
    bulk(["date", "patoshi_outflow_cumulative"], "day1", 0),
  ]);
  /** The last day anything of the pattern's moved, or null if nothing ever has. */
  const last = spent.data.findLastIndex((v, i) => v > (spent.data[i - 1] ?? 0));
  const counts = parts.flatMap(([g]) => g.data);
  for (let h = 0; h < N; h++) if (typeof counts[h] !== "number" || typeof flags.data[h] !== "boolean" || typeof times.data[h] !== "number") throw new Error(at(h));
  const counter = Float64Array.from(counts), listed = Uint8Array.from(flags.data, Number);
  /** The list's block with the highest counter in the first sixth of the blocks: the top of an early line. */
  const early = listed.subarray(0, N / 6).reduce((top, on, h) => (on && (top < 0 || counter[h] > counter[top]) ? h : top), -1);
  if (early < 0) throw new Error("exposed: no block of the pattern's list among the early ones");
  return {
    counter, listed, early, blocks: listed.reduce((n, on) => n + on, 0), unspent, moved, lastMoved: last < 0 ? null : /** @type {string} */ (days.data[last]),
    /** The day a block was mined, as an ISO day. @param {number} h */
    date: (h) => new Date(times.data[h] * 1000).toISOString().slice(0, 10),
    days: { date, btc: added },
  };
}

/** Post-quantum locks day by day since the first transaction that made or opened one, from the running totals: the
 * locks made (bare ones: a lock wrapped in a script hash is only a hash until it's opened), and the transactions that
 * only opened one. Those are the day's transactions less its locks made, since a transaction that makes none opens one:
 * at least that many, as one may make several. */
export async function locks() {
  const ids = ["post_quantum_script_tx_count_cumulative", "post_quantum_script_output_count_cumulative"];
  const runs = await bulk(ids, "day1", 0), first = runs[0].data.findIndex((v) => (v ?? 0) > 0);
  if (first < 0) throw new Error(`exposed: ${ids[0]}/day1 has no transaction`);
  const n = Math.min(...runs.map((r) => r.data.length)) - first;
  const total = (/** @type {number} */ j) => Float64Array.from({ length: n }, (_, i) => {
    const v = runs[j].data[first + i];
    if (typeof v !== "number") throw new Error(`exposed: ${ids[j]}/day1 has a gap at ${iso(runs[j].start + first + i)}`);
    return v;
  });
  const day = (/** @type {Float64Array} */ t) => t.map((v, i) => v - (i ? t[i - 1] : 0));
  const txs = total(0), made = day(total(1));
  return { date: Array.from(txs, (_, i) => iso(runs[0].start + first + i)), total: txs, made, opened: day(txs).map((v, i) => Math.max(0, v - made[i])) };
}

/** The two oldest cohorts, as served: a coin counts in the year it last moved (every output created then, change
 * included), so when one wakes it leaves for good. Nearly every coin of 2009 and 2010 was a block reward paid to a key,
 * and they wake on a handful of days a year, so each wake is news; from 2011 on coins move most days, in small amounts. */
const YEARS = /** @type {const} */ (["2009", "2010"]);
/** The coins of 2009 and 2010 moved among themselves until the end of 2010; from 2012 on, whatever leaves either is an
 * old coin waking. `day1` counts days from 2009-01-01. */
const FROM = (Date.parse("2012-01-01") - Date.parse("2009-01-01")) / 864e5;
/** The ISO day of `day1` index `i`. @param {number} i */
const iso = (i) => new Date(Date.parse("2009-01-01") + i * 864e5).toISOString().slice(0, 10);

/** Per day since 1 Jan 2012 (the last day so far): what woke from each year and what pay to key's spent outputs held;
 * how many outputs those were over the past 30 days; each year's coins left now. */
export async function days() {
  const totals = [...YEARS.map((y) => `vintage_${y}_transfer_volume_cumulative`), "p2pk_transfer_volume_cumulative"];
  const counts = ["p2pk_spent_utxo_count_cumulative", ...YEARS.map((y) => `vintage_${y}_spent_utxo_count_cumulative`)];
  const live = YEARS.map((y) => `vintage_${y}_supply`);
  // (A running total from the day before the first, so each day is a difference.)
  const [now, recent, ...runs] = await Promise.all([bulk(live, "height", -1), bulk(counts, "day1", -31), ...totals.map((id) => get(`${id}/day1?start=${FROM - 1}`))]);
  const n = Math.min(...runs.map((/** @type {{ data: any[] }} */ r) => r.data.length)) - 1;
  if (n < 1) throw new Error(`exposed: ${totals[0]}/day1 has no day from 2012`);
  /** Each day's part of a running total, in whole sats: the totals run to ~3e7 BTC (pay to key), so their differences carry
   * ~4e-9 float noise, and rounding makes equal days compare equal. A gap would read as a false wake, so it fails instead. */
  const step = (/** @type {{ start: number, data: any[] }} */ run, /** @type {string} */ id, /** @type {number} */ length) =>
    Float64Array.from({ length }, (_, i) => {
      const [a, b] = [run.data[i], run.data[i + 1]];
      if (typeof a !== "number" || typeof b !== "number") throw new Error(`exposed: ${id}/day1 has a gap at ${iso(run.start + i)} or the day after`);
      return Math.round((b - a) * 1e8) / 1e8;
    });
  const at = (/** @type {string} */ id) => /** @type {number} */ (now[live.indexOf(id)].data[0] ?? 0);
  const first = runs[0].start + 1, r = recent[0].data.length - 1, from = recent[0].start + 1 - first;
  if (from + r !== n) throw new Error(`exposed: ${counts[0]}/day1 ends on ${iso(recent[0].start + r)}, ${totals[0]} on ${iso(first + n - 1)}`);
  return {
    date: Array.from({ length: n }, (_, i) => iso(first + i)),
    years: YEARS.map((y, k) => ({ year: y, woke: step(runs[k], totals[k], n), left: at(`vintage_${y}_supply`) })),
    key: { spent: step(runs[2], totals[2], n) },
    /** Spent outputs over the past 30 days, from day `from` of `date` to its end: pay to key, 2009, 2010. */
    from, recent: recent.map((g, j) => step(g, counts[j], r)),
  };
}

/** What tells the old coins a block woke: its time, then each year's bitcoin and outputs spent. */
const WOKEN = ["timestamp", ...YEARS.flatMap((y) => [`vintage_${y}_transfer_volume`, `vintage_${y}_spent_utxo_count`])];
/** Block `i` of those series as read: its height, its time in ms, each year's bitcoin and the outputs spent.
 * @param {{ start: number, data: any[] }[]} got @param {number} i */
const wokenAt = (got, i) => ({ height: got[0].start + i, time: got[0].data[i] * 1000, btc: [got[1].data[i] ?? 0, got[3].data[i] ?? 0], outputs: (got[2].data[i] ?? 0) + (got[4].data[i] ?? 0) });

/** The past `days` days of blocks, today so far the last, from `start` to the latest, `end`: those that spent coins
 * last moved in 2009 or 2010 or held a pay-to-key transaction, newest first: height, time, each year's bitcoin, the
 * outputs spent and the pay-to-key transactions it holds, with how many there are through it; and each day's first block.
 * (Read beside the days, not after them, as the first paint waits on it: the latest blocks at a quarter over 144 a day,
 * cut at the window's first.) @param {number} days */
export async function blocks(days) {
  const ids = [...WOKEN, "p2pk_tx_count", "p2pk_tx_count_cumulative"];
  const [starts, got] = await Promise.all([dayStarts(days), bulk(ids, "height", -Math.ceil(days * 144 * 1.25))]), col = (/** @type {number} */ j) => got[j].data;
  const start = starts[0].height, skip = start - got[0].start;
  if (skip < 0) throw new Error(`exposed: the past ${days} days start at block ${start}, before the ${col(0).length} blocks read`);
  const rows = [];
  for (let i = col(0).length - 1; i >= skip; i--) {
    const row = wokenAt(got, i), keys = col(5)[i] ?? 0;
    if (row.btc[0] + row.btc[1] > 0 || keys > 0) rows.push({ ...row, keys, keysEnd: /** @type {number} */ (col(6)[i]) });
  }
  return { start, end: got[0].start + col(0).length - 1, rows, days: starts };
}
/** Outputs locked by a script built to a post-quantum scheme: the bitcoin they hold, how many still hold coins, how
 * many were made. */
export async function locked() {
  const ids = ["post_quantum_script_supply", "post_quantum_script_utxo_count", "post_quantum_script_output_count_cumulative"];
  const now = await bulk(ids, "height", -1);
  return { btc: /** @type {number} */ (now[0].data[0]), unspent: /** @type {number} */ (now[1].data[0]), made: /** @type {number} */ (now[2].data[0]) };
}

/** The transactions of a kind numbered in `range` from the oldest, newest first, and the oldest's number: how many come
 * before it. @param {string} kind @param {string} range */
const ofKind = async (kind, range) => {
  const { start, txs } = /** @type {{ start: number, txs: any[] }} */ (await client.getJson(`/api/txs/kind/${kind}?${range}`));
  return { txs: txs.reverse(), left: start };
};

/** The transactions of a kind, newest first, a page a call: the next `n`, 25 at most, and how many are `left` after them.
 * They're numbered from the oldest, so a block landing between two calls only adds higher numbers, and a call that fails
 * leaves its page to the next. @param {string} kind */
export function latest(kind) {
  /** @type {number | undefined} */
  let under;
  return async (/** @type {number} */ n) => {
    const page = await ofKind(kind, under === undefined ? `start=${-n}` : `start=${Math.max(0, under - n)}&end=${under}`);
    under = page.left;
    return page;
  };
}

/** A block's latest `n` pay-to-key transactions, newest first. A server that hasn't the block yet answers fewer.
 * @param {{ height: number, keys: number, keysEnd: number }} block @param {number} n */
export async function inBlock({ height, keys, keysEnd }, n) {
  const want = Math.min(keys, n), { txs } = await ofKind("p2pk", `start=${keysEnd - want}&end=${keysEnd}`);
  if (txs.length !== want) throw new Error(`exposed: ${txs.length} of block ${height}'s ${want} pay-to-key transactions came`);
  return txs;
}

/** A transaction's outputs of `type`, and the outputs of `type` its inputs spent, in sats.
 * @param {any} tx @param {string} type */
export const moved = (tx, type) => ({
  made: tx.vout.reduce((/** @type {number} */ s, /** @type {any} */ o) => s + (o.scriptpubkeyType === type ? o.value : 0), 0),
  spent: tx.vin.reduce((/** @type {number} */ s, /** @type {any} */ i) => s + (i.prevout?.scriptpubkeyType === type ? i.prevout.value : 0), 0),
});

/** The week `days` days before `today` (an ISO day), as an index into `dates`; it throws if none. A week is dated by its
 * Monday and holds its Sunday's value (the latest, today's), so this is the latest week whose value is of that day or
 * before. @param {string[]} dates @param {string} today @param {number} days */
export const weekAgo = (dates, today, days) => {
  const monday = Date.parse(today) - (days + 6) * 864e5;
  let i = dates.length - 1;
  while (i >= 0 && Date.parse(dates[i]) > monday) i--;
  if (i < 0) throw new Error(`exposed: no week ends ${days} days or more before ${today}`);
  return i;
};

/** The latest day before `i` whose value reached `v`: at least `v`, or with `low`, at most `v`; -1 if none.
 * @param {Float64Array} days @param {number} i @param {number} v @param {boolean} [low] */
export const lastReached = (days, i, v, low = false) => {
  for (let j = i - 1; j >= 0; j--) if (low ? days[j] <= v : days[j] >= v) return j;
  return -1;
};

export const btc = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dust = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 2 });
/** Bitcoin whole from 1 up, two significant digits below it, so dust never reads "0". */
export const amount = (/** @type {number} */ v) => (v >= 1 ? btc : dust).format(v);
export const outputs = (/** @type {number} */ n) => `${btc.format(n)} output${n === 1 ? "" : "s"}`;
const mega = (/** @type {number} */ v, /** @type {number} */ more) => `${(v / 1e6).toFixed(2 + more)}M`;
export const millions = (/** @type {number} */ v) => mega(v, 0);
/** A share (0.0123) as words say it: 1.2%. */
export const percent = (/** @type {number} */ v) => share(v, v, 1);
/** Amounts one way down a column or in words: 465, 9.8K, 181K, 2.21M; from 1,000 up, `more` digits finer.
 * @param {number} v @param {number} more */
export const shortBy = (v, more) => (v < 1e3 ? btc.format(v) : v < 1e6 ? `${(v / 1e3).toFixed((v < 1e4 ? 1 : 0) + more)}K` : mega(v, more));
/** (One argument only: a chart takes it as a format and calls it with a scale's step too.) */
export const short = (/** @type {number} */ v) => shortBy(v, 0);
/** A change with its sign, a true minus: +9,380, −13,200. @param {number} v @param {(v: number) => string} [f] */
export const signed = (v, f = btc.format) => {
  const size = f(Math.abs(v));
  return `${/[1-9]/.test(size) ? (v > 0 ? "+" : "−") : ""}${size}`; // (none on one that rounds to 0)
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** An ISO day as "27 Nov". */
export const dayMonth = (/** @type {string} */ iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
/** An ISO day as "27 Nov 2026". */
export const dated = (/** @type {string} */ iso) => `${dayMonth(iso)} ${iso.slice(0, 4)}`;
/** A weekly point's name: "Week of" its first day, or, for the week still running (dated by its latest day), that day "so far".
 * @param {string} iso @param {(iso: string) => string} [say] */
export const weekOf = (iso, say = dated) => (running(iso) ? `${say(iso)}, so far` : `Week of ${say(iso)}`);
