// @ts-check
// The Bottoms study, computed from the server's daily series: every line, held to the ranking's rules (score.js) at
// the cycle bottoms since 2017. No DOM: the page's worker runs it.

import { bottoms, miss, rank } from "./score.js";

export { NAMED, fullName, PRICE, FROM, weekOf, dateOf, dated } from "../assets/lines/lines.js";
import { linesOf, dayOf, SPAN, FROM, WEEK, weekOf } from "../assets/lines/lines.js";

/** The line the running cycle's fall must close under to count (score.js `bottoms`): one of the ranked lines. */
export const GATE = "bedrock_awake_supply_floor_p95";
/** The first day the page's chart shows: a year before the judged period, so the first fall is seen whole. */
export const SHOWN = dayOf("2016-01-01");

export const EPOCH = "halving_epoch";

// ── The lines: each one a price by day, the set the shared rule reads from the server's catalog (assets/lines), at Bottoms' levels ──

/** @typedef {import("../assets/lines/lines.js").Made} Made */
/** @typedef {Made & { line: Float64Array }} Line */
/** The rarity levels ranked: the cheap tail, where a bottom would sit; from 10% up, a level is a price seen one day in ten. */
const LOW = 5;
/** The cost-basis percentiles ranked: those under the median, where a floor would sit (the medians are ranked as the median realized and capitalized prices). */
const MEDIAN = 50;
/**
 * A line of the cycle's scale: of no short-term holders' base (young coins, which follow the price) nor an average, a
 * low or an age band of under a year (shorter averages are trading levels, younger bands follow the price); nor of a
 * power law's centre, its model's middle rather than a level a bottom could sit on.
 */
const cycle = (/** @type {Made} */ m) => m.role !== "young" && m.role !== "centre" && !(/** @type {number} */ (m.days) < SPAN.y);
/** Every line Bottoms ranks, from the names the server serves: the shared rule's, its percentiles under the median and its rarity lines in the cheap tail, of the cycle's scale. @returns {Made[]} */
export const bottomLines = (/** @type {Set<string>} */ served) => linesOf(served).filter((m) => (m.kind !== "percentile" || /** @type {number} */ (m.level) < MEDIAN) && (m.kind !== "rarity" || /** @type {number} */ (m.level) <= LOW) && cycle(m));

// ── The bottoms ──

/** @typedef {import("./score.js").Bottom} Bottom */
/** The bottoms the lines are ranked on, those of the judged period; and the running cycle's fall not counted yet. */
export function lowsOf(/** @type {Float64Array} */ close, /** @type {Float64Array} */ epoch, /** @type {Float64Array} */ gate) {
  const { lows, waiting } = bottoms(close, epoch, gate);
  return { lows: lows.filter((l) => l.low >= FROM), waiting };
}
/** Every fall a ranking may be held to, whatever the gate says: the gate only decides whether the running cycle's counts, so with none of it that one is the one `waiting`. @returns {Bottom[]} */
export function mayCount(/** @type {Float64Array} */ close, /** @type {Float64Array} */ epoch) {
  const { lows, waiting } = lowsOf(close, epoch, new Float64Array(0));
  return waiting ? [...lows, waiting] : lows;
}
/** @typedef {{ day: number, lows: Bottom[], ranked: Ranked[], ceilings: Made[] }} Board a ranking as the page shows it: the last day it was made from, its bottoms, its lines in order, and the lines left out as ceilings */
/**
 * The days each line is read on for the ranking, a span per bottom: its fall from its high through the evening before
 * its low, all `miss` reads (the open fall's days since its low so far don't move its miss). Where an earlier
 * ranking (`known`, the stored one) says the price met the line on a day, only through the evening before that day:
 * all `miss` needs to find the same day again. If it no longer finds it there, the line comes back unscored at that
 * bottom (`stale`) and the rest of its fall is read.
 * @returns {{ id: string, from: number, to: number }[]}
 */
export function spans(/** @type {Bottom[]} */ lows, /** @type {string[]} */ ids, /** @type {Board | null} */ known) {
  const at = new Map(known?.ranked.map((r) => [r.row.id, r.row.at]));
  return lows.flatMap(({ peak, low }) => {
    const k = known?.lows.findIndex((l) => l.peak === peak) ?? -1;
    return ids.map((id) => { const met = k >= 0 ? at.get(id)?.[k]?.met ?? -1 : -1; return { id, from: peak, to: (met > peak && met <= low ? met : low) - 1 }; });
  });
}
/** The spans read short of their bottom's eve (`spans`) whose line `ranked` left unscored there: the rest of the fall, to read. (A span of a fall that isn't among `lows` asks nothing more.) */
export function stale(/** @type {Bottom[]} */ lows, /** @type {ReturnType<typeof spans>} */ read, /** @type {Ranked[]} */ ranked) {
  const rows = new Map(ranked.map((r) => [r.row.id, r.row]));
  return read.flatMap(({ id, from, to }) => {
    const k = lows.findIndex((l) => l.peak === from), row = rows.get(id);
    return row && k >= 0 && to < lows[k].low - 1 && !row.at[k] ? [{ id, from: to + 1, to: lows[k].low - 1 }] : [];
  });
}

// ── The ranking ──

/** @typedef {Made & { at: (import("./score.js").At | null)[] }} Row (`at`: one per bottom) */
/** @typedef {{ row: Row, rank: number, worst: number }} Ranked (`rank`: shared by lines equal at every bottom; `worst`: its largest miss, Infinity with no value at a bottom) */
/** A miss as every place shows it: to two decimals (lines that read the same are ordered by their next worst). */
export const percent = (/** @type {number} */ v) => `${v.toFixed(2)}%`;
/** What a reader sees of a ranking, to tell two apart: its bottoms, and its lines in order with their places and misses as printed. */
export const told = (/** @type {Pick<Board, "lows" | "ranked">} */ b) => JSON.stringify([b.lows, b.ranked.map(({ row, rank }) => [row.id, rank, row.at.map((a) => a && percent(a.miss))])]);
/**
 * Every line held to each bottom, in the ranking's order: those with a value at each fall's high (a cohort born since,
 * as coins over 15 years old, can't be held to a bottom before it). @returns {Ranked[]}
 */
export function ranking(/** @type {Float64Array} */ close, /** @type {Bottom[]} */ lows, /** @type {Line[]} */ all) {
  return rank(all.filter(({ line }) => lows.every(({ peak }) => line[peak] === line[peak])).map(({ line, ...made }) => /** @type {Row} */ ({ ...made, at: lows.map((l) => miss(close, line, l)) })), lows.map((_, k) => k));
}
/**
 * A line the price closed under in two weeks of three since the judged period began is a ceiling, not a floor: it isn't
 * ranked. (Not half: lines cluster at 49–52%, which would move in and out from release to release; none lie between 53
 * and 84%.)
 */
const CEILING = 2 / 3;
/**
 * Whether a line is a ceiling, from its value each week from week `from` (the server's weeks, a week's value its last
 * day's) against the price's close on those days.
 */
export function ceiling(/** @type {Float64Array} */ close, /** @type {ArrayLike<number | null>} */ weekly, /** @type {number} */ from) {
  const last = close.length - 1;
  let weeks = 0, under = 0;
  for (let w = Math.max(0, weekOf(FROM) - from); w < weekly.length; w++) {
    const v = weekly[w], c = close[Math.min(last, (from + w) * WEEK.days + WEEK.day)];
    if (v != null && v === v && c > 0) weeks++, (under += +(c < v));
  }
  return under >= weeks * CEILING;
}
