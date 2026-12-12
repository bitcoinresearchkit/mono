// @ts-check
// How a post writes a served value, by the name its `format` attribute gives, and back: one table, read by scripts/blog.mjs when
// it checks a post's numbers against the server and by the page when it writes one in.

const thousands = (/** @type {number} */ v) => Math.round(v).toLocaleString("en-US");
const minus = (/** @type {string} */ text) => text.replace("-", "−");

/** @type {Record<string, (v: number) => string>} */
export const FORMATS = {
  /** A share: 32.0% */
  pct: (v) => `${v.toFixed(1)}%`,
  /** An amount of bitcoin: 6.44M BTC from a million up, else to the thousand, 751,000 BTC. */
  btc: (v) => minus(Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M BTC` : `${thousands(Math.round(v / 1000) * 1000)} BTC`),
  /** A change in bitcoin, signed: +12,000 BTC, −751,000 BTC */
  dbtc: (v) => (v > 0 ? "+" : "") + FORMATS.btc(v),
  /** A change in a share, in points: +0.3 pt */
  dpct: (v) => minus(`${v > 0 ? "+" : ""}${v.toFixed(1)} pt`),
};

/** A format by name, or an error naming it. @param {string} name */
export function format(name) {
  const f = FORMATS[name];
  if (!f) throw new Error(`no format "${name}" (the formats: ${Object.keys(FORMATS).join(", ")})`);
  return f;
}

/**
 * What a `value-of` names: a series at a day ("id@2026-12-03"), or its change from one day to another
 * ("id@2026-12-05..2026-12-12").
 * @param {string} spec
 */
export function parseValueOf(spec) {
  const m = /^([a-z0-9_]+)@(\d{4}-\d\d-\d\d)(?:\.\.(\d{4}-\d\d-\d\d))?$/.exec(spec);
  if (!m) throw new Error(`value-of="${spec}": not "id@YYYY-MM-DD" or "id@YYYY-MM-DD..YYYY-MM-DD"`);
  return { id: m[1], from: m[2], to: m[3] ?? null };
}

/** A number as a post writes it, read back: 32.0% is 32, 6.44M BTC is 6,440,000, −834,000 BTC is −834,000. @param {string} text */
export function written(text) {
  const m = /^([+−-]?)([\d,.]+)(M?)/.exec(text.trim());
  if (!m) throw new Error(`"${text}": not a number as a post writes one`);
  return (m[1] === "+" || !m[1] ? 1 : -1) * Number(m[2].replaceAll(",", "")) * (m[3] ? 1e6 : 1);
}
