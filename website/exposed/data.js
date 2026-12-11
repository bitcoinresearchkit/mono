// @ts-check
// What Exposed reads: where every bitcoin's key stands week by week since 2009, and the oldest coins (the ones last
// moved in 2009 and in 2010) and pay to key day by day since 2012 and block by block. Every
// number is a served series; sums, differences, rankings and comparisons over them are the page's own composition.
//
// Requests, each under the bulk read's weight cap (320,000): the weekly history (about 115,000); the three running
// totals since 2012, one each (about 87,000 each: a running total weighs 16 a day, so in one request they'd pass the cap
// within about three years); the past 31 days' spent outputs (1,500); the latest block's supplies (under 100); the past
// 4,032 blocks (210,000), then one read for each block shown with a pay-to-key transaction; one per page of the
// post-quantum transactions; the past 396 days per kind (about 70,000) beside the dollars at the latest block; post-quantum transactions' and locks' running totals since 2009
// (about 64,000); then, read after the rest is drawn: the latest block's time, the exposed total of every day before those 396 (about 100,000), the years last signed weekly since 2009 (about 160,000 a kind, as
// much for the never spent) and at the latest block, the three flows' running totals for the past year (about 18,000), the balance bands at the latest block, what left by year (about 1,200); and at the first touch of the
// change chart, each kind's exposed coins of those earlier days (two reads, about 250,000 each). Who'd be first reads the
// balance bands with the price and hash price at the latest block; on-spend the past year's two running totals (about
// 6,000); the sizes since 2009, the bands weekly (about 13,000), only when that switch asks.
import { BitviewClientBase } from "/modules/bitview-client/core.js";

const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const get = (/** @type {string} */ path) => /** @type {Promise<any>} */ (client.getJson(`/api/series/${path}`));
/** Several series in one request, each `{ start, data }`, in the order asked.
 * @param {string[]} ids @param {string} index @param {number} start @param {number} [end] */
const bulk = (ids, index, start, end) =>
  /** @type {Promise<{ start: number, data: any[] }[]>} */ (get(`bulk?series=${ids}&index=${index}&start=${start}${end === undefined ? "" : `&end=${end}`}`));

/** The kinds whose output holds the key itself: all their coins are exposed. */
export const DESIGN = /** @type {const} */ (["p2pk", "p2tr", "p2ms"]);
/** The hashed kinds, exposed where an earlier spend showed the key. */
const HASHED = /** @type {const} */ (["p2pkh", "p2wpkh", "p2sh", "p2wsh"]);
export const KINDS = /** @type {const} */ ([...DESIGN, ...HASHED]);
/** @typedef {(typeof KINDS)[number]} Kind */
/** The series of a kind's exposed coins. @param {Kind} k */
const exposedId = (k) => (DESIGN.includes(/** @type {any} */ (k)) ? `${k}_supply` : `${k}_exposed_address_supply`);

/** Where every bitcoin's key stands, week by week since 2009 (a day is under a pixel across 17 years, and its noise drew
 * as jitter): each band's amount, each kind's coins and its exposed part, and each week's date and supply. Only coins
 * that can be spent, up to the block at `height`: each kind's whole is the UTXO set's (`*_supply`; pay to key's leaves out the genesis block's 50 BTC
 * that `p2pk_exposed_address_supply` counts), so the bands add up to circulating supply. */
export async function history() {
  const ids = ["date", "circulating_supply", "block_count_cumulative", "unknown_script_supply", ...KINDS.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`)];
  const got = Object.fromEntries((await bulk(ids, "week1", 0)).map((g, j) => [ids[j], g.data]));
  // (The weeks before the first block's have no supply: the timeline starts at the first week with any.)
  const all = Math.min(...ids.map((id) => got[id].length)), first = got.circulating_supply.findIndex((/** @type {number | null} */ v) => v > 0);
  if (first < 0) throw new Error("exposed: circulating_supply/week1 has no week with supply");
  const n = all - first, col = (/** @type {string} */ id) => Float64Array.from({ length: n }, (_, i) => got[id][first + i] ?? 0);
  const whole = /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(KINDS.map((k) => [k, col(`${k}_supply`)])));
  const exposed = /** @type {Record<Kind, Float64Array>} */ ({ ...whole, ...Object.fromEntries(HASHED.map((k) => [k, col(`${k}_exposed_address_supply`)])) });
  const sum = (/** @type {readonly Kind[]} */ kinds, /** @type {(k: Kind, i: number) => number} */ f) => Float64Array.from({ length: n }, (_, i) => kinds.reduce((s, k) => s + f(k, i), 0));
  return {
    date: /** @type {string[]} */ (got.date.slice(first, all)), circulating: col("circulating_supply"), whole, exposed, height: got.block_count_cumulative[all - 1] - 1,
    bands: {
      output: sum(DESIGN, (k, i) => whole[k][i]), spent: sum(HASHED, (k, i) => exposed[k][i]), unknown: col("unknown_script_supply"),
    },
  };
}

/** A block's time, in ms. @param {number} height */
export const blockTime = async (height) => (await bulk(["timestamp"], "height", height, height + 1))[0].data[0] * 1000;

/** The kinds with an address, so a count of exposed addresses (bare multisig has none). */
export const ADDRESSED = /** @type {const} */ (["p2pk", "p2tr", ...HASHED]);
/** The window every normal is read over: a figure's change across this many days, against the same change on each day
 * of the past year. */
export const MONTH = 30;
/** The days a normal looks back over. */
export const YEAR = 365;

/** Day by day over the past year and a month (so every day of the year has its month before it): each kind's exposed
 * coins and exposed addresses, the exposed total and its share; and, at the latest block, each kind's exposed coins in
 * dollars. The last day runs to the latest block. */
export async function year() {
  const ids = ["date", "circulating_supply", ...DESIGN.map((k) => `${k}_supply`), ...HASHED.map((k) => `${k}_exposed_address_supply`), ...ADDRESSED.map((k) => `${k}_funded_exposed_address_count`)];
  const usd = [...DESIGN.map((k) => `${k}_supply_usd`), ...HASHED.map((k) => `${k}_exposed_address_supply_usd`)];
  const [days, tip] = await Promise.all([bulk(ids, "day1", -(YEAR + MONTH + 1)), bulk(usd, "height", -1)]);
  if (days.some((g) => g.start !== days[0].start)) throw new Error(`exposed: the year's series start on different days (${days.map((g) => g.start)})`);
  const got = Object.fromEntries(days.map((g, j) => [ids[j], g.data]));
  const n = Math.min(...ids.map((id) => got[id].length));
  const col = (/** @type {string} */ id) => Float64Array.from({ length: n }, (_, i) => {
    const v = got[id][i];
    if (typeof v !== "number") throw new Error(`exposed: ${id}/day1 has a gap at ${got.date[i]}`);
    return v;
  });
  const exposed = /** @type {Record<Kind, Float64Array>} */ (Object.fromEntries(KINDS.map((k) => [k, col(exposedId(k))])));
  const total = Float64Array.from({ length: n }, (_, i) => KINDS.reduce((s, k) => s + exposed[k][i], 0)), circulating = col("circulating_supply");
  return {
    /** The first day's `day1` index. */
    start: days[0].start, date: /** @type {string[]} */ (got.date.slice(0, n)), exposed, total, share: Float64Array.from(total, (v, i) => v / circulating[i]),
    addresses: /** @type {Record<(typeof ADDRESSED)[number], Float64Array>} */ (Object.fromEntries(ADDRESSED.map((k) => [k, col(`${k}_funded_exposed_address_count`)]))),
    usd: /** @type {Record<Kind, number>} */ (Object.fromEntries(KINDS.map((k, j) => {
      const v = tip[j].data[0];
      if (typeof v !== "number") throw new Error(`exposed: ${usd[j]} has no value at the latest block`);
      return [k, v];
    }))),
  };
}

/** The exposed total of each day since 2009-01-01, `year()`'s from its first day on: before it, the addresses' coins and
 * bare multisig's, which has no address, less the genesis block's 50 BTC, which nobody can spend (the same sum as the
 * kinds'). NaN on the days before any block. @param {Awaited<ReturnType<typeof year>>} y */
export async function totals(y) {
  const [addresses, multisig] = (await bulk(["exposed_address_supply", "p2ms_supply"], "day1", 0, y.start)).map((g) => g.data);
  if (addresses.length !== y.start || multisig.length !== y.start) throw new Error(`exposed: the total has ${addresses.length} and ${multisig.length} of the ${y.start} days before the year`);
  const all = new Float64Array(y.start + y.total.length);
  addresses.forEach((v, i) => (all[i] = v === null ? NaN : v + multisig[i] - 50));
  all.set(y.total, y.start);
  return { date: Array.from(all, (_, i) => iso(i)), total: all, /** Bare multisig's, before the year. */ multisig: /** @type {(number | null)[]} */ (multisig) };
}

/** Each kind's exposed coins on each of `totals()`'s days, `year()`'s from its first day on. (Bare multisig's was read
 * with the total; the others in two requests, as one would pass the weight cap.)
 * @param {Awaited<ReturnType<typeof year>>} y @param {(number | null)[]} multisig */
export async function kindDays(y, multisig) {
  const asks = /** @type {Kind[][]} */ ([["p2pkh", "p2sh", "p2pk"], ["p2wpkh", "p2wsh", "p2tr"]]);
  const got = await Promise.all(asks.map((kinds) => bulk(kinds.map(exposedId), "day1", 0, y.start)));
  const before = /** @type {[Kind, (number | null)[]][]} */ ([["p2ms", multisig], ...asks.flatMap((kinds, j) => kinds.map((k, i) => [k, got[j][i].data]))]);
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

/** The kinds the server splits by the year last signed (each also served whole). */
export const SIGNED_KINDS = /** @type {const} */ (["p2pk", "p2pkh", "p2sh", "p2wpkh", "p2wsh", "p2tr"]);

/** The exposed coins of a kind ("" for all kinds) whose address last signed in a year, or was first paid then if it never spent. */
const lastSignedIn = (/** @type {string} */ kind, /** @type {string} */ year) => `${kind && `${kind}_`}last_signed_${year}_exposed_address_supply`;
/** The part of all kinds' `lastSignedIn` at addresses that never spent: each in the year it was first paid. */
const neverSpentFrom = (/** @type {string} */ year) => `first_funded_${year}_never_spent_exposed_address_supply`;

/** Splits by year as read, kept by their first id: the two ways a key got shown add up the same kinds the switch also
 * shows alone, and the never spent are told of all kinds' years.
 * @type {Map<string, Promise<{ date: string[], weeks: (number | null)[][], now: number[] }>>} */
const yearReads = new Map();
/** A series a year, each week by week since 2009 and at the latest block. @param {string[]} ids */
const byYear = (ids) => {
  let read = yearReads.get(ids[0]);
  if (!read) {
    read = Promise.all([bulk(["date", ...ids], "week1", 0), bulk(ids, "height", -1)]).then(([weeks, tip]) => {
      const n = Math.min(...weeks.map((w) => w.data.length)), [date, ...years] = weeks.map((w) => w.data.slice(0, n));
      return {
        date, weeks: years, now: tip.map(({ data: [v] }, k) => {
          if (typeof v !== "number") throw new Error(`exposed: ${ids[k]} has no value at the latest block`);
          return v;
        }),
      };
    });
    yearReads.set(ids[0], read);
    read.catch(() => yearReads.delete(ids[0])); // (a failed read is asked again)
  }
  return read;
};
const yearsTo = (/** @type {number} */ last) => Array.from({ length: last - 2008 }, (_, k) => String(2009 + k));

/** The exposed coins by the calendar year their address last signed, of `kinds` together ("" for all kinds), week by
 * week since their first week with coins (the latest alone where they never had any), and each year's at the latest
 * block. A year only grows while it's this year, then only shrinks (but for dust paid to an idle address): an old year
 * shrinking is a long-idle signer back.
 * @param {number} last the newest day's year @param {readonly string[]} [kinds] */
export async function lastSigned(last, kinds = [""]) {
  const years = yearsTo(last), got = await Promise.all(kinds.map((kind) => byYear(years.map((y) => lastSignedIn(kind, y)))));
  const all = Math.min(...got.map((g) => g.date.length));
  const weekly = years.map((_, k) => Float64Array.from({ length: all }, (_, i) => got.reduce((s, g) => s + (g.weeks[k][i] ?? 0), 0)));
  const some = weekly[0].findIndex((_, i) => weekly.some((w) => w[i] > 0)), first = some < 0 ? all - 1 : some;
  return { date: got[0].date.slice(first, all), weekly: weekly.map((w) => w.subarray(first)), now: years.map((_, k) => got.reduce((s, g) => s + g.now[k], 0)) };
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

/** The flow of coins newly exposed: each block's coins left at hashed addresses by their first spend. */
const REVEALED = "exposed_address_revealed";

/** What moved the exposed coins each day of the past year, from the running totals (a day is the difference of
 * two days' totals, so the three add up to the day's change in `exposed_address_supply`): coins paid to addresses
 * already exposed, coins newly exposed, coins spent from exposed addresses. The last day is today so far. */
export async function flows() {
  const ids = ["exposed_address_inflow", REVEALED, "exposed_address_outflow"].map((id) => `${id}_cumulative`), REUSED = "output_to_exposed_address_share_1w";
  const got = await bulk(["date", ...ids, REUSED], "day1", -(YEAR + 2));
  const n = Math.min(...got.map((g) => g.data.length)) - 1, day = (/** @type {number} */ k) => Float64Array.from({ length: n }, (_, i) => {
    const [a, b] = [got[k].data[i], got[k].data[i + 1]];
    if (typeof a !== "number" || typeof b !== "number") throw new Error(`exposed: ${ids[k - 1]}/day1 has a gap at ${got[0].data[i + 1]}`);
    return b - a;
  });
  return {
    date: /** @type {string[]} */ (got[0].data.slice(1, n + 1)), inflow: day(1), revealed: day(2), outflow: day(3),
    /** The share of the week's outputs paid to an address already exposed (Taproot's and pay to key's every one), in percent. */
    reused: Float64Array.from({ length: n }, (_, i) => got[4].data[i + 1] ?? NaN),
  };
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

/** The funded balance bands, smallest first: what their exposed addresses hold and how many there are, and the band's
 * whole, at the latest block. */
const BANDS = /** @type {const} */ (["1_to_10_sats", "10_to_100_sats", "100_to_1k_sats", "1k_to_10k_sats", "10k_to_100k_sats", "100k_to_1m_sats", "1m_to_10m_sats", "10m_to_100m_sats", "1_to_10_btc", "10_to_100_btc", "100_to_1k_btc", "1k_to_10k_btc", "10k_to_100k_btc", "over_100k_btc"]);
export async function balances() {
  const of = ["exposed_address_supply", "exposed_address_count", "supply"].map((what) => BANDS.map((b) => `balance_${b}_${what}`));
  const got = await Promise.all(of.map((ids) => bulk(ids, "height", -1)));
  const col = (/** @type {number} */ j) => got[j].map((g, k) => {
    const v = g.data[0];
    if (typeof v !== "number") throw new Error(`exposed: ${of[j][k]} has no value at the latest block`);
    return v;
  });
  return { exposed: col(0), addresses: col(1), whole: col(2) };
}

/** The lower edge of each balance band, in BTC: 1 sat, 10 sats, … 100,000 BTC. */
const EDGES = BANDS.map((_, i) => 10 ** (i - 8));

/** Exposed bitcoin week by week since its first week, in each balance band (smallest first), for the sizes over time. */
export async function sizes() {
  const got = await bulk(["date", ...BANDS.map((b) => `balance_${b}_exposed_address_supply`)], "week1", 0);
  const n = Math.min(...got.map((g) => g.data.length)), first = Math.min(...got.slice(1).map((g) => g.data.findIndex((v) => v > 0)).filter((i) => i >= 0));
  return { date: /** @type {string[]} */ (got[0].data.slice(first, n)), bands: got.slice(1).map((g) => Float64Array.from(g.data.slice(first, n), (v) => v ?? 0)) };
}

/** The exposed balance curve at the latest block, the one place it's read: for any size, what the addresses holding at
 * least that much hold, as a share of all exposed coins, and how many they are; and what the n biggest hold. Each is
 * [least, most]. From the balance bands until the curve is served: exact at a band's edge, bounds inside it from the
 * band's sum and count (the last band has no top: one address could hold it all).
 * @param {Awaited<ReturnType<typeof balances>>} bal */
export function exposure(bal) {
  const bands = BANDS.map((_, i) => {
    const sum = bal.exposed[i], count = bal.addresses[i], lo = EDGES[i];
    return { lo, hi: i + 1 < BANDS.length ? EDGES[i + 1] : Math.max(lo * 10, sum), sum, count };
  }).filter((b) => b.count > 0);
  const total = bands.reduce((t, b) => t + b.sum, 0), addresses = bands.reduce((t, b) => t + b.count, 0);
  /** At or above `x` BTC. In the band holding x, the ones under it hold under x each, so the rest hold at least
   * sum − count·x; at most, as many as can reach x do while the others sit at the bottom. @param {number} x */
  const at = (x) => {
    let lo = 0, hi = 0, nLo = 0, nHi = 0;
    for (const b of bands) {
      if (b.lo >= x) { lo += b.sum; hi += b.sum; nLo += b.count; nHi += b.count; continue; }
      if (b.hi <= x) continue;
      const most = Math.min(b.count, Math.floor((b.sum - b.count * b.lo) / (x - b.lo)));
      lo += Math.max(0, b.sum - b.count * x);
      hi += Math.min(b.sum - (b.count - most) * b.lo, most * b.hi);
      nLo += Math.max(0, Math.ceil((b.sum - b.count * x) / (b.hi - x)));
      nHi += most;
    }
    return { share: [lo / total, hi / total], keys: [nLo, nHi] };
  };
  /** The `n` biggest addresses. In the band where they stop, its k biggest hold at least their even part and at most
   * all but what the rest need to sit at its bottom. @param {number} n */
  const top = (n) => {
    let lo = 0, hi = 0;
    for (const b of bands.toReversed()) {
      if (n <= 0) break;
      const k = Math.min(n, b.count);
      lo += (b.sum * k) / b.count, hi += Math.min(b.sum - (b.count - k) * b.lo, k * b.hi), n -= k;
    }
    return [lo / total, Math.min(hi, total) / total];
  };
  /** The fewest addresses whose share reaches `part` at the most and at the least. @param {number} part */
  const holding = (part) => [0, 1].map((j) => {
    let a = 1, z = addresses;
    while (a < z) { const m = Math.floor((a + z) / 2); top(m)[1 - j] >= part ? (z = m) : (a = m + 1); }
    return a;
  });
  return { at, top, holding, total, addresses, exact: bands.map((b) => b.lo) };
}

/** The dollars at the latest block, and what one SHA-256d hash costs from mining's latest whole day (hash price: dollars
 * a petahash a second for a day), what a what-if's key is priced from. */
export async function prices() {
  const [[price], [hash]] = await Promise.all([bulk(["price"], "height", -1), bulk(["hash_price"], "day1", -2)]);
  const usd = price.data[0], perDay = hash.data[0];
  if (typeof usd !== "number" || typeof perDay !== "number") throw new Error("exposed: price or hash_price has no value");
  return { usd, hash: perDay / 1e15 / 86400 };
}

/** Each day of the past year, BTC sent from addresses whose key was hidden till that spend: today so far the last.
 * (All BTC sent less what left exposed addresses, until the hidden outflow is served.) */
export async function hiddenSpent() {
  const ids = ["transfer_volume_cumulative", "exposed_address_outflow_cumulative"], got = await bulk(["date", ...ids], "day1", -(YEAR + 1));
  const n = Math.min(...got.map((g) => g.data.length)) - 1;
  return {
    date: /** @type {string[]} */ (got[0].data.slice(1, n + 1)),
    hidden: Float64Array.from({ length: n }, (_, i) => {
      const [s0, s1, x0, x1] = [got[1].data[i], got[1].data[i + 1], got[2].data[i], got[2].data[i + 1]];
      if ([s0, s1, x0, x1].some((v) => typeof v !== "number")) throw new Error(`exposed: ${ids}/day1 has a gap at ${got[0].data[i + 1]}`);
      return s1 - s0 - (x1 - x0);
    }),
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

/** The past four weeks of blocks, from `start` to the latest, `end`: those that spent coins last moved in 2009 or
 * 2010 or held a pay-to-key transaction, newest first: height, time, each year's bitcoin, the outputs spent and the
 * pay-to-key transactions it holds, with how many there are through it. */
export async function blocks() {
  const ids = ["timestamp", ...YEARS.flatMap((y) => [`vintage_${y}_transfer_volume`, `vintage_${y}_spent_utxo_count`]), "p2pk_tx_count", "p2pk_tx_count_cumulative"];
  const got = await bulk(ids, "height", -BLOCKS), col = (/** @type {number} */ j) => got[j].data;
  const rows = [];
  for (let i = col(0).length - 1; i >= 0; i--) {
    const btc = [col(1)[i] ?? 0, col(3)[i] ?? 0], keys = col(5)[i] ?? 0;
    if (btc[0] + btc[1] > 0 || keys > 0)
      rows.push({ height: got[0].start + i, time: col(0)[i] * 1000, btc, outputs: (col(2)[i] ?? 0) + (col(4)[i] ?? 0), keys, keysEnd: /** @type {number} */ (col(6)[i]) });
  }
  return { start: got[0].start, end: got[0].start + col(0).length - 1, rows };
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
export const pct = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const millions = (/** @type {number} */ v) => `${(v / 1e6).toFixed(2)}M`;
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
/** Dollars to three figures: $321B, $96B, $3.02M. */
export const usd = (/** @type {number} */ v) => `$${compact.format(v)}`;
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
