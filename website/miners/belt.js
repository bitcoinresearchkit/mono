// @ts-check
// The page's opening: the latest blocks, newest first, each drawn as the page's chart draws them: the pool that found
// it on top, its face, and under it a body in the colour of the builder that wrote it, filled as far as the block is full.
// Where the two differ, the body wears the builder's mark and says whose template it was. The block not found yet stands
// first, in outline, counting the wait.
import * as data from "./data.js";
import { EASE, MORPH } from "./flow.js";
import { kinds, templates, under } from "./groups.js";
import { matchText } from "./parts.js";
import { blockFacts, blockRow, el, grouped, logo, tint, when } from "./kit.js";
import { reduced } from "/modules/bitview-motion/reduced.js";

/** @typedef {import("./groups.js").Frame} Frame */

/** A fee rate in sat/vB: two digits under 1, whole from 10. */
const number = (/** @type {number} */ v) => (v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : String(Math.round(v)));
const rate = (/** @type {number} */ v) => `${number(v)} sat/vB`;
/** The cheapest to the dearest rate a block paid, as mempool.space writes it. */
const span = (/** @type {number[] | undefined} */ range) => {
  const [low, high] = [number(range?.[0] ?? 0), number(range?.at(-1) ?? 0)];
  return range?.length && low !== high ? `${low}–${high} sat/vB` : "";
};
/** A wait as a clock: minutes and seconds, hours once there are some. */
const clock = (/** @type {number} */ s) => `${s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}` : Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// For now the dataset says a pool's base in a sentence; it would carry the country's code itself.
const COUNTRIES = { USA: "US", Singapore: "SG", "British Virgin Islands": "VG", England: "GB" };

/**
 * The belt: a sideways list of the latest blocks that reads older ones as its end nears. `profiles` is the pools'
 * dataset, for where each is based; `paint` gives each block its builder's colour and says whose template it was;
 * `add` lands new blocks.
 */
export function belt(/** @type {any[]} */ first, /** @type {(height: number) => Promise<any[]>} */ older, /** @type {Record<string, any>} */ profiles) {
  /** @type {Frame | undefined} */
  let frame;
  let tip = first[0], colours = new Map();
  /** A pool's base as a two-letter code, only where it is known. */
  const base = (/** @type {string} */ slug) => {
    const said = profiles[slug]?.based?.value, name = said && Object.keys(COUNTRIES).find((n) => said.includes(n));
    if (said && !name) console.error(`belt: no country read in ${slug}'s base: ${said}`);
    return name ? el("abbr", { className: "base", title: `Based: ${said}` }, COUNTRIES[/** @type {keyof typeof COUNTRIES} */ (name)]) : null;
  };
  const dress = (/** @type {HTMLElement} */ li) => {
    const slug = li.dataset.slug ?? "", by = frame && under(frame, slug);
    /** @type {HTMLElement} */ (li.firstElementChild).className = slug === "unknown" ? "rest" : (colours.get(slug) ?? tint(slug));
    // (Said only of a block its pool didn't write alone: the body is its builder's colour, the face its pool.)
    const other = by?.group && (by.slug !== slug || !by.group.builder);
    /** @type {HTMLElement} */ (li.querySelector(".on")).replaceChildren(...(other ? [by.group.builder ? logo(by.group.builder, by.name, "dark") : "", `on ${templates(by, true)}`] : []));
  };
  const tile = (/** @type {any} */ raw) => {
    const b = blockFacts(raw), known = b.slug !== "unknown";
    const li = el("li", { "data-slug": b.slug }, el("a", { href: `/explorer/block/${b.height}`, ariaLabel: `Block ${grouped(b.height)}, found by ${b.name}` },
      el("span", { className: "face" },
        el("span", { className: "who" }, known ? logo(b.slug, b.name, "dark") : null, el("b", {}, b.name), known ? base(b.slug) : null),
        el("span", { className: "when" }, el("span", {}, grouped(b.height)), when(b.time, true))),
      el("span", { className: b.full < 0.5 ? "body light" : "body", style: { "--full": b.full } },
        el("span", { className: "on" }),
        el("strong", {}, b.empty ? "Empty" : rate(b.median)),
        b.empty ? null : el("span", {}, span(raw.extras?.feeRange)),
        el("span", { className: "row" }, el("span", {}, `${grouped(b.txs)} tx`), el("span", {}, b.match == null ? "not audited" : `${matchText(b.match)} match`)))));
    dress(li);
    return li;
  };

  // The block not found yet: the one Bitview's node expects next, counting the wait since the last. (Drawn whole from
  // the start, the mempool's figures written in when they come: a card that came later would push every block aside.)
  const waited = el("time", {}), height = el("span", {}, grouped(tip.height + 1)), queued = el("span", {}, " "), fee = el("span", {});
  const next = el("li", { className: "next" }, el("div", {},
    el("span", { className: "face" }, el("span", { className: "who" }, el("b", {}, "Expected next")), el("span", { className: "when" }, height, el("span", {}, "not found yet"))),
    el("span", { className: "body" },
      el("span", { className: "on" }, "since the last block"),
      el("strong", {}, waited),
      el("span", { className: "row" }, queued, fee))));
  // Over the belt, how many blocks were found in the past hour: the pace, read off the blocks themselves.
  // (6 an hour is the pace difficulty is set for, one block every ten minutes: drawn as six slots, one filled per block.)
  const found = first.map((b) => b.timestamp), pace = el("span", {}), slots = el("span", { className: "slots", ariaHidden: "true" });
  const tick = () => {
    const now = Date.now() / 1000, hour = found.filter((t) => now - t < 3600).length;
    waited.textContent = clock(Math.max(0, Math.floor(now - tip.timestamp)));
    pace.textContent = `${hour === 1 ? "1 block" : `${hour || "No"} blocks`} in the past hour`;
    if (slots.childElementCount !== Math.max(6, hour) || slots.querySelectorAll(".on").length !== hour)
      slots.replaceChildren(...Array.from({ length: Math.max(6, hour) }, (_, i) => el("i", { className: i < hour ? "on" : "" })));
  };
  /** A block the mempool projects after the next: its place in line, the fees it would take, and when, at ten minutes a block. The last holds all that waits past it. */
  const later = (/** @type {any} */ m, /** @type {number} */ n, /** @type {boolean} */ rest) => {
    const behind = Math.ceil(m.blockVSize / 1e6) - 1;
    return el("li", { className: "next later" }, el("div", {},
      el("span", { className: "face" }, el("span", { className: "who" }, el("b", {}, rest && behind > 0 ? `And ${grouped(behind)} more blocks` : `In ${n + 1} blocks`)), el("span", { className: "when" }, el("span", {}, rest && behind > 0 ? `${grouped(tip.height + n + 1)} on` : grouped(tip.height + n + 1)), el("span", {}, "projected"))),
      el("span", { className: "body" },
        el("span", { className: "on" }, rest && behind > 0 ? "waiting past them" : `in about ${(n + 1) * 10} min`),
        el("strong", {}, rate(m.medianFee)),
        el("span", {}, span(m.feeRange)),
        el("span", { className: "row" }, el("span", {}, `${grouped(m.nTx)} tx`)))));
  };
  let placed = false;
  async function expect() {
    height.textContent = grouped(tip.height + 1);
    const [soon, ...rest] = await data.get("/api/v1/fees/mempool-blocks");
    // (The projected blocks stand left of the next one, furthest first; the belt keeps the next one where it was, and
    // opens with it at its start: scrolling left shows what waits, right what was found.)
    const at = next.getBoundingClientRect().left;
    for (const li of list.querySelectorAll(".later")) li.remove();
    next.before(...rest.map((m, i) => later(m, i + 1, i === rest.length - 1)).reverse());
    list.scrollLeft += placed ? next.getBoundingClientRect().left - at : next.offsetLeft - list.offsetLeft - parseFloat(getComputedStyle(list).paddingLeft) - list.scrollLeft;
    placed ||= list.isConnected;
    queued.textContent = soon ? `${grouped(soon.nTx)} tx` : "nothing waits";
    fee.textContent = soon ? rate(soon.medianFee) : "";
  }
  const list = blockRow("belt", "The latest blocks, newest first, after the one expected next", first, older, tile, next);
  // (Kept in blocks, not pixels: when a turn of the phone resizes every block, the one at the start stays there.)
  const stride = () => next.getBoundingClientRect().width + parseFloat(getComputedStyle(list).columnGap);
  let at = 0, wide = 0;
  list.addEventListener("scroll", () => (at = list.scrollLeft / stride()), { passive: true });
  new ResizeObserver(() => next.offsetWidth !== wide && ((wide = next.offsetWidth), (list.scrollLeft = at * stride()))).observe(list);
  return {
    node: el("section", { className: "opening" }, el("div", { className: "pace" }, el("h2", {}, pace), el("span", { className: "aim" }, slots, "of 6 expected")), list),
    /** Fills the blocks to come, once the belt is on the page, and keeps them and the wait current. */
    start() {
      tick(), expect();
      let beat = 0;
      setInterval(() => document.hidden || (tick(), ++beat % 15 || expect()), 1000);
    },
    /** Each block in the colour of the builder its pool mines for in `shown`, with whose template it was. */
    paint(/** @type {Frame} */ shown) {
      (frame = shown), (colours = kinds(shown));
      for (const li of /** @type {HTMLCollectionOf<HTMLElement>} */ (list.children)) if (li.dataset.slug) dress(li);
    },
    /** New blocks take their place after the expected one, as if it had been found, the others making room. Done when they're in place. */
    async add(/** @type {any[]} */ blocks) {
      const before = next.nextElementSibling;
      list.add(blocks);
      if (next.nextElementSibling === before) return;
      found.push(...blocks.filter((b) => b.height > tip.height).map((b) => b.timestamp)), (tip = blocks[0]), tick(), expect();
      if (reduced()) return;
      const all = /** @type {HTMLElement[]} */ ([...list.children].slice([...list.children].indexOf(next))), fresh = all.slice(1, all.indexOf(/** @type {HTMLElement} */ (before)));
      const shift = fresh.length * (fresh[0].offsetWidth + parseFloat(getComputedStyle(list).columnGap));
      const moves = all.slice(0, 16).map((li) => li.animate(li === next ? [{ opacity: 0 }, { opacity: 1 }] : fresh.includes(li) ? [{ translate: `${-shift}px 0`, opacity: 0.4 }, { translate: "0 0", opacity: 1 }] : [{ translate: `${-shift}px 0` }, { translate: "0 0" }], { duration: MORPH * 2, easing: EASE }));
      await Promise.all(moves.map((m) => m.finished));
    },
  };
}
