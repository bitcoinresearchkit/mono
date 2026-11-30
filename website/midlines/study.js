// @ts-check
// The Midlines study, computed from the server's daily series: every line that is a middle or a model in its own right
// (the shared rule's, assets/lines), held to the price's daily close on the days the method was registered on. No DOM:
// the page's worker runs it, at a release (scripts/home.mjs), which stores what it makes with the page.

import { linesOf, fullName, dayOf, dateOf, SPAN, FROM } from "../assets/lines/lines.js";

export { NAMED, fullName, PRICE, FROM, weekOf, dated } from "../assets/lines/lines.js";
/** The first day the chart shows: the first judged day, so the chart shows what the page judges. */
export const SHOWN = FROM;

/** @typedef {import("../assets/lines/lines.js").Made} Made */
/**
 * Every line Midlines holds to the price, from the names the server serves: the shared rule's lines that are a line in
 * their own right, of every span, with no rung of a ladder (a rarity level, a percentile, a Bedrock floor, the
 * Rainbow's band), since the best rung of any ladder lands on the middle by construction, and no trailing low. The
 * ranking takes the candidates among them (`candidate`); the others are measured for what the page says of them. A line the server serves twice (the
 * by-dollar median as the median capitalized price) is taken under its one name by the rule. Every line is named here:
 * one the rule can't name throws, never left out. @returns {Made[]}
 */
export function midLines(/** @type {Set<string>} */ served) {
  const made = linesOf(served).filter((m) => m.kind === "line" && m.role !== "low");
  return made.forEach(fullName), made;
}
/** The age from which coins are long-term holders', in days. */
const LONG = 150;
/**
 * Whether a line is a candidate for the ranking, by what it is (its role), never by how it fits: the cost basis of the
 * whole supply, of a class of holders by behaviour (long-term, awake, mobile) or of coins of one age past the short
 * term, a model, a power law's centre, or an average of the price over a year or longer. Not a short-term holders'
 * line, nor younger coins'.
 */
export const candidate = (/** @type {Made} */ m) => m.role === "holders" || m.role === "model" || m.role === "centre" || (m.role === "age" && /** @type {number} */ (m.days) >= LONG) || (m.role === "average" && /** @type {number} */ (m.days) >= SPAN.y);
/** The lines often quoted, which the page finds for its reader wherever they rank. */
export const KNOWN = ["true_market_mean", "realized_price", "price_sma_200w", "active_price"];

// ── The days, and the method's constants, as set down ──

/** The last day judged: the method's run's, so the page shows the numbers that run was checked on. A new run moves it. */
export const TO = dayOf("2026-11-27");
const N = TO - FROM + 1, yearOf = (/** @type {number} */ day) => dateOf(day).getUTCFullYear();
/** The periods the page reads a line over, each its first and last day. @type {[string, number, number][]} */
const PERIODS = [["2017–20", FROM, dayOf("2020-12-31")], ["2021–24", dayOf("2021-01-01"), dayOf("2024-12-31")], ["2025 to date", dayOf("2025-01-01"), TO]];
/** The calendar years judged, each its first and last day. @type {[string, number, number][]} */
const YEARS = Array.from({ length: yearOf(TO) - yearOf(FROM) + 1 }, (_, k) => { const y = yearOf(FROM) + k; return [String(y), dayOf(`${y}-01-01`), Math.min(dayOf(`${y}-12-31`), TO)]; });
/** The days in a row the price must hold a line's other side before it counts as having crossed it (a wick across isn't a crossing). */
export const HOLD = 7;
/** The days over which a line's moves are set against the price's, for how much it follows the price (its beta). */
export const FOLLOW = 30;
/** The first day read: the evening before the first judged day, and `FOLLOW` days before that for the moves. */
export const EVE = FROM - 1 - FOLLOW;
/**
 * How a line's distance from the closest is told from chance: the days redrawn in circular blocks of `BLOCK` days, about
 * the length over which the days' gaps still depend on each other (Politis and White's estimate on these days: 192 to
 * 198), the last block cut short; a line is within chance of the closest while the closest's lead over it, one-sided,
 * has a chance over `CHANCE`. Set down 2026-11-29, after a balance gate and a naming test were tried and dropped (the
 * page's method says why).
 */
const BLOCK = 200, CHANCE = 0.05;
/** The other block lengths the lines within chance are told at, from a season to a year, so the page says what turns on `BLOCK`. */
const SWEEP = [90, 126, 180, 270, 365];
/** The method's numbers the page's own words say (`data-n` there), so none is typed twice. */
export const NUMBERS = { from: String(yearOf(FROM)), long: String(LONG), follow: String(FOLLOW) };

// ── Each line, held to the price ──

/**
 * A line's numbers over the judged days, each close held against the line as it stood the evening before (a line's value
 * for a day is known only once the day is over). `score`: the mean |ln(close ÷ line)|, the ranking's; `gap`: the median
 * |close ÷ line − 1|, in percent; `above`: the share of days above it, in percent; `crossings`: the times a year the
 * price changed side of it, held `HOLD` days; `beta`: the slope of its `FOLLOW`-day log moves on the price's. A
 * candidate's alone: `periods` and `years`, the score over each; `sides`, the share of days above it in each period;
 * `half`, the days in which its gap halves, on average (the gap's one-day AR(1)); and but the closest's, `t`, how far
 * the closest's lead over it is from chance (the mean of their daily |gap| differences over its block-bootstrap
 * standard error), and `tAt`, the same at each block length of `SWEEP`.
 * @typedef {{ score: number, gap: number, above: number, crossings: number, beta: number, periods?: number[], years?: number[], sides?: number[], half?: number, t?: number, tAt?: number[] }} Measured
 */
/** @typedef {Made & Measured & { spread?: number[] }} Row `spread`: the closest line's alone, see spreadOf */
/** @typedef {Made & Required<Omit<Measured, "t" | "tAt">> & { t?: number, tAt?: number[] }} Candidate a candidate's row, with everything */
/** @typedef {{ day: number, rows: Row[], unranked: Made[] }} Board the page's numbers: the last day judged, each line's, and the lines with no value on some day they read */

/**
 * The price's ratio to a line on day `d`, against the line as it stood the evening before (`EVENING`, the method's: a
 * line's value for a day is known only once the day is over) or as it closed that same day (`SAME_DAY`, the pair a
 * reader checks on the chart).
 */
export const EVENING = 1, SAME_DAY = 0;
export const ratioOn = (/** @type {Float64Array} */ close, /** @type {Float64Array} */ line, /** @type {number} */ d, /** @type {0 | 1} */ lag) => close[d] / line[d - lag];
const median = (/** @type {ArrayLike<number>} */ a) => { const s = Float64Array.from(a).sort(), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
/** A line's numbers and its daily log gaps, or null when it had no value on a day they read: every line is held to every day. */
function measure(/** @type {Float64Array} */ close, /** @type {Float64Array} */ line) {
  const g = new Float64Array(N);
  let crossed = 0, side = 0, pending = 0, up = 0, x = 0, y = 0, xx = 0, xy = 0, gx = 0, gy = 0, gxx = 0, gxy = 0;
  for (let j = 0; j < N; j++) {
    const d = FROM + j, eve = line[d - 1], was = line[d - 1 - FOLLOW];
    if (!(eve > 0 && was > 0)) return null;
    const now = (g[j] = Math.log(ratioOn(close, line, d, EVENING))) > 0 ? 1 : -1, moved = Math.log(close[d] / close[d - FOLLOW]), followed = Math.log(eve / was);
    if (!side || now === side) (side = now), (pending = 0);
    else if (++pending === HOLD) crossed++, (side = now), (pending = 0);
    (up += +(now > 0)), (x += moved), (y += followed), (xx += moved * moved), (xy += moved * followed);
    if (j) (gx += g[j - 1]), (gy += g[j]), (gxx += g[j - 1] * g[j - 1]), (gxy += g[j - 1] * g[j]);
  }
  const mean = (/** @type {number} */ a, /** @type {number} */ b) => { let s = 0; for (let d = a; d <= b; d++) s += Math.abs(g[d - FROM]); return s / (b - a + 1); };
  const over = (/** @type {number} */ a, /** @type {number} */ b) => { let n = 0; for (let d = a; d <= b; d++) n += g[d - FROM] > 0 ? 1 : 0; return (100 * n) / (b - a + 1); };
  const slope = (gxy - (gx * gy) / (N - 1)) / (gxx - (gx * gx) / (N - 1));
  return {
    said: /** @type {Required<Omit<Measured, "t" | "tAt">>} */ ({
      score: mean(FROM, TO), gap: 100 * median(Array.from(g, (v) => Math.abs(Math.expm1(v)))), above: (100 * up) / N, crossings: (365.25 * crossed) / N, beta: (xy - (x * y) / N) / (xx - (x * x) / N),
      periods: PERIODS.map(([, a, b]) => mean(a, b)), years: YEARS.map(([, a, b]) => mean(a, b)), sides: PERIODS.map(([, a, b]) => over(a, b)), half: Math.log(0.5) / Math.log(slope),
    }),
    g,
  };
}
/** Lines by the score, the lowest first, two equal by id. */
const byScore = (/** @type {Row} */ a, /** @type {Row} */ b) => a.score - b.score || a.id.localeCompare(b.id);
/**
 * Each candidate's `t` against the closest: the mean of the closest's daily |gap| less its own over that mean's
 * standard error across every redraw of the days in circular blocks of `BLOCK` days, exact rather than drawn (each
 * block's sum over every start: its mean and variance, all blocks but the last full, the last cut short), negated: above
 * 0, the closest sits closer; and `tAt`, the same with blocks of each length of `SWEEP`. Run at a release
 * (scripts/home.mjs).
 */
function leads(/** @type {Candidate[]} */ them, /** @type {Float64Array[]} */ gaps) {
  const top = them.toSorted(byScore)[0], X = gaps[them.indexOf(top)], sums = new Float64Array(2 * N + 1);
  /** The mean and variance of the sums of `len` days in a row, over every start, round the days. */
  const blocks = (/** @type {number} */ len) => {
    let s = 0, ss = 0;
    for (let i = 0; i < N; i++) { const v = sums[i + len] - sums[i]; (s += v), (ss += v * v); }
    return [s / N, ss / N - (s / N) ** 2];
  };
  them.forEach((row, i) => {
    if (row === top) return;
    for (let k = 0; k < 2 * N; k++) sums[k + 1] = sums[k] + (Math.abs(X[k % N]) - Math.abs(gaps[i][k % N]));
    const m = sums[N] / N;
    const t = (/** @type {number} */ len) => {
      const full = Math.ceil(N / len) - 1, [m1, v1] = blocks(len), [m2, v2] = blocks(N - full * len);
      return -m / (Math.sqrt(full * v1 + v2 + (full * m1 + m2 - N * m) ** 2) / N);
    };
    (row.t = t(BLOCK)), (row.tAt = SWEEP.map(t));
  });
}
/** The steps of a line's spread: its percentiles, 0 to 100. */
const STEPS = 100;
/**
 * How the price sat against a line on the judged days, each close over the line's value that same day (the pair the
 * page shows): the ratio at every percentile of the days, the lowest first, to 5 digits. Stored with the closest line,
 * so any day's gap is placed among them (`further`).
 */
function spreadOf(/** @type {Float64Array} */ close, /** @type {Float64Array} */ line) {
  const r = Float64Array.from({ length: N }, (_, j) => ratioOn(close, line, FROM + j, SAME_DAY)).sort();
  return Array.from({ length: STEPS + 1 }, (_, k) => Number(r[Math.round((k / STEPS) * (N - 1))].toPrecision(5)));
}
/**
 * The share of the judged days, in whole percent and rounded down (it claims at most), on which the price sat nearer
 * the line on the same side or across it than at `ratio`: for a close under the line, the days it closed higher against
 * it; over, lower. Read off the stored spread, between its percentiles.
 */
export function further(/** @type {number[]} */ spread, /** @type {number} */ ratio) {
  let k = 0;
  while (k < STEPS && spread[k + 1] <= ratio) k++;
  const at = k >= STEPS || ratio <= spread[0] ? (ratio <= spread[0] ? 0 : STEPS) : k + (ratio - spread[k]) / (spread[k + 1] - spread[k]);
  return Math.floor(ratio < 1 ? STEPS - at : at);
}
/** The page's numbers, from the price and the lines, each on the server's days (NaN where it had no value). @returns {Board} */
export function board(/** @type {Float64Array} */ close, /** @type {Made[]} */ made, /** @type {(id: string) => Float64Array} */ lineOf) {
  for (let d = FROM - FOLLOW; d <= TO; d++) if (!(close[d] > 0)) throw new Error(`the price has no close on day ${d}`);
  const rows = /** @type {Row[]} */ ([]), unranked = /** @type {Made[]} */ ([]), them = /** @type {Candidate[]} */ ([]), gaps = /** @type {Float64Array[]} */ ([]);
  for (const m of made) {
    const t = measure(close, lineOf(m.id));
    if (!t) unranked.push(m);
    // (What only the candidates are shown with, the periods, years, sides and half-life, is kept for them alone.)
    else if (candidate(m)) { const row = /** @type {Candidate} */ ({ ...m, ...t.said }); rows.push(row), them.push(row), gaps.push(t.g); }
    else { const { periods, years, sides, half, ...shown } = t.said; rows.push({ ...m, ...shown }); }
  }
  leads(them, gaps);
  const top = them.toSorted(byScore)[0];
  if (top) top.spread = spreadOf(close, lineOf(top.id));
  return { day: TO, rows, unranked };
}

// ── The order, and what every line is shown with ──

/** A share as every place shows it: to one decimal. */
export const percent = (/** @type {number} */ v) => `${v.toFixed(1)}%`;
/** From this many times a line, a gap is written as times it: in percent it's a row of digits (+999900%). */
const TIMES = 10;
const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/**
 * A gap as every place writes it, from `v`, the percent apart: that percent, `sign` before it; from `TIMES` the line,
 * how many times it (×38), which only a price over a line, or a score, reaches.
 */
export const apart = (/** @type {number} */ v, sign = "") => { const times = 1 + v / 100; return times < TIMES ? `${sign}${percent(v)}` : `×${WHOLE.format(times)}`; };
/**
 * The numbers beside every line, in every table: what each is called, and in short where room is scarce, how it is
 * written, and the order it puts the lines in, its natural one first (`by`, smallest first; `sort`, which way the values
 * run then; `order`, that order and its reverse in words): the score's and the gap's smallest first, the share above
 * nearest half first, crossings and beta most first.
 * @type {{ name: string, short: string, said: (r: Row) => string, by: (r: Row) => number, sort: "ascending" | "descending" | "other", order: [string, string] }[]}
 */
export const COLUMNS = [
  // (The score as the mean log gap, as a gap: e^x − 1, in percent.)
  { name: "Score", short: "Score", said: (r) => apart(100 * Math.expm1(r.score)), by: (r) => r.score, sort: "ascending", order: ["By score, closest first", "By score, furthest first"] },
  { name: "Typical gap", short: "Gap", said: (r) => apart(r.gap), by: (r) => r.gap, sort: "ascending", order: ["By typical gap, smallest first", "By typical gap, largest first"] },
  { name: "Above", short: "Above", said: (r) => percent(r.above), by: (r) => Math.abs(r.above - 50), sort: "other", order: ["By days above, nearest 50% first", "By days above, furthest from 50% first"] },
  { name: "Crossings a year", short: "Crosses", said: (r) => r.crossings.toFixed(1), by: (r) => -r.crossings, sort: "descending", order: ["By crossings a year, most first", "By crossings a year, fewest first"] },
  { name: `${FOLLOW}-day beta`, short: "Beta", said: (r) => r.beta.toFixed(2).replace("-", "−"), by: (r) => -r.beta, sort: "descending", order: ["By beta, highest first", "By beta, lowest first"] },
];
/** The score, as the tables write it. */
const [SCORE] = COLUMNS;
/** @typedef {{ row: Row, rank: number }} Placed a line in the order */
/** Whether a row on the board is a candidate's: the board keeps the periods, years and half-life for theirs alone. @param {Row} row @returns {row is Candidate} */
const ranks = (row) => row.periods !== undefined;
/** The ranking: every candidate by the score, the closest first. @returns {Placed[]} */
export const ranking = (/** @type {Row[]} */ rows) => rows.filter(ranks).sort(byScore).map((row, i) => ({ row, rank: i + 1 }));
/** The one-sided chance of a standard normal over `z` (Abramowitz and Stegun 26.2.17, within 7.5e-8). */
const beyond = (/** @type {number} */ z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), q = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z >= 0 ? q : 1 - q; };
/** Whether a lead of `t` over a line could be chance: not beyond `CHANCE`, one test on its own. */
const within = (/** @type {number | undefined} */ t) => t !== undefined && beyond(t) > CHANCE;
/** Whether a candidate is within chance of the closest, at `BLOCK`. */
export const rival = (/** @type {Row} */ row) => within(row.t);
/** What's wrong with the page's description: "" when it names the first year judged and the candidates' age. */
export const described = (/** @type {string} */ html) => {
  const said = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
  return [`since ${yearOf(FROM)}`, `${LONG} days`].filter((part) => !said.includes(part)).map((part) => `the page's description doesn't say "${part}"`).join("; ");
};
/** A list as words: `a, b and c`. */
export const listed = (/** @type {string[]} */ said) => said.slice(0, -1).join(", ") + (said.length > 1 ? " and " : "") + said.at(-1);
/** A line's full name inside a sentence. */
const inSentence = (/** @type {Made} */ m) => { const full = fullName(m); return /^.[a-z]/.test(full) ? full[0].toLowerCase() + full.slice(1) : full; };
/** A board the words' facts no longer hold on: the page leaves them out, and a release stops until they're decided again. */
export class Unheld extends Error {
  name = "Unheld";
}
/**
 * What the page says of the closest line, every number from the board, only the wording fixed: the lines within chance
 * of it and the rule that finds them, the facts its lead leaves out, and the note on the lines left out by kind. A
 * board a fact no longer holds on throws Unheld (scripts/home.mjs stops a release on it).
 */
export function words(/** @type {Row[]} */ rows) {
  const them = ranking(rows).map((p) => /** @type {Candidate} */ (p.row)), line = them[0];
  const n = them.length, name = inSentence(line), near = them.filter(rival);
  const years = YEARS.map(([year], k) => ({ year, place: 1 + them.filter((r) => r.years[k] < line.years[k]).length })), worst = years.reduce((a, b) => (b.place > a.place ? b : a));
  const tops = PERIODS.map(([p], k) => ({ p, top: them.toSorted((a, b) => a.periods[k] - b.periods[k] || a.id.localeCompare(b.id))[0] })), led = tops.filter((l) => l.top === line).map((l) => l.p);
  const least = PERIODS.map(([p], k) => ({ p, above: line.sides[k] })).reduce((a, b) => (Math.abs(b.above - 50) > Math.abs(a.above - 50) ? b : a));
  // (The price's own average that follows the price about as much, by the beta: it sits closer, or the fact goes.)
  const matched = rows.filter((r) => r.role === "average").reduce((a, b) => (Math.abs(b.beta - line.beta) < Math.abs(a.beta - line.beta) ? b : a));
  // (Left out by kind, not by fit: the lines that sit closer, that average among them, say so.)
  const closer = rows.filter((r) => !ranks(r) && r.score < line.score);
  if (!closer.includes(matched)) throw new Unheld(`the facts on following no longer hold: ${matched.id}, the average that follows the price as much, is ${ranks(matched) ? "a candidate" : `farther, a score of ${SCORE.said(matched)} against ${SCORE.said(line)}`}`);
  // (Which lines are within chance at each other block length, the lengths with the same lines told together.)
  const swept = SWEEP.map((len, k) => ({ len, near: them.filter((r) => within(r.tAt?.[k])) })).reduce((groups, at) => {
    const last = groups.at(-1), same = last && last.near.length === at.near.length && last.near.every((r, i) => r === at.near[i]);
    return same ? (last.lens.push(at.len), groups) : [...groups, { lens: [at.len], near: at.near }];
  }, /** @type {{ lens: number[], near: Candidate[] }[]} */ ([]));
  const lines = (/** @type {Candidate[]} */ some) => (some.length ? listed(some.map((r) => `the ${inSentence(r)}`)) : "none");
  const betas = matched.beta.toFixed(2) === line.beta.toFixed(2) ? `the same ${FOLLOW}-day beta, ${line.beta.toFixed(2)}` : `a ${FOLLOW}-day beta of ${matched.beta.toFixed(2)} against ${line.beta.toFixed(2)}`;
  return {
    near: near.map((r) => r.id),
    facts: [
      `Part of its lead is following: the price's own ${inSentence(matched)}, with ${betas}, sits closer (a score of ${SCORE.said(matched)} against ${SCORE.said(line)}).`,
      `The price has swung back toward it: since ${yearOf(FROM)}, the gap to it halved in about ${Math.round(line.half)} days on average.`,
      led.length === PERIODS.length ? `It is the closest line in each of ${listed(led)}.` : `It is the closest line in ${led.length ? listed(led) : "none of the periods"}; ${listed(tops.filter((l) => l.top !== line).map((l) => `in ${l.p} the ${inSentence(l.top)} is`))}.`,
      `In ${least.p}, its least even period, the price has been above it on ${least.above < 50 ? "only " : ""}${percent(least.above)} of days.`,
      `Year by year, it sits closest in ${years.filter((y) => y.place === 1).length} of the ${YEARS.length} years, and ranks worst in ${worst.year}, at #${worst.place} of ${n}.`,
    ],
    rule: `A line sits within chance of the closest when the closest's lead over it could be chance: redrawing the days in ${BLOCK}-day blocks, a lead that size comes up by chance more than ${100 * CHANCE}% of the time, one-sided, each line tested on its own. ${near.length ? `Here that is ${listed(near.map((r) => `the ${inSentence(r)} (t ${/** @type {number} */ (r.t).toFixed(2)})`))}; the closest's lead over every other line is beyond chance.` : "Here the closest's lead over every other line is beyond chance."} ${swept.length === 1 ? `Blocks of ${SWEEP[0]} to ${SWEEP.at(-1)} days find the same.` : `Which lines are within chance turns on the block length: ${swept.map((g) => `with ${listed(g.lens.map(String))}-day blocks, ${lines(g.near)}`).join("; ")}.`}`,
    left: `Not candidates, by kind: the price's averages under a year and the lines of coins under ${LONG} days old, the short-term holders' among them. They aren't left out for how they fit: ${closer.length === 1 ? "one sits" : `${closer.length} sit`} closer to the price than the ${name}, the price's ${inSentence(matched)} among them.`,
  };
}
/** What a reader sees of a board, to tell two apart: the ranking's places and numbers as printed, the lines within chance, the words, and the lines left out. */
export const told = (/** @type {Board} */ b) => {
  const w = words(b.rows);
  return JSON.stringify([ranking(b.rows).map(({ row, rank }) => [row.id, rank, rival(row), ...COLUMNS.map((c) => c.said(row)), row.t?.toFixed(2), row.tAt?.map((t) => t.toFixed(2))]), [w.near, w.facts, w.rule, w.left], b.unranked.map((m) => m.id), ranking(b.rows)[0]?.row.spread]);
};
