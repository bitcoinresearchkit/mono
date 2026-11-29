// @ts-check
// Reading the server for the ranking pages' workers (Bottoms, Midlines): JSON asked twice, series in as few bulk asks as
// the server takes, what was read of each kept by day, and the catalog's names. No DOM.

const WAIT = 30000;
/** What the server's bulk route takes in one ask: this many series, and this many of their values in all (it weighs a line's value at 16, and takes 320,000). */
export const MOST = 32, VALUES = 20000;
export const why = (/** @type {unknown} */ error) => (error instanceof Error ? error.message : String(error));
/** A message to the page, handing it `handed` (moved, not copied). */
export const post = (/** @type {any} */ message, /** @type {Transferable[]} */ handed = []) => /** @type {any} */ (self).postMessage(message, handed);
/** A part of what the page shows (a layer), its read said either way: got, or missed and why; the page can ask for it again. @template T @returns {Promise<T | undefined>} */
export const layer = (/** @type {string} */ name, /** @type {Promise<T>} */ made) => made.then((value) => (post({ type: "got", layer: name }), value), (error) => void post({ type: "missed", layer: name, why: why(error) }));
/**
 * What the page asks: a line to see whole (a row tapped), by id, kept until the worker takes lines (`lines`), then
 * handed over in order; and a layer said missed, to read again (`again`).
 */
export function listen() {
  /** @type {string[]} */ const asked = [];
  /** @type {(id: string) => void} */ let line = (id) => void asked.push(id);
  /** @type {(name: string) => void} */ let again = () => {};
  self.onmessage = (/** @type {MessageEvent<{ id: string, again?: string }>} */ { data }) => (data.again ? again(data.again) : line(data.id));
  return {
    lines: (/** @type {(id: string) => void} */ take) => ((line = take), asked.splice(0).forEach(take)),
    again: (/** @type {(name: string) => void} */ take) => void (again = take),
  };
}
/** An ask's JSON, asked once more when it fails (a slow link drops one now and then); a failure says what was asked. */
export async function json(/** @type {string | URL} */ url, /** @type {string} */ what) {
  const once = async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    return response.json();
  };
  return once().catch(once).catch((error) => { throw new Error(`${what}: ${why(error)}`); });
}
/**
 * Series by day, or by week, from `from` up to `to` (to the last when not said), in `ids`' order: a few asks for many
 * lines, not one a line, each ask's handed to `landed` as it lands.
 * @returns {Promise<{ start: number, data: any[] }[]>}
 */
export async function read(/** @type {string[]} */ ids, /** @type {number} */ from, to = Infinity, index = "day1", /** @type {(bodies: { start: number, data: any[] }[], some: string[]) => void} */ landed = () => {}) {
  // (How many days isn't known until the price is read: then, a series an ask.)
  const each = Math.max(1, Math.min(MOST, Math.floor(VALUES / (to - from)))), asks = Array.from({ length: Math.ceil(ids.length / each) }, (_, k) => ids.slice(k * each, (k + 1) * each));
  const answers = asks.map(async (some) => {
    const what = some.length > 1 ? `${some[0]} and ${some.length - 1} more` : some[0];
    const bodies = await json(`/api/series/bulk?series=${some.join(",")}&index=${index}&start=${from}${to < Infinity ? `&end=${to}` : ""}`, what);
    if (!Array.isArray(bodies) || bodies.length !== some.length || !bodies.every((body) => Array.isArray(body?.data))) throw new Error(`${what}: the server's answer couldn't be read`);
    return landed(bodies, some), bodies;
  });
  // (Failing only once every ask is in: a second read asks for what failed, never for what's still on its way.)
  await Promise.allSettled(answers);
  return (await Promise.all(answers)).flat();
}
/** @typedef {{ start: number, data: (number | null)[] }} Body a series' answer: its first index and its values from there */
/**
 * What a worker has read of each series, on the price's `n` days: NaN where nothing was. `draw` reads lines whole from
 * `shown` and hands them to `drawn`; each line once, kept unless it fails: whoever asks for one in flight waits on it too.
 */
export function store(/** @type {number} */ n, /** @type {number} */ shown, /** @type {(lines: { id: string, line: Float64Array }[]) => void} */ drawn) {
  /** @type {Map<string, Float64Array>} */ const got = new Map();
  const put = (/** @type {string} */ id, /** @type {Body} */ body) => {
    const out = got.get(id) ?? new Float64Array(n).fill(NaN);
    for (let i = 0, end = Math.min(body.data.length, n - body.start); i < end; i++) out[body.start + i] = body.data[i] ?? NaN;
    return got.set(id, out), out;
  };
  const fill = async (/** @type {string[]} */ ids, /** @type {number} */ a, /** @type {number} */ b) => (await read(ids, a, b)).forEach((body, i) => put(ids[i], body));
  /** @type {Map<string, Promise<void>>} */ const whole = new Map();
  const draw = (/** @type {string[]} */ ids) => {
    const more = ids.filter((id) => !whole.has(id));
    if (more.length) {
      const reading = fill(more, shown, n).then(() => drawn(more.map((id) => ({ id, line: /** @type {Float64Array} */ (got.get(id)).slice() }))), (error) => { throw (more.forEach((id) => whole.delete(id)), error); });
      more.forEach((id) => whole.set(id, reading));
    }
    return Promise.all(ids.map((id) => whole.get(id))).then(() => {});
  };
  return { got: (/** @type {string} */ id) => /** @type {Float64Array} */ (got.get(id)), put, fill, draw };
}
/** The price's candles on its `n` days from `from` (open, high and low, NaN where none), for a view zoomed in: a layer, posted as "candles". Read last, off the first paint. */
export const candles = (/** @type {number} */ n, /** @type {number} */ from) => layer("candles", read(["price_ohlc"], from).then(([ohlc]) => {
  const columns = [0, 1, 2].map(() => new Float64Array(n).fill(NaN));
  ohlc.data.forEach((day, i) => { if (day) for (let k = 0; k < 3; k++) columns[k][ohlc.start + i] = day[k]; });
  post({ type: "candles", open: columns[0], high: columns[1], low: columns[2] }, columns.map((c) => c.buffer));
}));
/** The series the server serves whose names contain one of `named`: its catalog list, read a page an ask for each (the first says how many there are). */
export async function catalog(/** @type {string[]} */ named) {
  const read = async (/** @type {string} */ q) => {
    const page = async (/** @type {number} */ k) => {
      const body = await json(`/api/series/list?q=${encodeURIComponent(q)}&page=${k}`, `the series list of "${q}", page ${k}`);
      if (!Array.isArray(body?.series)) throw new Error(`the series list of "${q}", page ${k}: the server's answer couldn't be read`);
      return body;
    };
    const first = await page(0), names = [first, ...(await Promise.all(Array.from({ length: first.max_page }, (_, k) => page(k + 1))))].flatMap((body) => body.series);
    // (A server updated between two pages would shift them: what was read then isn't its list.)
    if (new Set(names).size !== first.total_count) throw new Error(`the series list of "${q}" changed while it was read: ${names.length} names of ${first.total_count}`);
    return names;
  };
  return new Set((await Promise.all(named.map(read))).flat());
}
