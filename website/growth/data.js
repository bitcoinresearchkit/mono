// @ts-check
// What the page reads: the price and Bottoms' #1 line (the floor) by day; the tunnel, a rough guide, refitted every
// month since 2016 on the days before that month, drawn and scored from FREEZE_FROM, each day against the version in
// force that day, its record by year; the range of its trend's k; and some of the paths price could take from today.
import { BitviewClientBase } from "/modules/bitview-client/core.js";
import { inSentence, dayOf, dateOf } from "../assets/lines/lines.js";
import { tunnel, band, months, edges, at, paths, FREEZE_FROM } from "./law.js";
import { fieldOf } from "./field.js";

/** @typedef {import("./law.js").Law} Law */
/** The first monthly refit: the page shows where each put the end of 2032, and how the year before FREEZE_FROM fared. */
const REFIT_FROM = dayOf("2016-01-01");

/** A JSON file the page reads, failing with its address. */
const json = async (/** @type {string} */ url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`growth: ${url} answered ${res.status}`);
  return res.json();
};

export async function load() {
  const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
  const ranking = /** @type {{ ranked: { row: any }[], lows: { peak: number, low: number, open: boolean }[] }} */ (await json("/bottoms/ranking.json"));
  const row = ranking.ranked[0].row;
  const ask = async (/** @type {string} */ id) => Float64Array.from(/** @type {{ data: (number | null)[] }} */ (await client.getJson(`/api/series/${id}/day1`)).data, (v) => v ?? NaN);
  const [[close, floor, height], study] = await Promise.all([Promise.all(["price_close", row.id, "first_height"].map(ask)), json("/growth/study.json")]);
  // Whatever the page says or marks as now reads the last day served, `open`; whatever it counts reads completed days,
  // up to `done`. The last day is still open, never counted, unless its date is past (UTC): a new day is served only
  // from its first block, and until then the day before is the last, and over. A date ahead of the visitor's clock is open.
  const open = Math.min(close.length, floor.length) - 1, done = open < dayOf(new Date().toISOString().slice(0, 10)) ? open : open - 1;
  const { field, figures } = fieldOf(study, height, open);
  // Every monthly version, each on the days before its month; the last is today's band, and the one each day had.
  const refits = months(REFIT_FROM, open).map((cut) => tunnel(floor, cut)), law = /** @type {Law} */ (refits.at(-1));
  const start = dateOf(REFIT_FROM);
  const inForce = (/** @type {number} */ d) => {
    const t = dateOf(d);
    return refits[Math.min(refits.length - 1, (t.getUTCFullYear() - start.getUTCFullYear()) * 12 + t.getUTCMonth() - start.getUTCMonth())];
  };
  // The record by year: every completed day against the version in force, the floor over or under it, price under it.
  /** @type {Map<number, { year: number, days: number, over: number, below: number, under: number }>} */
  const years = new Map();
  for (let d = REFIT_FROM; d <= done; d++) {
    const [lo, hi] = edges(inForce(d), d), year = dateOf(d).getUTCFullYear();
    const t = years.get(year) ?? /** @type {any} */ (years.set(year, { year, days: 0, over: 0, below: 0, under: 0 }).get(year));
    t.days++, (t.over += +(floor[d] > hi)), (t.below += +(floor[d] < lo)), (t.under += +(close[d] < lo));
  }
  const kept = [...years.values()].filter((t) => t.year >= dateOf(FREEZE_FROM).getUTCFullYear()), sum = (/** @type {"days" | "over" | "below" | "under"} */ k) => kept.reduce((s, t) => s + t[k], 0);
  // The trend's growth a year's likely range today.
  const { k, low, high } = band(floor, law, open);
  return {
    lows: ranking.lows, id: row.id, said: inSentence(row), close, floor, field, figures, open, done, law, inForce,
    first: inForce(FREEZE_FROM), record: { inside: 1 - (sum("over") + sum("below")) / sum("days"), under: sum("under"), years: [...years.values()] },
    k, likely: [low, high], moved: refits.map((l) => ({ cut: l.to, end: at(l, dayOf("2032-12-31")) })),
    // (The paths' moves from Bottoms' first dated low on: the two runs it dates in full and the one since.)
    paths: paths(close, inForce, law, ranking.lows[0].low, open, done, dayOf("2032-12-31")),
  };
}

export const usd = (/** @type {number} */ v) => (v >= 1e5 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v).toLocaleString("en-US")}`);
export const usdShort = (/** @type {number} */ v) => (v >= 1e6 ? `$${+(v / 1e6).toPrecision(2)}M` : v >= 1e3 ? `$${+(v / 1e3).toPrecision(3)}k` : `$${Math.round(v)}`);
export const pct = (/** @type {number} */ g) => `${Math.round(g * 100)}%`;
