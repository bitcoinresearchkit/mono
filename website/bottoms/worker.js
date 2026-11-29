// @ts-check
// The page's reading and measuring, off the main thread, in the order the eye waits on: the ranking stored with the
// page (shown at once, its bottoms with it), the price (the chart starts on it; beside it the server's catalog, which
// says what the lines are), the line that gates the running cycle's bottom over that fall (today's bottoms), the first
// three lines whole and any the page asks for (the chart draws them), every line by week (the chart's crowd, drawn as
// it lands), every line on the days it may be held to (today's ranking, which only confirms or replaces the stored one;
// with the crowd's weeks it says which lines are ceilings), and last the price's candles. Every ask is tried twice.
// The page fails only without the price, today's bottoms or today's ranking: what fails past that is a layer, left out
// and said, and read again when the page asks.

import { PRICE, EPOCH, GATE, SHOWN, NAMED, weekOf, lowsOf, mayCount, bottomLines, spans, stale, ranking, ceiling } from "./study.js";
import { MOST, VALUES, why, json, read, catalog, store, post, layer, listen } from "../assets/lines/read.js";

/** The ranking stored with the page at its release (scripts/home.mjs writes it from the release's server): shown at once, and where its reads start. @returns {Promise<import("./study.js").Board>} */
async function stored() {
  const board = await json(new URL("./ranking.json", import.meta.url), "ranking.json");
  if (!Array.isArray(board?.lows) || !Array.isArray(board?.ranked) || !Array.isArray(board?.ceilings)) throw new Error("it isn't a ranking");
  // (JSON has no Infinity: a line with no value at a bottom has its worst written as null.)
  for (const r of board.ranked) r.worst ??= Infinity;
  return board;
}
/** @typedef {"lines" | "crowd" | "ceilings" | "candles"} Layer a part of the page past today's ranking */
const heard = listen();

async function main() {
  const named = catalog(NAMED);
  // (Read beside the price but awaited after it: its failure is said once, where it's awaited, not first as an unhandled rejection.)
  named.catch(() => {});
  // (Without the stored ranking nothing is known ahead: that is said, and today's is read in full.)
  const known = stored().then((board) => (post({ type: "ranked", live: false, ...board }), board), (error) => (post({ type: "unstored", why: why(error) }), null));
  const [price, epochs] = await read([PRICE, EPOCH], 0), n = price.start + price.data.length, last = n - 1;
  // (The chart draws the first three over every day it shows, and a line the page asks for, each read whole.)
  const { got, put, fill, draw } = store(n, SHOWN, (lines) => post({ type: "lines", lines }, lines.map((l) => l.line.buffer)));
  /** Spans of many lines in a few asks: those of one fall together, by their last day, each ask as many as the server takes. */
  const spanned = async (/** @type {ReturnType<typeof spans>} */ plan) => {
    /** @type {ReturnType<typeof spans>[]} */ const asks = [];
    for (const s of plan.toSorted((a, b) => a.from - b.from || a.to - b.to)) {
      const ask = asks.at(-1);
      if (ask && ask[0].from === s.from && ask.length < MOST && (ask.length + 1) * (s.to - s.from + 1) <= VALUES) ask.push(s);
      else asks.push([s]);
    }
    await Promise.all(asks.map((ask) => fill(ask.map((s) => s.id), ask[0].from, /** @type {{ to: number }} */ (ask.at(-1)).to + 1)));
  };
  const close = put(PRICE, price), epoch = put(EPOCH, epochs);
  post({ type: "price", close: close.slice() });
  // (Every fall that may count is known before the gate is, so no span waits on it. Of the gate, `bottoms` asks only
  // the running fall, from its high to today: read ahead on its own, and left out of the ranking's spans.)
  const may = mayCount(close, epoch), running = may.find((l) => l.open);
  const gated = fill([GATE], running?.peak ?? last, n);
  /** Today's bottoms, worked out and posted as the gate lands (after the stored ranking, whose bottoms the page shows till then). */
  const bottomed = Promise.all([gated, known]).then(() => {
    const found = lowsOf(close, epoch, got(GATE));
    post({ type: "lows", ...found });
    return found.lows;
  });
  bottomed.catch(() => {});
  // (The stored ranking's first three are read not waiting for the catalog, as the stored ranking is of the same release
  // as the server it's served with; ahead of the ranking's reads. One that fails can be asked again.)
  const firstOf = (/** @type {import("./study.js").Ranked[]} */ ranked) => ranked.slice(0, 3).map((r) => r.row.id);
  heard.lines((id) => void draw([id]).catch((error) => post({ type: "unread", id, why: why(error) })));
  // (A stored line the server stopped serving since the release it was written before is read again, as today's first
  // three, once ranked: the stored ranking only starts the reads, the catalog says what is served.)
  const drawn = known.then((board) => draw(firstOf(board?.ranked ?? []))).catch(() => {});
  const made = bottomLines(await named), ids = made.map((l) => l.id), board = await known;
  // (Every line by week, the chart's crowd, each ask's lines sent as they land: asked
  // once the first three are drawn, so they don't share a slow link with them, and before the ranking's spans, as the
  // stored ranking already shows. A week's value is its last day's.)
  const from = weekOf(SHOWN), weeks = weekOf(last) - from + 1;
  /** Every line's weeks, by id, as they land. @type {Map<string, { start: number, data: (number | null)[] }>} */
  const weekly = new Map();
  const send = (/** @type {{ start: number, data: (number | null)[] }[]} */ bodies, /** @type {string[]} */ some) => {
    some.forEach((id, k) => weekly.set(id, bodies[k]));
    const values = new Float32Array(bodies.length * weeks).fill(NaN);
    bodies.forEach((body, k) => values.set(body.data.map((v) => v ?? NaN), k * weeks + body.start - from));
    post({ type: "crowd", from, weeks, values }, [values.buffer]);
  };
  /** The weeks not read yet: all of them first, what failed when asked again. */
  const crowd = () => read(ids.filter((id) => !weekly.has(id)), from, from + weeks, "week1", send);
  const first = drawn.then(crowd);
  // (Awaited where it's needed: a failure is said there, once.)
  first.catch(() => {});
  const plan = spans(may, ids, board);
  // (Beside the first three, not after them: held back, the ranking would wait on their bytes on a slow link.)
  const [lows] = await Promise.all([bottomed, spanned(plan.filter((s) => s.id !== GATE || s.from !== running?.peak))]);
  const all = made.map((m) => ({ ...m, line: got(m.id) }));
  /** Today's ranking without the lines taken as ceilings, its stale spans read through first. */
  const rank = async (/** @type {Set<string>} */ ceilings) => {
    const ranked = ranking(close, lows, all.filter((l) => !ceilings.has(l.id))), rest = stale(lows, plan, ranked);
    if (!rest.length) return ranked;
    await spanned(rest);
    return ranking(close, lows, all.filter((l) => !ceilings.has(l.id)));
  };
  const said = (/** @type {Set<string>} */ ceilings, /** @type {import("./study.js").Ranked[]} */ ranked) => post({ type: "ranked", live: true, day: last, lows, ranked, ceilings: made.filter((m) => ceilings.has(m.id)) });
  // (Ceilings as the stored ranking has them until the crowd's weeks say: they change only as weeks add up.)
  let ceilings = new Set(board?.ceilings.map((m) => m.id)), ranked = await rank(ceilings);
  said(ceilings, ranked);
  const closest = () => layer("lines", drawn.then(() => draw(firstOf(ranked))));
  /** Which lines are ceilings, by the crowd's weeks: "settled" says the ones now ranked without are today's. */
  const settle = async () => {
    const today = new Set(ids.filter((id) => { const { data, start } = /** @type {{ start: number, data: (number | null)[] }} */ (weekly.get(id)); return ceiling(close, data, start); }));
    if (today.size === ceilings.size && [...today].every((id) => ceilings.has(id))) return void post({ type: "settled" });
    const again = await rank(today);
    (ceilings = today), (ranked = again), said(ceilings, ranked), post({ type: "settled" });
    await closest();
  };
  /** The crowd, then today's ceilings once it's whole. */
  const judge = async (reading = crowd()) => { if (await layer("crowd", reading)) await layer("ceilings", settle()); };
  /** The price as candles, for a view zoomed in: a column each. */
  const candled = () => layer("candles", read(["price_ohlc"], SHOWN).then(([ohlc]) => {
    const candles = [0, 1, 2].map(() => new Float64Array(n).fill(NaN));
    ohlc.data.forEach((day, i) => { if (day) for (let k = 0; k < 3; k++) candles[k][ohlc.start + i] = day[k]; });
    post({ type: "candles", open: candles[0], high: candles[1], low: candles[2] }, candles.map((c) => c.buffer));
  }));
  heard.again((name) => void { lines: closest, crowd: judge, ceilings: judge, candles: candled }[/** @type {Layer} */ (name)]());
  const redrawn = closest();
  await judge(first);
  await redrawn;
  await candled();
  // (Every layer in or said missed: nothing more is on its way unless the page asks.)
  post({ type: "done" });
}
main().catch((error) => post({ type: "failed", why: why(error) }));
