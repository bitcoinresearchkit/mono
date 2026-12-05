// @ts-check
// What Exposed reads: where every bitcoin's key stands week by week since 2009, each kind today, and how the coins
// unmoved since early on wake. Every number is a served series; sums, differences and rankings over them are the page's
// own composition.
import { BitviewClientBase } from "/modules/bitview-client/core.js";

const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const ask = (/** @type {string} */ path) => /** @type {Promise<any>} */ (client.getJson(`/api/series/${path}`));
/** Several series in one request, each `{ start, data }`, in the order asked. @param {string[]} ids @param {string} index @param {number} start */
const bulk = (ids, index, start) => /** @type {Promise<{ start: number, data: any[] }[]>} */ (client.getJson(`/api/series/bulk?series=${ids}&index=${index}&start=${start}`));

/** The latest block served, to wake the page when a new one lands. */
const tip = async () => (await ask("timestamp/height?start=-1")).end - 1;

/** Calls `fn` with each new tip, checked every 15 s while the page is visible. @param {(tip: number) => void} fn @param {number} from */
export function watch(fn, from) {
  let last = from;
  const check = async () => {
    if (document.hidden) return;
    const now = await tip().catch(() => last);
    if (now > last) (last = now), fn(now);
  };
  setInterval(check, 15000);
  document.addEventListener("visibilitychange", check);
}

/** The bands, foot to top: what stays hidden (the water) under the waterline, then above it the hashed addresses an
 * earlier spend opened, then the outputs that hold the key themselves; each band's kinds in the table below. */
export const BANDS = /** @type {const} */ (["unknown", "hidden", "spent", "output"]);
/** The kinds whose output holds the key itself: all their coins are exposed. */
export const DESIGN = /** @type {const} */ (["p2pk", "p2tr", "p2ms"]);
/** The hashed kinds, exposed where an earlier spend showed the key. */
export const HASHED = /** @type {const} */ (["p2pkh", "p2wpkh", "p2sh", "p2wsh"]);
export const KINDS = /** @type {const} */ ([...DESIGN, ...HASHED]);
/** @typedef {(typeof KINDS)[number]} Kind */

/** Where every bitcoin's key stands, week by week since 2009 (a day is under a pixel across 17 years, and its noise drew
 * as jitter): each band's amount, each kind's coins and its exposed part, and each week's date and supply. Only coins
 * that can be spent: each kind's whole is the UTXO set's (`*_supply`; pay to key's leaves out the genesis block's 50 BTC
 * that `p2pk_exposed_address_supply` counts), so the bands add up to circulating supply. */
export async function history() {
  const ids = ["date", "circulating_supply", "unknown_script_supply", ...KINDS.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`)];
  const got = Object.fromEntries((await bulk(ids, "week1", 0)).map((g, j) => [ids[j], g.data]));
  // (Days before the first block's have no supply: the timeline starts at the first day with any.)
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

/** The buckets in week `i`, as sums of its bands. @param {Awaited<ReturnType<typeof history>>} h @param {number} i */
export const buckets = (h, i) => {
  const b = h.bands;
  return { output: b.output[i], spent: b.spent[i], exposed: b.output[i] + b.spent[i], hidden: b.hidden[i], unknown: b.unknown[i], all: h.circulating[i] };
};

/** At the latest block: the exposed coins in dollars and the addresses holding them, each kind's outputs and its
 * addresses with the key on the chain (bare multisig has no addresses), and that block. */
export async function today() {
  const named = KINDS.filter((k) => k !== "p2ms");
  const ids = ["exposed_address_supply_usd", "funded_exposed_address_count", ...KINDS.map((k) => `${k}_utxo_count`), ...named.map((k) => `${k}_funded_exposed_address_count`)];
  const got = await bulk(ids, "height", -1), at = (/** @type {string} */ id) => /** @type {number} */ (got[ids.indexOf(id)].data[0]);
  return {
    tip: got[0].start, usd: at(ids[0]), addresses: at(ids[1]),
    outputs: /** @type {Record<Kind, number>} */ (Object.fromEntries(KINDS.map((k) => [k, at(`${k}_utxo_count`)]))),
    named: /** @type {Partial<Record<Kind, number>>} */ (Object.fromEntries(named.map((k) => [k, at(`${k}_funded_exposed_address_count`)]))),
  };
}

/** The coins unmoved since early on, each cohort in the served lead's terms: a coin counts in the year it last moved
 * (every output created then, change included), so when old coins wake they leave, and what's left only falls. 2009 and
 * 2010 move on a handful of days a year (2 and 20 in the year to 4 Dec 2026), so each move there is news; coins from 2011
 * on move most days, in small amounts (2011: 328 days, a median of 2 BTC), so they count in the first epoch's total. */
export const AGES = /** @type {const} */ ([
  { id: "vintage_2009", name: "2009", said: "last moved in 2009" },
  { id: "vintage_2010", name: "2010", said: "in 2010" },
  { id: "halving_epoch_0", name: "Before the first halving", said: "before the first halving" },
]);
/** The windows each cohort's movement is summed over, as served. */
export const WINDOWS = /** @type {const} */ ([["24h", "24 hours"], ["1w", "7 days"], ["1m", "30 days"], ["1y", "A year"]]);
/** Before the first halving the first epoch's coins also moved among themselves; from its day on, whatever leaves a
 * cohort here is an old coin waking. `day1` counts days from 2009-01-01. */
const HALVING_DAY = (Date.parse("2012-11-28") - Date.parse("2009-01-01")) / 864e5;

/** Each cohort's coins left and what left it over each window, then day by day since the first halving the bitcoin and
 * outputs that left it (each a difference of a served running total). */
export async function movement() {
  const ids = AGES.flatMap((a) => [`${a.id}_supply`, ...WINDOWS.flatMap(([w]) => [`${a.id}_transfer_volume_sum_${w}`, `${a.id}_spent_utxo_count_sum_${w}`])]);
  const totals = AGES.flatMap((a) => [`${a.id}_transfer_volume_cumulative`, `${a.id}_spent_utxo_count_cumulative`]);
  // (The running totals one request each: together they pass the bulk read's weight cap.)
  const [now, ...daily] = await Promise.all([bulk(ids, "height", -1), ...["date", ...totals].map((id) => ask(`${id}/day1?start=${HALVING_DAY}`))]);
  const at = (/** @type {string} */ id) => /** @type {number} */ (now[ids.indexOf(id)].data[0] ?? 0);
  const n = Math.min(...daily.map((/** @type {{ data: any[] }} */ d) => d.data.length)) - 1;
  if (n < 1) throw new Error("exposed: no days after the first halving in vintage_2009_transfer_volume_cumulative/day1");
  const step = (/** @type {number} */ j) => Float64Array.from({ length: n }, (_, i) => (daily[j].data[i + 1] ?? 0) - (daily[j].data[i] ?? 0));
  const date = /** @type {string[]} */ (daily[0].data.slice(1, n + 1));
  const ages = AGES.map((a, k) => ({
    ...a, left: at(`${a.id}_supply`), moved: step(1 + 2 * k), spent: step(2 + 2 * k),
    windows: WINDOWS.map(([w]) => ({ btc: at(`${a.id}_transfer_volume_sum_${w}`), outputs: at(`${a.id}_spent_utxo_count_sum_${w}`) })),
  }));
  // The days summed into weeks from Monday, as the served week index counts them: a day's bar is under 2 px across a year.
  /** @type {number[]} */
  const starts = [];
  date.forEach((iso, i) => (i === 0 || new Date(`${iso}T00:00Z`).getUTCDay() === 1) && starts.push(i));
  const weekly = (/** @type {Float64Array} */ days) => Float64Array.from(starts, (from, w) => days.subarray(from, starts[w + 1] ?? n).reduce((s, v) => s + v, 0));
  return { date, ages, weeks: { date: starts.map((i) => date[i]), ages: ages.map((a) => ({ moved: weekly(a.moved), spent: weekly(a.spent) })) } };
}

export const btc = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const pct = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** Counts and amounts at three figures: 1.71M, 207K, 67.5. */
export const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
export const millions = (/** @type {number} */ v) => `${(v / 1e6).toFixed(2)}M`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** An ISO day as "27 Nov 2026". */
export const dated = (/** @type {string} */ iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
