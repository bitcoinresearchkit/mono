// @ts-check
// The page's reading and measuring, off the main thread, in the order the eye waits on: the numbers stored with the
// page (shown at once), the price (the chart starts on it; beside it the server's catalog, which says what the lines
// are), the closest line by the numbers and any the page asks for (the chart draws them), every candidate by week (the
// chart's crowd), and last the price's candles. The numbers are of the registered days, which are past, so they're
// made once, at a release, when none is stored (scripts/home.mjs), never on a visit. Every ask is tried twice. The page
// fails only without the price or the numbers: the closest line, the crowd or the candles failing (the catalog too,
// which only the crowd needs once the numbers are stored) is a layer, left out and said, and read again when the page
// asks; "done" once each is in or said.

import { PRICE, SHOWN, EVE, TO, NAMED, weekOf, midLines, candidate, board, ranking } from "./study.js";
import { why, json, read, catalog, store, post, layer, listen, candles } from "../assets/lines/read.js";

/** The numbers stored with the page at its release: shown at once, and all a visit shows. @returns {Promise<import("./study.js").Board>} */
async function stored() {
  const b = await json(new URL("./ranking.json", import.meta.url), "ranking.json");
  if (b?.day !== TO || !Array.isArray(b?.rows) || !Array.isArray(b?.unranked)) throw new Error("it isn't the ranking of the registered days");
  return b;
}
const heard = listen();

async function main() {
  let names = catalog(NAMED);
  // (Read beside the price but awaited after it: its failure is said once, where it's awaited.)
  names.catch(() => {});
  /** The lines, from the catalog; read again only if it failed. */
  const lined = (again = false) => (again && (names = names.catch(() => catalog(NAMED))), names.then(midLines));
  const known = stored().then((b) => (post({ type: "ranked", live: false, ...b }), b), (error) => (post({ type: "unstored", why: why(error) }), null));
  const [price] = await read([PRICE], 0), n = price.start + price.data.length, last = n - 1;
  // (Each line the chart draws is read whole, from the first day shown. One that fails can be asked again.)
  const { got, put, fill, draw } = store(n, SHOWN, (lines) => post({ type: "lines", lines }, lines.map((l) => l.line.buffer)));
  const close = put(PRICE, price);
  post({ type: "price", close: close.slice() });
  heard.lines((id) => void draw([id]).catch((error) => post({ type: "unread", id, why: why(error) })));
  // (The numbers: stored, or with none stored every line read over the registered days.)
  const numbers = known.then(async (b) => {
    if (b) return b;
    if (last < TO) throw new Error("the server's data doesn't reach the registered days' end yet");
    const made = await lined();
    await fill(made.map((m) => m.id), EVE, TO + 1);
    const live = board(close, made, got);
    return post({ type: "ranked", live: true, ...live }), live;
  });
  const named = () => layer("named", numbers.then((b) => draw([ranking(b.rows)[0].row.id])));
  // (Every candidate by week, the chart's crowd, each ask's lines sent as they land; read again, only those not sent.)
  const from = weekOf(SHOWN), weeks = weekOf(last) - from + 1, sent = new Set();
  const send = (/** @type {import("../assets/lines/read.js").Body[]} */ bodies, /** @type {string[]} */ some) => {
    some.forEach((id) => sent.add(id));
    const values = new Float32Array(bodies.length * weeks).fill(NaN);
    bodies.forEach((body, k) => values.set(body.data.map((v) => v ?? NaN), k * weeks + body.start - from));
    post({ type: "crowd", from, weeks, values }, [values.buffer]);
  };
  const crowd = (again = false) => layer("crowd", lined(again).then((made) => read(made.filter(candidate).map((m) => m.id).filter((id) => !sent.has(id)), from, from + weeks, "week1", send)));
  const candled = () => candles(n, SHOWN);
  heard.again((name) => void { named, crowd: () => crowd(true), candles: candled }[/** @type {"named" | "crowd" | "candles"} */ (name)]());
  const settled = Promise.all([named(), crowd()]);
  await numbers, await settled;
  await candled();
  post({ type: "done" });
}
main().catch((error) => post({ type: "failed", why: why(error) }));
