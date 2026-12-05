// @ts-check
// What Exposed reads: where every bitcoin's key stands week by week since 2009, and the oldest coins (the ones last
// moved in 2009 and in 2010) and pay to key day by day since 2012 and block by block. Every
// number is a served series; sums, differences, rankings and comparisons over them are the page's own composition.
//
// Requests, each under the bulk read's weight cap (320,000): the weekly history (about 105,000); the three running
// totals since 2012, one each (about 87,000 each: a running total weighs 16 a day, so in one request they'd pass the cap
// within about three years); the past 31 days' spent outputs (1,500); the latest block's supplies (under 100); the past
// 4,032 blocks (161,000).
import { BitviewClientBase } from "/modules/bitview-client/core.js";

const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const get = (/** @type {string} */ path) => /** @type {Promise<any>} */ (client.getJson(`/api/series/${path}`));
/** Several series in one request, each `{ start, data }`, in the order asked. @param {string[]} ids @param {string} index @param {number} start */
const bulk = (ids, index, start) => /** @type {Promise<{ start: number, data: any[] }[]>} */ (get(`bulk?series=${ids}&index=${index}&start=${start}`));

/** The kinds whose output holds the key itself: all their coins are exposed. */
export const DESIGN = /** @type {const} */ (["p2pk", "p2tr", "p2ms"]);
/** The hashed kinds, exposed where an earlier spend showed the key. */
const HASHED = /** @type {const} */ (["p2pkh", "p2wpkh", "p2sh", "p2wsh"]);
export const KINDS = /** @type {const} */ ([...DESIGN, ...HASHED]);
/** @typedef {(typeof KINDS)[number]} Kind */

/** Where every bitcoin's key stands, week by week since 2009 (a day is under a pixel across 17 years, and its noise drew
 * as jitter): each band's amount, each kind's coins and its exposed part, and each week's date and supply. Only coins
 * that can be spent: each kind's whole is the UTXO set's (`*_supply`; pay to key's leaves out the genesis block's 50 BTC
 * that `p2pk_exposed_address_supply` counts), so the bands add up to circulating supply. */
export async function history() {
  const ids = ["date", "circulating_supply", "unknown_script_supply", ...KINDS.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`)];
  const got = Object.fromEntries((await bulk(ids, "week1", 0)).map((g, j) => [ids[j], g.data]));
  // (The weeks before the first block's have no supply: the timeline starts at the first week with any.)
  const all = Math.min(...ids.map((id) => got[id].length)), first = got.circulating_supply.findIndex((/** @type {number | null} */ v) => v > 0);
  if (first < 0) throw new Error("exposed: circulating_supply/week1 has no week with supply");
  const n = all - first, col = (/** @type {string} */ id) => Float64Array.from({ length: n }, (_, i) => got[id][first + i] ?? 0);
  const whole = /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(KINDS.map((k) => [k, col(`${k}_supply`)])));
  const exposed = /** @type {Record<Kind, Float64Array>} */ ({ ...whole, ...Object.fromEntries(HASHED.map((k) => [k, col(`${k}_exposed_address_supply`)])) });
  const sum = (/** @type {readonly Kind[]} */ kinds, /** @type {(k: Kind, i: number) => number} */ f) => Float64Array.from({ length: n }, (_, i) => kinds.reduce((s, k) => s + f(k, i), 0));
  return {
    date: /** @type {string[]} */ (got.date.slice(first, all)), circulating: col("circulating_supply"), whole, exposed,
    bands: {
      output: sum(DESIGN, (k, i) => whole[k][i]), spent: sum(HASHED, (k, i) => exposed[k][i]),
      hidden: sum(HASHED, (k, i) => whole[k][i] - exposed[k][i]), unknown: col("unknown_script_supply"),
    },
  };
}

/** The two oldest cohorts, as served: a coin counts in the year it last moved (every output created then, change
 * included), so when one wakes it leaves for good. Nearly every coin of 2009 and 2010 was a block reward paid to a key,
 * and they wake on a handful of days a year, so each wake is news; from 2011 on coins move most days, in small amounts. */
const YEARS = /** @type {const} */ (["2009", "2010"]);
/** The coins of 2009 and 2010 moved among themselves until the end of 2010; from 2012 on, whatever leaves either is an
 * old coin waking. `day1` counts days from 2009-01-01. */
const FROM = (Date.parse("2012-01-01") - Date.parse("2009-01-01")) / 864e5;
/** The block list's window: four weeks of blocks. */
const BLOCKS = 4032;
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

/** The blocks of the past four weeks that spent coins last moved in 2009 or 2010, newest first: height, time, each
 * year's bitcoin, and the outputs spent. */
export async function blocks() {
  const ids = ["timestamp", ...YEARS.flatMap((y) => [`vintage_${y}_transfer_volume`, `vintage_${y}_spent_utxo_count`])];
  const got = await bulk(ids, "height", -BLOCKS), col = (/** @type {number} */ j) => got[j].data;
  const rows = [];
  for (let i = col(0).length - 1; i >= 0; i--) {
    const btc = [col(1)[i] ?? 0, col(3)[i] ?? 0];
    if (btc[0] + btc[1] > 0) rows.push({ height: got[0].start + i, time: col(0)[i] * 1000, btc, outputs: (col(2)[i] ?? 0) + (col(4)[i] ?? 0) });
  }
  return rows;
}

/** The latest day before `i` whose value reached `v`, or -1. @param {Float64Array} days @param {number} i @param {number} v */
export const lastAtLeast = (days, i, v) => {
  for (let j = i - 1; j >= 0; j--) if (days[j] >= v) return j;
  return -1;
};

export const btc = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dust = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 2 });
/** Bitcoin whole from 1 up, two significant digits below it, so dust never reads "0". */
export const amount = (/** @type {number} */ v) => (v >= 1 ? btc : dust).format(v);
export const outputs = (/** @type {number} */ n) => `${btc.format(n)} output${n === 1 ? "" : "s"}`;
export const pct = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const millions = (/** @type {number} */ v) => `${(v / 1e6).toFixed(2)}M`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** An ISO day as "27 Nov". */
export const dayMonth = (/** @type {string} */ iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
/** An ISO day as "27 Nov 2026". */
export const dated = (/** @type {string} */ iso) => `${dayMonth(iso)} ${iso.slice(0, 4)}`;
