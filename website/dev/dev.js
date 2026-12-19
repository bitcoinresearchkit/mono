// /dev/: what the page's parts share: timed calls, number words, shapes, and the series tree.

/** The host every shown address names: this page's own, as it calls its own origin (a self-hosted copy shows itself);
 * in the share card (data-card on the root, set by home.mjs), the site's, whatever address the card is shot at. */
export const HOST = document.documentElement.hasAttribute("data-card") ? "bitview.space" : location.host;

/** @typedef {{ family: string, indexes: readonly string[] }} Entry */

/**
 * Every series the client knows, by id, with its family (the tree's first level) and indexes. The client is a large
 * module that only the series part needs, so it loads on the first call, after the first screen's calls.
 * @type {() => Promise<Map<string, Entry>>}
 */
export const tree = (() => {
  /** @type {Promise<Map<string, Entry>> | null} */
  let built = null;
  return () =>
    (built ??= import("/modules/bitview-client/index.js").then(({ BitviewClient }) => {
      const client = new BitviewClient({ baseUrl: location.origin });
      /** @type {Map<string, Entry>} */
      const map = new Map();
      const walk = (/** @type {any} */ node, /** @type {string | null} */ family) => {
        for (const [key, value] of Object.entries(node)) {
          if (!value || typeof value !== "object") continue;
          if (typeof value.name === "string" && typeof value.indexes === "function") {
            if (!map.has(value.name)) map.set(value.name, { family: family ?? key, indexes: value.indexes() });
          } else walk(value, family ?? key);
        }
      };
      walk(client.series, null);
      return map;
    }));
})();

/** @param {Map<string, Entry>} map @param {string} name @param {string} index */
export const has = (map, name, index) => map.get(name)?.indexes.includes(index) ?? false;

// The browser keeps 250 timing entries by default; past that, new calls would go untimed (or read an older entry for
// the same URL) on a page left open for hours.
performance.addEventListener("resourcetimingbufferfull", () => performance.clearResourceTimings());

/**
 * A call on the page's own origin, timed as the browser saw it (request start to last byte) and as the server
 * reports it (`x-response-time`, always in microseconds).
 * @param {string} path
 * @param {RequestInit} [init] a POST's method, headers and body
 * @returns {Promise<{ body: any, ms: number, start: number, end: number, server: number | null }>}
 */
export async function timed(path, init) {
  const started = performance.now();
  // A call that never answers ends here, so the page's first screen never waits on it for good.
  const response = await fetch(path, { ...init, signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  if (!response.ok) {
    const said = (() => { try { return JSON.parse(text).error.message; } catch { return text.slice(0, 120); } })();
    throw new Error(`${path}: ${response.status} ${said}`);
  }
  const body = JSON.parse(text);
  const entry = /** @type {PerformanceResourceTiming | undefined} */ (performance.getEntriesByName(new URL(path, location.href).href).at(-1));
  // From the request going out to its last byte: the page sends several calls at once, and the time one waits in the
  // browser's queue for a connection is the page's, not the call's.
  const timedEntry = entry && entry.responseEnd > 0 ? entry : null;
  const start = timedEntry ? timedEntry.requestStart || timedEntry.startTime : started;
  const end = timedEntry ? timedEntry.responseEnd : performance.now();
  const header = /^(\d+)us$/.exec(response.headers.get("x-response-time") ?? "");
  return { body, ms: end - start, start, end, server: header ? Number(header[1]) / 1000 : null };
}

/** @param {number} ms */
export const duration = (ms) => (ms < 1 ? `${Math.max(1, Math.round(ms * 1000))} µs` : ms < 10 ? `${ms.toFixed(1)} ms` : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

/**
 * Many series at one index in as few bulk calls as the server's caps allow (32 names, 2048 bytes a call).
 * @param {string[]} names ids that all have `index`
 * @param {string} index
 * @param {string} [range] extra query, e.g. "&start=-2"
 */
export async function bulk(names, index, range = "") {
  /** @type {string[][]} */
  const batches = [];
  for (const name of names) {
    const last = batches.at(-1);
    if (last && last.length < 32 && last.join(",").length + name.length + 1 <= 2048) last.push(name);
    else batches.push([name]);
  }
  const started = performance.now();
  const answers = await Promise.all(batches.map((batch) => timed(`/api/series/bulk?series=${batch.join(",")}&index=${index}${range}`)));
  const series = answers.flatMap((answer, i) => /** @type {any[]} */ (answer.body).map((one, j) => ({ name: batches[i][j], ...one })));
  return { series, calls: batches.length, ms: performance.now() - started, values: series.reduce((sum, one) => sum + one.data.length, 0) };
}

/** @param {string} q @param {number} limit */
export const search = async (q, limit) => /** @type {string[]} */ ((await timed(`/api/series/search?q=${encodeURIComponent(q)}&limit=${limit}`)).body);

export const grouped = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const plain = (/** @type {number} */ v) => (Math.abs(v) >= 1e5 ? compact.format(v) : Math.abs(v) >= 100 ? grouped.format(Math.round(v)) : Number(v.toPrecision(4)).toString());
const SI = ["", "k", "M", "G", "T", "P", "E", "Z", "Y"];

/** A value in words for its server type. @param {number | null} v @param {string} type */
export function worded(v, type) {
  if (v == null || !Number.isFinite(v)) return "none";
  switch (type) {
    case "Dollars":
    case "Cents":
      return `${v < 0 ? "-" : ""}$${plain(Math.abs(type === "Cents" ? v / 100 : v))}`;
    case "Bitcoin":
      return `${plain(v)} BTC`;
    case "Sats":
      return `${plain(v)} sats`;
    case "Percent":
      return `${Number(v.toPrecision(3))}%`;
    case "Multiple":
    case "Ratio":
      return `${Number(v.toPrecision(3))}×`;
    case "Hashrate": {
      const k = Math.min(SI.length - 1, Math.max(0, Math.floor(Math.log10(Math.abs(v) || 1) / 3)));
      return `${Number((v / 1000 ** k).toPrecision(3))} ${SI[k]}H/s`;
    }
    case "Timestamp":
      return new Date(v * 1000).toISOString().slice(0, 16).replace("T", " ");
    case "FeeRate":
      return `${Number(v.toPrecision(3))} sat/vB`;
    default:
      return plain(v);
  }
}

/** Fewer values than this draw a stub, not a shape: two years of months. */
const FEWEST = 24;

/**
 * A series' values scaled to 0..1 from where it starts (its first non-zero value): logarithmic when it is positive
 * throughout and spans more than 30×, so a price's early years still show. Null where a value is missing, and null
 * in all when it has fewer than FEWEST values.
 * @param {(number | null)[]} data
 * @returns {{ from: number, ys: (number | null)[] } | null}
 */
export function shape(data) {
  const from = data.findIndex((v) => v != null && v !== 0);
  if (from < 0) return null;
  const values = data.slice(from);
  let min = Infinity, max = -Infinity, count = 0;
  for (const v of values) if (v != null && Number.isFinite(v)) (min = Math.min(min, v)), (max = Math.max(max, v)), count++;
  if (!(max > min) || count < FEWEST) return null;
  const log = min > 0 && max / min > 30;
  const f = log ? Math.log : (/** @type {number} */ v) => v;
  const lo = f(min), span = f(max) - lo;
  return { from, ys: values.map((v) => (v == null || !Number.isFinite(v) ? null : (f(v) - lo) / span)) };
}

/** A line's unbroken stretches, as [first, end) index pairs: every line breaks at a missing value, never bridging it. */
export function runs(/** @type {(number | null)[]} */ ys) {
  /** @type {[number, number][]} */
  const out = [];
  let first = -1;
  ys.forEach((y, i) => {
    if (y != null) {
      if (first < 0) first = i;
    } else if (first >= 0) {
      out.push([first, i]);
      first = -1;
    }
  });
  if (first >= 0) out.push([first, ys.length]);
  return out;
}

/**
 * SVG path data for a shape in a w×h box (y up): its line, and the fill under it, each broken at missing values.
 * @param {(number | null)[]} ys @param {number} w @param {number} h
 */
export function paths(ys, w, h) {
  const step = ys.length > 1 ? w / (ys.length - 1) : 0;
  let line = "", area = "";
  for (const [first, end] of runs(ys)) {
    let stretch = "";
    for (let i = first; i < end; i++) stretch += `L${(i * step).toFixed(1)},${(h - /** @type {number} */ (ys[i]) * h).toFixed(1)}`;
    line += `M${stretch.slice(1)}`;
    area += `M${(first * step).toFixed(1)},${h}${stretch}L${((end - 1) * step).toFixed(1)},${h}Z`;
  }
  return { line, area };
}

/**
 * The longest stretch, in steps, along which a straight chord stays within `tol` of every value: a ruled line rather
 * than a shape. Each start keeps the slopes its chord may take as an interval and stops once it empties, so this is
 * quadratic at worst and near linear on a wavy line.
 * @param {(number | null)[]} ys
 * @param {number} tol
 */
export function straightest(ys, tol) {
  let most = 0;
  for (let i = 0; i < ys.length; i++) {
    const y0 = ys[i];
    if (y0 == null) continue;
    let lo = -Infinity, hi = Infinity;
    for (let k = i + 1; k < ys.length; k++) {
      const y = ys[k];
      if (y == null) break;
      const slope = (y - y0) / (k - i);
      if (slope >= lo && slope <= hi) most = Math.max(most, k - i);
      lo = Math.max(lo, (y - y0 - tol) / (k - i));
      hi = Math.min(hi, (y - y0 + tol) / (k - i));
      if (lo > hi) break;
    }
  }
  return most;
}

/** How far a shape travels up and down in all, in its own heights: about 1 for a steady climb, 20+ for monthly noise. */
export const travel = (/** @type {(number | null)[]} */ ys) => {
  let sum = 0, prev = null;
  for (const y of ys) if (y != null) (prev != null && (sum += Math.abs(y - prev))), (prev = y);
  return sum;
};

/** A shape's largest move within `span` steps, in its own heights: near 1 when it goes from floor to ceiling at once. */
export const leap = (/** @type {(number | null)[]} */ ys, span = 1) => {
  let most = 0;
  ys.forEach((y, i) => {
    for (let k = i + 1; y != null && k <= i + span && k < ys.length; k++) if (ys[k] != null) most = Math.max(most, Math.abs(/** @type {number} */ (ys[k]) - y));
  });
  return most;
};
