// @ts-check
// What both Miners pages are made of: a section, the faces, and blocks read against the expected ones.
import * as data from "./data.js";
import { el, plural } from "./kit.js";

export const signed = (/** @type {number} */ share) => `${share > 0 ? "+" : "−"}${Math.abs(share * 100).toFixed(1)}%`;
/** A match as a percent with one decimal, and "100%" only for a block that matched whole once rounded. */
export const matchText = (/** @type {number} */ match) => (match >= 99.95 ? "100%" : `${match.toFixed(1)}%`);

/**
 * What a list of full blocks did against the blocks Bitview's node expected at the time.
 * For now read from each pool's last hundred blocks; the server would serve it per pool and per builder.
 */
export function audit(/** @type {any[]} */ blocks) {
  const seen = blocks.filter((b) => b.extras?.matchRate != null && b.extras.expectedFees > 0);
  const sum = (/** @type {(b: any) => number} */ of) => seen.reduce((s, b) => s + of(b), 0);
  return { n: seen.length, match: sum((b) => b.extras.matchRate) / seen.length, gap: sum((b) => b.extras.totalFees) / sum((b) => b.extras.expectedFees) - 1, since: Math.min(...seen.map((b) => b.timestamp)) };
}
/** @type {Map<string, Promise<any[]>>} */
const found = new Map();
const foundBy = (/** @type {string} */ slug) => found.get(slug) ?? /** @type {Promise<any[]>} */ (found.set(slug, data.get(`/api/v1/mining/pool/${slug}/blocks`)).get(slug));
/** A builder's audit: its pools' blocks over the stretch all of their lists cover, so each weighs what it found. */
export async function auditOf(/** @type {import("./groups.js").Builder} */ b) {
  const lists = (await Promise.all((b.members ?? [b]).filter((m) => !m.past).map((m) => foundBy(m.slug)))).filter((l) => l.length);
  const from = Math.max(...lists.map((l) => l.at(-1).timestamp));
  return audit(lists.flat().filter((x) => x.timestamp >= from));
}
export const auditLine = (/** @type {ReturnType<typeof audit>} */ a) => (a.n < 30 ? `${plural(a.n, "audited block")}` : `match ${matchText(Math.round(a.match * 10) / 10)} · fees ${signed(a.gap)}`);

export const part = (/** @type {string} */ kicker, /** @type {Node} */ sentence, /** @type {string | (string | Node)[] | null} */ note, /** @type {(Node | null)[]} */ ...figure) => el("section", {}, el("p", { className: "kicker" }, kicker), sentence, note ? el("p", { className: "sub" }, note) : null, ...figure);

/** The page's faces, read before anything is measured or drawn with them. */
export function faces() {
  const style = getComputedStyle(document.documentElement), of = (/** @type {string} */ name) => style.getPropertyValue(name);
  return Promise.all([`${of("--display-weight")} 40px ${of("--display")}`, `500 13px ${of("--mono")}`, `600 13px ${of("--mono")}`, `500 14px ${of("--ui")}`].map((face) => document.fonts.load(face)));
}

/** Settles once `node` comes within `margin` of the screen. */
export const near = (/** @type {Element} */ node, /** @type {string} */ margin) =>
  new Promise((done) => new IntersectionObserver(([entry], watch) => entry.isIntersecting && (watch.disconnect(), done(undefined)), { rootMargin: margin }).observe(node));

/** A part read once it nears the screen: it holds its room until then, and says so if it can't be read. */
export const later = (/** @type {() => Promise<Node | (Node | string)[]>} */ load) => {
  const host = el("div", { className: "wait" });
  near(host, "600px").then(load).then((nodes) => (host.classList.remove("wait"), host.replaceChildren(...[nodes].flat())), (error) => (console.error(error), host.classList.remove("wait"), host.replaceChildren(el("p", { className: "note" }, "This part couldn't be read from the server."))));
  return host;
};
/** A list kept one tap away, read when first opened. */
export const fold = (/** @type {string} */ title, /** @type {() => Promise<Node | (Node | string)[]>} */ load) => {
  const box = el("details", { className: "fold" }, el("summary", {}, title));
  box.addEventListener("toggle", () => box.append(later(load)), { once: true });
  return box;
};
