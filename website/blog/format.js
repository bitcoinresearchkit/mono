// @ts-check
// How a post writes a served value, by the name its `format` attribute gives, and back: one table, read by scripts/blog.mjs when
// it checks a post's numbers against the server and by the page when it writes one in. Shares and dollars are said by
// bitcoin-amount, as on every page. Also the colours a chart's lines take, which bound how many lines it draws.

import { share, usd } from "../modules/bitcoin-amount/index.js";

const thousands = (/** @type {number} */ v) => Math.round(v).toLocaleString("en-US");
/** A number's sign as the blog writes it, U+2212: −7.2%. @param {string} text */
export const minus = (text) => text.replace("-", "−");

/** @type {Record<string, (v: number) => string>} */
export const FORMATS = {
  /** A percent, served in percents: 32.0%, never rounded to all or none (>99.9%, <0.1%); below zero signed, −7.2% */
  pct: (v) => (v < 0 ? "−" : "") + share(Math.abs(v) / 100, Math.abs(v) / 100, 1),
  /** Dollars to three figures, a trailing zero kept so every value of a series reads alike: $306B, $1.87B, $61.0K */
  usd: (v) => `${v < 0 ? "−" : ""}${usd(Math.abs(v)).replace(/[\d.]+/, (n) => Number(n).toPrecision(3))}`,
  /** A change in dollars, signed: +$148, −$10.8K */
  dusd: (v) => `${v < 0 ? "−" : "+"}${FORMATS.usd(Math.abs(v))}`,
  /** An amount of bitcoin: 6.44M BTC from a million up, else to the thousand, 751,000 BTC. */
  btc: (v) => minus(Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M BTC` : `${thousands(Math.round(v / 1000) * 1000)} BTC`),
  /** A change in bitcoin, signed: +12,000 BTC, −751,000 BTC */
  dbtc: (v) => (v > 0 ? "+" : "") + FORMATS.btc(v),
  /** A change in bitcoin, in words, as prose says one: down 831,000 BTC, up 12,000 BTC */
  movebtc: (v) => `${v < 0 ? "down" : "up"} ${FORMATS.btc(Math.abs(v))}`,
  /** A count, whole: 46,953 */
  count: (v) => minus(thousands(v)),
  /** A change in a count, signed: +4,654, −12 */
  dcount: (v) => minus(`${v > 0 ? "+" : ""}${thousands(v)}`),
  /** A plain ratio, to two places: 1.23 */
  ratio: (v) => minus(v.toFixed(2)),
  /** A change in a share, in points: +0.3 pt */
  dpct: (v) => minus(`${v > 0 ? "+" : ""}${v.toFixed(1)} pt`),
  /** A change as a part of where it started, signed: −14.9% (a value-of's change between two days, changeOf's) */
  relative: (v) => minus(`${v > 0 ? "+" : ""}${v.toFixed(1)}%`),
};

/** A value-of's change from one day's value to another's as its format says it: by how much, or with `relative` by what part of where it started. @param {string} fmt @param {number} from @param {number} to */
export function changeOf(fmt, from, to) {
  if (fmt !== "relative") return to - from;
  if (!from) throw new Error(`a change from 0 has no relative size (format="relative" from ${from} to ${to})`);
  return (to / from - 1) * 100;
}

/** Each line of a chart in order: its colour (style.css's), and its name's, the same as words on the ground (the orange's own is 3.0:1 on white). */
export const LINES = [{ line: "--c1", name: "--live" }, { line: "--c2", name: "--c2" }];

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A day as the blog writes one, in its prose and on its charts' axes: "Dec 13", "Dec 13, 2026" with its year. @param {number} ms @param {boolean} [year] */
export const dated = (ms, year = false) => (year ? DATE : DAY).format(ms);

/** A format by name, or an error naming it. @param {string} name */
export function format(name) {
  if (!Object.hasOwn(FORMATS, name)) throw new Error(`no format "${name}" (the formats: ${Object.keys(FORMATS).join(", ")})`);
  return FORMATS[name];
}

/** Each format a lead chart can take, with the format its since line says a change in: one with a change format. */
export const CHANGES = /** @type {Record<string, (v: number) => string>} */ (Object.fromEntries(Object.keys(FORMATS).flatMap((name) => (FORMATS[`d${name}`] ? [[name, FORMATS[`d${name}`]]] : []))));

/**
 * A since line's live words, after the value as written: " · unchanged since" while the latest value reads as written
 * or its change rounds to none (6.36M BTC to 6.37M by 400 BTC isn't "+0 BTC"), else " · now 31.4%, −0.2 pt", the
 * change since written, its dot kept on the line before it. A latest value older than the running day (at a day's
 * turn, or the series stalled) says its day, so an old value never reads as current: " · unchanged as of Dec 13",
 * " · now 31.4% as of Dec 13, −0.2 pt". As HTML: the value in <b>. blog.js writes them; blog.mjs holds their room.
 * @param {string} fmt the line's format, one of CHANGES @param {number} then @param {number} now
 * @param {string} [day] the day of `now` when it isn't the running day's, "Dec 13"
 */
export function sinceNow(fmt, then, now, day = "") {
  const f = format(fmt), change = CHANGES[fmt], of = day && ` as of ${day}`;
  if (!Object.hasOwn(CHANGES, fmt)) throw new Error(`format "${fmt}" has no change format (a lead is one of ${Object.keys(CHANGES).join(", ")})`);
  return `\u00a0· ${f(then) === f(now) || !written(change(now - then)) ? (of ? `unchanged${of}` : "unchanged since") : `<span class="change">now <b>${f(now).replace("<", "&lt;")}</b>${of}, ${change(now - then)}</span>`}`;
}

/** A served series' id, as a pattern. */
export const ID = "[a-z0-9_]+";
/** A day, YYYY-MM-DD, as a pattern. */
export const ISO_DAY = String.raw`\d{4}-\d\d-\d\d`;
const VALUE_OF = new RegExp(String.raw`^(${ID})@(${ISO_DAY})(?:\.\.(${ISO_DAY})(?:~(\d+)(min)?)?)?$`);

/**
 * What a `value-of` names: a series at a day ("id@2026-12-03"), its change from one day to another
 * ("id@2026-12-05..2026-12-12"), or of its changes over `span` days, one ending on each day from one day to another,
 * the median ("id@2025-12-03..2026-12-02~9": a typical nine days in that year) or the least ("…~7min": the largest
 * seven-day fall).
 * @param {string} spec
 */
export function parseValueOf(spec) {
  const m = VALUE_OF.exec(spec);
  if (!m) throw new Error(`value-of="${spec}": not "id@YYYY-MM-DD", "id@YYYY-MM-DD..YYYY-MM-DD" or "id@YYYY-MM-DD..YYYY-MM-DD~DAYS[min]"`);
  return { id: m[1], from: m[2], to: m[3] ?? null, span: m[4] ? Number(m[4]) : null, least: !!m[5] };
}

const SCALE = { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
/**
 * A number as a post writes it, read back: 32.0% is 32, −7.2% is −7.2, 6.44M BTC is 6,440,000, −834,000 BTC and down 834,000 BTC are
 * −834,000, $61.2K is 61,200, −$148 is −148; a share never rounded to all or none at its bound, >99.9% is 99.9.
 * @param {string} text
 */
export function written(text) {
  const m = /^(?:(up|down) )?([+−-]?)[<>]?\$?([\d,.]+)([KMBT]?)/.exec(text.trim());
  if (!m) throw new Error(`"${text}": not a number as a post writes one`);
  return (m[1] === "down" || m[2] === "−" || m[2] === "-" ? -1 : 1) * Number(m[3].replaceAll(",", "")) * SCALE[/** @type {keyof typeof SCALE} */ (m[4])];
}
