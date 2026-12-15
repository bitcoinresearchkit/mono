// @ts-check
// Who'd be first, in words: the papers and the what-ifs that set the line, and all the section says of what it read (by
// time, its headline and read at each paper's rate; by cost, the headline, the line's read, a paper's caption), each
// text's room with them. No DOM: the page says them, and scripts/home.mjs writes their room into the page from the
// server's data (scripts/exposed-room.mjs), so it's kept before the data lands.
import { coins, share, usd, worthAt } from "../modules/bitcoin-amount/index.js";
import { btc } from "./data.js";

/** Each paper's time per key, on one machine unless `machines` says more, as the paper states it (its own average where it gives a range), in seconds: never dollars or a date.
 * `ours`: the figure is our arithmetic from the paper's gate count. `primed`: the time is after the key is known, from a machine primed ahead.
 * `link`: what joins the machines, as the paper says. `rate`: By time offers it as a rate. */
export const PAPERS = [
  // Roetteler et al. 2017 (arXiv 1706.06752, abstract): "at most 448n³ log₂(n) + 4090n³ Toffoli gates". Our arithmetic, n = 256, 15 µs a
  // Toffoli (Khattar et al., Table I): 256³ × (448 × 8 + 4090) × 15 µs = 1.29×10¹¹ × 15 µs = 1.93×10⁶ s = 22.4 days.
  { who: "Roetteler et al. 2017", s: 22 * 86400, say: "22 d", per: "22 days", ours: true },
  // Webber et al. 2022 (arXiv 2108.12371, abstract): "within one day it would require 13 million physical qubits".
  { who: "Webber et al. 2022", s: 86400, say: "1 d", per: "a day", rate: true },
  // Gouzien et al. 2023 (arXiv 2302.06639, abstract): "9 h with 126 133 cat qubits".
  { who: "Gouzien et al. 2023", s: 9 * 3600, say: "9 h", per: "9 hours" },
  // Google Quantum AI 2026 (Babbush et al., arXiv 2603.28846, p. 8): from a primed machine, the time after "the public key is learned to be
  // roughly either 9 minutes or 12 minutes", "about 9 minutes on average"; Fig. 14 (p. 38): "9 minutes per key derivation". (Khattar et al.,
  // Table I, give a primed machine 292 s with the newer circuit of Häner et al., citing this paper: each row here is its own paper's.)
  { who: "Google Quantum AI 2026", s: 9 * 60, say: "9 min", per: "9 minutes", primed: true },
  // Khattar et al. 2026 (arXiv 2612.13694): one machine, its own 13 sequential post-key windowed point additions (Table II), "∼ 272 s"
  // (Fig. 1a caption); abstract: "at most 13 quantumly networked machines or at most 37 classically networked machines are sufficient
  // to cut the private-key recovery time down to ∼ 21 seconds": the fewer, the headline's. Both are the time after the key is known,
  // for machines primed ahead.
  { who: "Khattar et al. 2026", s: 272, say: "4.5 min", per: "4.5 minutes", primed: true, rate: true },
  { who: "Khattar et al. 2026", s: 21, say: "21 s", per: "21 seconds", machines: 13, link: "quantum", primed: true, rate: true },
];
/** @typedef {(typeof PAPERS)[number]} Paper */
/** How many machines a row needs. @param {Paper} p */
export const machinesOf = (p) => p.machines ?? 1;
/** The machines a row needs and what joins them, said the one way. @param {Paper} p */
export const machinesSay = (p) => (machinesOf(p) > 1 ? `up to ${p.machines} ${p.link}-linked machines` : "one machine");
/** A row says its machines in its name where they set it apart: more than one, or a paper with several rows. @param {Paper} p */
export const tagged = (p) => machinesOf(p) > 1 || PAPERS.some((q) => q !== p && q.who === p.who);
/** A row's name. @param {Paper} p */
export const paperName = (p) => p.who + (tagged(p) ? `, ${machinesSay(p)}` : "");
/** How many keys a paper's machines break in a day. @param {Paper} p */
export const perDay = (p) => 86400 / p.s;
/** How many keys a paper's machines break in a year. @param {Paper} p */
export const yearOf = (p) => Math.floor(365 * perDay(p));
/** The papers By time offers as rates, as their places in PAPERS. */
export const RATES = [...PAPERS.keys()].filter((i) => PAPERS[i].rate);
/** By time's axis, in days: an hour to ten years, a fiftieth of a power of ten a step of its curve. */
export const T0 = Math.log10(1 / 24), T1 = Math.log10(3650), TSTEP = 0.02;
/** Its curve's steps, in days. */
export const STEPS = Array.from({ length: Math.round((T1 - T0) / TSTEP) + 1 }, (_, i) => 10 ** (T0 + i * TSTEP));
/** Bits of work left, what-ifs only; an elliptic-curve step priced at about 30 hashes (a guess between 10 and 100). */
export const BITS = [60, 70, 80, 90, 100], STEP = Math.sqrt(10 * 100);
/** The sizes drawn, as powers of ten of a bitcoin: 10,000 sats (under the 60-bit what-if) to a million BTC. */
export const E0 = -4, E1 = 6;

/** What the section says of what it read: the exposed balances' curve (data.js's `exposure`), the dollars of a hash, and
 * the latest block's price and all bitcoin.
 * @param {{ ex: ReturnType<typeof import("./data.js").exposure>, hash: number, price: number, supply: number }} read */
export function firstWords({ ex, hash, price, supply }) {
  const worth = worthAt(price), half = ex.total / 2;
  /** A further key's cost in BTC with `bits` of work left. @param {number} bits */
  const bitsCost = (bits) => (2 ** bits * STEP * hash) / price;
  /** The bits of work a cost in BTC stands for, whole: the what-ifs' pricing turned around. @param {number} x */
  const bitsAt = (x) => Math.round(Math.log2((x * price) / (STEP * hash)));
  /** The exposed bitcoin at a share of it, [least, most], said in full. @param {number[]} part */
  const exposedSay = ([lo, hi]) => (!hi ? "<b>none</b> of the exposed bitcoin" : `<b>${share(lo, hi)}</b> of the exposed bitcoin: ${worth(lo * ex.total, hi * ex.total, supply)}`);
  /** The headline: half the exposed bitcoin, on how few addresses at most (`holding`'s most: the bins it stops in may not
   * settle the count, and the bound keeps one wording, and one room, whether they do or not). */
  const headline = () =>
    `${coins(half)} (${usd(half * price, { digits: 2 })}), half the exposed bitcoin and ${share(half / supply)} of all, sits on at most ${btc.format(ex.holding(0.5)[1])} of ${(ex.addresses / 1e6).toFixed(1)} million addresses`;
  /** What the line says at a cost in BTC (`now`: what `ex.at` gives there): the read as markup, and its words plain for the slider.
   * @param {number} x @param {ReturnType<typeof ex.at>} now */
  const lineRead = (x, now = ex.at(x)) => {
    const bits = `${bitsAt(x)} bits`;
    // (The slider's value, said at every press, is the cost, its bits and the share above it; the read says the rest.)
    const valuetext = `${worth(x)} per further key, about ${bits}: ${now.share[1] ? `addresses holding more hold ${share(now.share[0], now.share[1])} of the exposed bitcoin` : "no address holds more"}`;
    // Past the biggest address nobody holds more, so there's nothing to pay for.
    if (!now.share[1]) return { read: `At <b>${worth(x)}</b> per further key (${bits}), no address holds more.`, valuetext };
    // What they hold beyond their keys' cost, at the least and rounded down, is a one-time cost that surely pays; none is
    // said where it's nothing (the line in the top bin, its average under the line).
    const setup = now.beyond ? ` Breaking all of them would still pay after a one-time cost of up to <b>${usd(now.beyond * price, { digits: 2, rounding: "floor" })}</b>.` : "";
    return { read: `At <b>${worth(x)}</b> per further key (${bits}), breaking any address that holds more would pay. Those addresses hold ${exposedSay(now.share)}.${setup}`, valuetext };
  };
  /** By time: what `d` days at a paper's rate break, the biggest address first: the share of the exposed bitcoin, [least,
   * most], and how many addresses. @param {Paper} p @param {number} d */
  const broken = (p, d) => { const n = Math.floor(perDay(p) * d), [lo, hi] = ex.top(n); return { lo, hi, n }; };
  /** By time's headline at a paper's rate. @param {Paper} p */
  const timeLine = (p) => {
    const n = Math.floor(perDay(p)), said = (/** @type {number} */ d) => { const { lo, hi } = broken(p, d); return share(lo, hi); };
    return `At ${btc.format(n)} ${n === 1 ? "key" : "keys"} a day, biggest first: ${said(1)} of the exposed bitcoin in a day, ${said(7)} in a week, ${said(365)} in a year`;
  };
  /** Time run, in words, never more than has run: a tenth of a unit under 10 ("2.3 hours", "1 day"), whole ones from 10
   * ("23 hours", "45 days"). @param {number} d days */
  const lasted = (d) => {
    const [x, unit] = d < 1 ? [d * 24, "hour"] : d < 60.8 ? [d, "day"] : d < 730 ? [d / 30.4, "month"] : [d / 365, "year"];
    // (A hair over: 10 ** log10(x) can land a hair under x.)
    const n = x < 10 ? Math.floor(x * 10 + 1e-9) / 10 : Math.floor(x + 1e-9);
    return `${n} ${unit}${n === 1 ? "" : "s"}`;
  };
  /** By time's read: what it draws, at a paper's rate, or with a hand on it, what `d` days break.
   * @param {Paper} p @param {number | null} d */
  const timeRead = (p, d) => {
    if (d === null) return `Exposed bitcoin broken over time: <b>${paperName(p)}</b>, ${p.per} a key${p.primed ? " once primed" : ""}`;
    const { lo, hi, n } = broken(p, d), on = n === 1 ? "the biggest address" : `the ${btc.format(n)} biggest addresses`;
    return `<b>After ${lasted(d)}</b>: ${n ? `${share(lo, hi)} of the exposed bitcoin, on ${on}` : "not one key broken yet"}`;
  };
  /** The caption of a paper's mark (the dotted line's own when none is picked), as markup. @param {number | null} i */
  const caption = (i) => {
    const p = i === null ? null : PAPERS[i];
    // (The 2026 times are for a machine primed ahead; the note says for how long that holds.)
    return !p ? "Dotted: how far a year gets, biggest first, at each paper's time per key once the machine runs. Pick a time to read it."
      : `<b>${paperName(p)}</b>: ${p.per} a key${p.primed ? " once primed" : ""}. Running a year, ${machinesOf(p) > 1 ? "they'd" : "it'd"} break the ${btc.format(yearOf(p))} biggest addresses. Those hold ${exposedSay(ex.top(yearOf(p)))}.`;
  };
  /** The room each text keeps (.room), by its element's id: the longest of all it may say, each digit a 0 (the widest):
   * by cost, the read's at every bin of the curve, the caption's of every paper, and the headline's; by time, the
   * headline's and the read's at every rate and every step of its curve. (By cost's longest by its characters was the
   * tallest of its texts at every width 300-600 px in Chromium, WebKit and Gecko, 12-14; by time's read never grew past
   * its room at any step, at 320 and 382 px in Chromium and WebKit, 12-15.) */
  const room = () => {
    const zeroed = (/** @type {string} */ says) => says.replace(/\d/g, "0");
    const length = (/** @type {string} */ says) => says.replace(/<\/?b>/g, "").length;
    const longest = (/** @type {string[]} */ says) => says.map(zeroed).reduce((a, b) => (length(b) > length(a) ? b : a));
    const bins = Array.from({ length: 64 * (E1 - E0) }, (_, i) => 10 ** (E0 + (i + 0.5) / 64));
    const rates = RATES.map((i) => PAPERS[i]);
    return {
      atktlive: longest(rates.map(timeLine)),
      atktread: longest(rates.flatMap((p) => [timeRead(p, null), ...STEPS.map((d) => timeRead(p, d))])),
      atklive: zeroed(headline()),
      atkread: longest(bins.map((x) => lineRead(x).read)),
      atkpaper: longest([null, ...PAPERS.keys()].map(caption)),
    };
  };
  return { ex, bitsCost, bitsAt, headline, lineRead, caption, broken, timeLine, timeRead, room };
}
