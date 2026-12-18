// The room Exposed's Who'd be first keeps for its texts before its data lands, written between its room markers from
// the section's own words (website/exposed/first.js, `room`) of a server's data, so no wording is copied by hand; and the
// papers' lines of its Sources, from papers.js's rows (withPapers: no server's data, so a stale one fails a check).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXPOSED = join(dirname(fileURLToPath(import.meta.url)), "..", "website", "exposed");
export const ROOM_PAGE = join(EXPOSED, "index.html");

/** The page with its Sources' papers lines from the papers' own rows, so a paper's date and link are typed once.
 * @param {string} page */
export async function withPapers(page) {
  const { citations } = await import(join(EXPOSED, "papers.js"));
  const papers = /(<!-- papers -->\n)[\s\S]*?( *<!-- \/papers -->)/;
  if (!papers.test(page)) throw new Error("no papers markers in the Sources");
  return page.replace(papers, (_, open, close) => `${open}${citations().map((/** @type {string} */ li) => `        ${li}\n`).join("")}${close}`);
}

/** The page with each text's room as Who'd be first says it of `server`'s data. @param {string} page @param {string} server */
export async function withRoom(page, server) {
  // (data.js asks the server it's served from, read as it loads.)
  const g = /** @type {any} */ (globalThis), had = g.location;
  g.location = { origin: server };
  const [{ history, year, exposedBalances, exposure, halfAddresses, hashCost }, { firstWords }] = await Promise.all([import(join(EXPOSED, "data.js")), import(join(EXPOSED, "first.js"))]).finally(() => (had ? (g.location = had) : delete g.location));
  const [h, y, served, hash, fewest] = await Promise.all([history(), year(), exposedBalances(), hashCost(), halfAddresses()]);
  const room = firstWords({ ex: exposure(served), fewest, hash, price: y.price, supply: h.circulating[h.circulating.length - 1] }).room();
  for (const [id, longest] of Object.entries(room)) {
    const marks = new RegExp(`(<span id="${id}">[^<]*</span><!-- room -->)[\\s\\S]*?(<!-- /room -->)`);
    if (!marks.test(page)) throw new Error(`no room markers after #${id}`);
    // (A "<" the markup doesn't open a tag with, "<1%", as the source should have it.)
    page = page.replace(marks, (_, open, close) => `${open}<span>${longest.replace(/<(?![a-z/])/g, "&lt;")}</span>${close}`);
  }
  return page;
}
