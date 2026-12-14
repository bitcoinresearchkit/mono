// The room Exposed's Who'd be first keeps for its texts before its data lands: each text lies over the longest it may
// say, unseen, written between its room markers from the section's own words (website/exposed/first.js, `room`) of a
// server's data, read as the page reads it, so no wording is copied by hand. home.mjs writes them, and with --check
// fails while they aren't what the server's data makes now.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXPOSED = join(dirname(fileURLToPath(import.meta.url)), "..", "website", "exposed");
export const ROOM_PAGE = join(EXPOSED, "index.html");

/** The page with each text's room as Who'd be first says it of `server`'s data. @param {string} page @param {string} server */
export async function withRoom(page, server) {
  // (data.js asks the server it's served from.)
  /** @type {any} */ (globalThis).location = { origin: server };
  const [{ history, year, exposedBalances, exposure, hashCost }, { firstWords }] = await Promise.all([import(join(EXPOSED, "data.js")), import(join(EXPOSED, "first.js"))]);
  const [h, y, served, hash] = await Promise.all([history(), year(), exposedBalances(), hashCost()]);
  const room = firstWords({ ex: exposure(served), hash, price: y.price, supply: h.circulating[h.circulating.length - 1] }).room();
  for (const [id, longest] of Object.entries(room)) {
    const marks = new RegExp(`(<span id="${id}">&nbsp;</span><!-- room -->)[\\s\\S]*?(<!-- /room -->)`);
    if (!marks.test(page)) throw new Error(`no room markers after #${id}`);
    // (A "<" the markup doesn't open a tag with, "<1%", as the source should have it.)
    page = page.replace(marks, (_, open, close) => `${open}<span>${longest.replace(/<(?![a-z/])/g, "&lt;")}</span>${close}`);
  }
  return page;
}
