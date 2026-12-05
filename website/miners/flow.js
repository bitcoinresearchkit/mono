// @ts-check
// The pages' signature figure: a time frame's pools falling into the builders that wrote their blocks.
import { templates, wholes } from "./groups.js";
import { el, grouped, pct, plural, poolHref, svg, tint } from "./kit.js";
import { motionTime } from "/modules/bitview-motion/clock.js";
import { reduced } from "/modules/bitview-motion/reduced.js";
import { logo as logoFile, LOGOS } from "/assets/pools/logos.js";

/** @typedef {import("./groups.js").Builder} Builder */
/** @typedef {import("./groups.js").Frame} Frame */

/** One duration and curve for everything that re-weights or makes room when a block lands. */
export const MORPH = 280, EASE = "cubic-bezier(0.77, 0, 0.175, 1)", EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
/** Measures a text in a face, for what must fit before it is drawn. */
const ruler = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(1, 1).getContext("2d"));
/** The same curve (--ease-in-out) as a function of time, for what script draws frame by frame. */
const inOut = (/** @type {number} */ t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
let flows = 0;
/** The smallest of some sizes, rounded down to a quarter pixel. */
const quarter = (/** @type {number[]} */ ...sizes) => Math.floor(Math.min(...sizes) * 4) / 4;

/**
 * The signature: a time frame's pools in a row, each falling into the builder whose templates it mines on. The
 * builders stand below as blocks as wide as their share, so pools that share one builder are seen to merge, and a new
 * block can be dropped from its pool into its builder. With `focus`, one pool's ribbon is drawn at full strength.
 * Every drawn thing is a mark: a key, the numbers it is drawn from, and how to paint them, so a change of shares is
 * painted as a move from the numbers on screen to the new ones.
 */
export function flow(/** @type {HTMLElement} */ host, /** @type {() => Frame} */ current, focus = "") {
  // (pour: a vertical fade, for a pool's colour running on into its builder's block and mixing into it.)
  const pour = `pour-${++flows}`, fade = svg("defs", {}, svg("linearGradient", { id: `${pour}-g`, x2: 0, y2: 1 }, svg("stop", { "stop-color": "#fff" }), svg("stop", { offset: 1, "stop-color": "#000" })), svg("mask", { id: pour, maskContentUnits: "objectBoundingBox" }, svg("rect", { width: 1, height: 1, fill: `url(#${pour}-g)` })));
  const plot = svg("svg", { class: "ribbons", "aria-hidden": "true" }), cells = el("ol", { className: "cells" }), head = el("p", { className: "tier" }), base = el("p", { className: "tier base" });
  host.classList.add("flow"), host.replaceChildren(head, el("div", { className: "plot" }, plot, cells), base);
  /** @type {{ key: string, to: number[], paint: (at: number[]) => void }[]} */
  let marks = [];
  /** @type {Map<string, number[]>} each mark's numbers as painted now */
  let shown = new Map();
  /** @type {Map<string, { from: number, to: number, block: SVGElement, band: SVGElement }>} where each pool's blocks enter, and land */
  let ways = new Map(), y1 = 0, tall = 0, ticking = 0, drawnWide = 0;
  function draw(morph = false) {
    const frame = current(), wide = host.clientWidth;
    if (!wide) return;
    // (roomy: a wide and tall enough window gets the long fall and the large figures.)
    const big = wide >= 700, roomy = big && innerHeight >= 640, LOGO = big ? 22 : 16, BAR = big ? 12 : 8, GAP = big ? 5 : 3, PAD = big ? 10 : 6, CELL = roomy ? 190 : big ? 132 : 118, y0 = LOGO + 5;
    const face = getComputedStyle(host), wideOf = (/** @type {string} */ font, /** @type {string} */ text) => ((ruler.font = font), ruler.measureText(text).width);
    // (em: how many of its font sizes a figure is wide; small: the size of the figures of the blocks past half.)
    const display = `${face.getPropertyValue("--display-weight")} 100px ${face.getPropertyValue("--display")}`, label = `600 11px ${face.getPropertyValue("--ui")}`, em = (/** @type {string} */ text) => wideOf(display, text) / 100 + 0.06, small = roomy ? 19 : big ? 17 : 15;
    const builders = frame.builders.filter((b) => b.slug !== "unknown").length;
    const title = () => head.replaceChildren(el("b", {}, plural(frame.pools.length - (frame.pools.some((p) => p.slug === "unknown") ? 1 : 0), "pool")), ` found ${frame.key === "all" ? "all" : "these"} ${grouped(frame.total)} blocks`, ...(frame.key === "all" ? [] : [", ", el("b", {}, plural(builders, "builder")), " wrote them"]));
    /** @type {SVGElement | null} the ribbon of the pool named above the chart */
    let pointed = null;
    const unpoint = () => (pointed?.classList.remove("lit"), (pointed = null), title());
    plot.onclick = unpoint;
    const unknown = frame.pools.find((p) => p.slug === "unknown"), solo = frame.builders.filter((b) => b.slug !== "unknown"), said = wholes(frame);
    // The four largest builders get blocks of their own (whoever is third and fourth is part of the story), and so does
    // any after them wide enough to carry its figure and its name; from the first that isn't, the others stand
    // together in the last block, each still falling in by its own ribbon.
    const FIT = small * em("8.8%") + 2 * PAD, letter = roomy ? 8.2 : 6.6, worded = (/** @type {string} */ name) => Math.max(...name.split(" ").map((w) => w.length)) * letter + 2 * PAD;
    const cut = solo.findIndex((b, i) => i >= 4 && !b.top && b.share * wide < Math.max(FIT, worded(b.name) + 12)), drawn = cut < 0 ? solo : solo.slice(0, cut), alone = unknown && unknown.share * wide >= FIT;
    const folded = [...solo.slice(drawn.length).flatMap((b) => b.members ?? [b]), ...(unknown && !alone ? [unknown] : [])], thick = folded.filter((p) => p.share * wide >= 3 || p.slug === focus), thin = folded.reduce((s, p) => s + p.share, 0) - thick.reduce((s, p) => s + p.share, 0);
    /** @type {{ slug: string, name: string, share: number, cls: string, top: boolean, by?: Builder, parts: { slug: string, name: string, share: number, past?: boolean }[] }[]} */
    // (The two largest builders, the headline's, in full colour: "lead"; every other builder in a tint of its own.)
    const groups = drawn.map((b) => ({ slug: b.slug, name: b.name, share: b.share, cls: b.top ? `${b.kind} lead` : b.kind, top: b.top, by: b.group && b, parts: b.members ?? [b] }));
    if (unknown && alone) groups.push({ slug: "unknown", name: unknown.name, share: unknown.share, cls: "unknown", top: false, parts: [unknown] });
    if (folded.length) groups.push({ slug: "", name: solo.length > drawn.length ? plural(solo.length - drawn.length, frame.key === "all" ? "other pool" : "other builder") : "No known pool", share: folded.reduce((s, p) => s + p.share, 0), cls: "rest", top: false, parts: [...thick, ...(thin > 0 ? [{ slug: "", name: "", share: thin }] : [])] });
    // (k: the pixels all the blocks are wide, the same above and below, so a ribbon keeps its width as it falls.)
    // The builders past those stand apart, last: each falls straight into a column of its own, so a merge only ever
    // means a shared template. The blocks before them share what room the gaps leave.
    const rest = groups.at(-1)?.slug === "" ? groups.at(-1) : null, merged = rest ? groups.slice(0, -1) : groups, joints = merged.reduce((n, g) => n + g.parts.length, 0);
    // (APART: the gutter before the builders apart, room for the names standing under the narrow blocks before them.)
    // A pool on another builder's templates is drawn at least MIN wide, so its merge is seen, and stands under its own
    // mark: its bar takes a mark's width (SLOT) in the row of pools, and its stream converges into the builder below.
    // (extra: what those slots add to the row of pools, taken from every share alike, so all widths stay true to scale.)
    const MIN = big ? 6 : 4, SLOT = LOGO + 6, joining = (/** @type {typeof groups[number]} */ g) => (g.by ? g.parts.filter((p) => p.slug && p.slug !== g.slug) : []);
    // (The slots are given only where they cost no builder its name in its block.)
    const slotted = (/** @type {typeof groups[number]} */ g, /** @type {typeof g.parts[number]} */ p) => !focus && LOGOS.has(p.slug) && joining(g).includes(p);
    const slotsOf = (/** @type {typeof groups[number]} */ g, /** @type {number} */ k) => g.parts.reduce((sum, p) => sum + (slotted(g, p) ? Math.max(0, SLOT - Math.max(MIN, p.share * k)) : 0), 0), allSlots = (/** @type {number} */ k) => merged.reduce((sum, g) => sum + slotsOf(g, k), 0);
    const APART = rest ? (big ? 8 : 20) : 0, row = wide - (groups.reduce((n, g) => n + g.parts.length, 0) - 1) * GAP - APART, slim = row - allSlots(row - allSlots(row));
    const needs = (/** @type {typeof groups[number]} */ g) => Math.max(FIT, worded(g.name)), slots = merged.every((g) => needs(g) > g.share * row || needs(g) <= g.share * slim), k = slots ? slim : row, wider = row - k;
    const marksJoin = (/** @type {typeof groups[number]} */ g, /** @type {typeof g.parts[number]} */ p) => slots && slotted(g, p), extraOf = (/** @type {typeof groups[number]} */ g) => (slots ? slotsOf(g, k) : 0);
    // (A group's slots widen the gap after its block by as much, so every block past it lines up under its pools again.)
    const between = rest ? (GAP * (joints - 1)) / Math.max(1, merged.length - 1) : (wide - k - wider) / Math.max(1, groups.length - 1);
    (y1 = y0 + BAR), (tall = y1 + (roomy ? 96 : 54));
    const mid = (y1 + tall) / 2, floor = tall + CELL;
    /** Where a block's figure may stand: its width less padding and the streams of pools joining it along its right edge. */
    const room = (/** @type {typeof groups[number]} */ g) => g.share * k - 2 * PAD - joining(g).reduce((sum, p) => sum + Math.max(MIN, p.share * k), 0);
    // Two sizes of figure: one for the two largest builders, as large as the narrower of them allows, one for the rest.
    // (Rounded down to a quarter pixel, so the narrower block's own check that its figure fits holds.)
    const large = quarter(roomy ? 88 : big ? 54 : 38, ...groups.filter((g) => g.top && g.share * k >= FIT).map((g) => room(g) / em(g.slug === focus ? pct(g.share, 1) : (said.get(g.slug) ?? pct(g.share)))));
    /** @type {typeof marks} */
    const next = [], bands = [], boxes = [], over = [], items = [];
    ways = new Map();
    // (edge: where the two largest builders end; taken: where the last name under the blocks ends.)
    let above = 0, below = 0, edge = 0, taken = 0, lowered = false;
    const asides = [];
    /** A block's outline: square at the top where its ribbons enter, rounded at its foot. */
    const foot = (/** @type {number} */ x, /** @type {number} */ w, r = Math.min(9, w / 2)) => `M${x} ${tall}H${x + w}V${floor - r}Q${x + w} ${floor} ${x + w - r} ${floor}H${x + r}Q${x} ${floor} ${x} ${floor - r}Z`;
    /** A group's pools, each falling from its bar into the group's block (`box`) from `at`, or, with no block, into a column of its own. */
    const fall = (/** @type {typeof groups[number]} */ g, /** @type {SVGElement | null} */ box, /** @type {number} */ at) => {
      let lands = at;
      // (The group's largest pool gives up what MIN adds, so the group stays its true width.)
      const joiners = joining(g), widths = g.parts.map((p) => (joiners.includes(p) ? Math.max(MIN, p.share * k) : p.share * k)), most = widths.indexOf(Math.max(...widths));
      widths[most] -= widths.reduce((sum, w) => sum + w, 0) - g.share * k;
      for (const [n, p] of g.parts.entries()) {
        // (A joining pool wears its mark whatever its width, its bar centred in a mark's width.)
        const joins = marksJoin(g, p), inset = joins ? Math.max(0, SLOT - widths[n]) / 2 : 0;
        above += inset;
        // (A pool on another builder's templates keeps its own colour until it pours into the builder's, so the merge is seen.)
        const own = g.by && p.slug !== g.slug && p.slug ? `${tint(p.slug)}${g.top ? " lead" : ""}` : g.cls, part = widths[n], here = focus && p.slug === focus, cls = here ? `${own} focus` : own, until = p.past;
        const bar = svg("rect", { class: `from ${cls}`, y: y0, height: BAR, rx: 1.5 }), band = svg("path", { class: `ribbon ${cls}` });
        const marked = LOGOS.has(p.slug) && (focus ? here : part >= 15 || joins), size = marked ? (focus || joins ? LOGO : Math.min(LOGO, part)) : 0, mark = marked ? svg("image", { href: logoFile(p.slug, false), y: LOGO - size, width: size, height: size }) : null;
        // A pool is named in place where its name fits beside its mark, unless its own block below names it; any pool is
        // named above the chart when pointed at or tapped.
        const told = p.name && !until ? wideOf(label, p.name) : 0, gap = size ? 5 : 0, text = told && (focus ? here : part >= size + gap + told + 6 && (p.slug !== g.slug || g === rest)) ? svg("text", { class: "name", y: LOGO - 5 }, p.name) : null, set = size + (text ? gap + told : 0);
        // (A pool on another builder's templates runs on into the builder's block, fading into its colour: it pours in.)
        const tip = own !== g.cls ? svg("path", { class: `ribbon ${cls}`, mask: `url(#${pour})` }) : null, TIP = (floor - tall) * 0.4;
        bands.push(band), over.push(bar, ...(tip ? [tip] : []), ...(mark ? [mark] : []), ...(text ? [text] : []));
        if (told) {
          const say = () => (pointed?.classList.remove("lit"), (pointed = band), band.classList.add("lit"), head.replaceChildren(el("b", {}, p.name), ` found ${pct(p.share, 1)} of them${g.by && g.slug !== p.slug ? `, on ${templates(g.by)}` : ""}`));
          for (const node of [bar, band]) node.addEventListener("pointerenter", say), node.addEventListener("pointerleave", (event) => /** @type {PointerEvent} */ (event).pointerType === "mouse" && unpoint()), node.addEventListener("click", (event) => (event.stopPropagation(), say()));
        }
        // (Apart, a pool's ribbon falls straight into a column of its own.)
        const column = box ? null : svg("path", { class: `block ${cls}` });
        if (column) (lands = above), boxes.push(column), next.push({ key: `c:${p.slug}`, to: [above, part], paint: ([x, w]) => column.setAttribute("d", foot(x, w)) });
        next.push({ key: `p:${p.slug}${until ? "~" : ""}`, to: [above, part, lands], paint: ([a, w, l]) => {
          bar.setAttribute("x", String(a)), bar.setAttribute("width", String(Math.max(1, w)));
          band.setAttribute("d", `M${a} ${y1}C${a} ${mid} ${l} ${mid} ${l} ${tall}L${l + w} ${tall}C${l + w} ${mid} ${a + w} ${mid} ${a + w} ${y1}Z`);
          tip?.setAttribute("d", `M${l} ${tall - 0.5}h${w}v${TIP}h${-w}Z`);
          const x = Math.max(0, Math.min(wide - set, a + (w - set) / 2));
          mark?.setAttribute("x", String(x)), text?.setAttribute("x", String(x + size + gap));
        } });
        if (!until) ways.set(p.slug, { from: above + part / 2, to: lands + part / 2, block: box ?? /** @type {SVGElement} */ (column), band });
        (above += part + inset + GAP), (lands += part);
      }
    };
    for (const g of groups) {
      if (g === rest) break;
      const width = g.share * k, mates = (g.slug ? g.parts : folded).filter((p) => p.slug !== g.slug && p.slug !== "unknown" && !p.past), others = g.slug ? mates.length : 0, share = focus && g.slug === focus && !others ? pct(g.share, 1) : (said.get(g.slug) ?? pct(g.share)), name = others ? `${g.name} +\u00a0${others}` : g.name;
      // (Which pools a block stands for, by name: those on a builder's templates, or the largest of the rest.)
      const who = g.slug ? mates.map((p) => p.name).join(", ") : `${mates.slice(0, 3).map((p) => p.name).join(", ")}${mates.length > 3 ? ` and ${mates.length - 3} more` : ""}`;
      const size = g.top && width >= FIT ? large : small, fits = room(g) >= size * em(share), worded2 = fits && worded(name) <= width, under = g.slug && g.slug !== "unknown" && !worded2, inner = under ? [] : [fits ? el("strong", { style: { "font-size": `${size}px` } }, share) : null, el("span", { className: "names" }, el("b", {}, worded2 ? name : ""), worded2 && who && width >= 84 ? el("small", {}, who) : null)];
      const box = svg("path", { class: `block ${g.cls}` }), cell = el("li", { className: `cell ${g.cls}`, style: { width: `${width}px` } },
        g.slug && g.slug !== "unknown" && width >= 40 ? el("a", { href: poolHref(g.slug), ariaLabel: `${g.name}${others && g.by ? ` and ${plural(others, "pool")} on ${templates(g.by)}` : ""}, ${pct(g.share, 1)}` }, inner) : el("span", { ariaHidden: "true" }, inner));
      // A block too narrow for its words is named under itself, each name clear of the one before.
      const aside = under ? el("a", { className: "aside", href: poolHref(g.slug) }, el("strong", {}, share), el("b", {}, name)) : null, shift = aside ? Math.max(0, taken && taken + 8 - below) : 0;
      if (aside && g.top) lowered = true;
      if (aside) asides.push(aside), (taken = below + shift + Math.max(wideOf(label, name), wideOf(display, share) * (small / 100)));
      boxes.push(box), items.push(cell);
      next.push({ key: `b:${g.slug}`, to: [below, width], paint: ([x, w]) => {
        box.setAttribute("d", foot(x, w)), (cell.style.translate = `${x}px 0`);
        if (aside) aside.style.translate = `${x + shift}px 0`;
      } });
      if (g.top) edge = below + width;
      fall(g, box, below);
      below += width + between + extraOf(g);
    }
    // Under the blocks, a bracket over the two largest builders says what they wrote: the page's sentence, read on the
    // chart; another over the builders apart says how many they are and what they wrote together.
    const bracket = (/** @type {number} */ x0, /** @type {number} */ x1) => `M${x0 + 1} ${floor + 5}V${floor + 10}H${x1 - 1}V${floor + 5}`;
    const sure = svg("path", { class: "span" }), least = el("span", {}, el("b", {}, `2 ${frame.key === "all" ? "pools" : "builders"}`), ` ${pct(frame.topShare)}`);
    next.push({ key: "sure", to: [0, edge], paint: ([x0, x]) => (sure.setAttribute("d", bracket(x0, x)), (least.style.translate = `max(0px, calc(${x / 2}px - 50%)) 0`)) });
    const spans = [sure];
    if (rest) {
      // (Said on one line, or, beside names already standing under their blocks, the way they are: its share over a short name.)
      above += APART;
      const start = above, short = solo.length > drawn.length ? `${grouped(solo.length - drawn.length)} others` : rest.name, words = taken ? el("span", { className: "aside" }, el("strong", {}, pct(rest.share)), el("b", {}, short)) : el("span", {}, el("b", {}, rest.name), ` ${pct(rest.share)}`);
      const span = svg("path", { class: "span" }), long = taken ? Math.max(wideOf(label, short), wideOf(display, pct(rest.share)) * (small / 100)) : wideOf(label, `${rest.name} ${pct(rest.share)}`) + 4;
      fall(rest, null, above), spans.push(span), asides.push(words);
      // (Centred under its builders where it fits, else clear of the last name before it and inside the chart.)
      const at = Math.max(taken && taken + 8, Math.min(wide - long, (start + wide - long) / 2));
      next.push({ key: "apart", to: [start], paint: ([x]) => (span.setAttribute("d", bracket(x, wide)), (words.style.translate = `${Math.max(0, at)}px 0`)) });
    }
    plot.setAttribute("viewBox", `0 0 ${wide} ${floor + 11}`), plot.setAttribute("width", String(wide)), plot.setAttribute("height", String(floor + 11));
    plot.replaceChildren(fade, ...bands, ...boxes, ...over, ...spans);
    (cells.style.top = `${tall}px`), (cells.style.height = `${CELL}px`), cells.replaceChildren(...items);
    title();
    // (A largest builder named under its block takes the row the bracket's words stand on: they go a row lower.)
    base.replaceChildren(least, ...asides), base.classList.toggle("named", asides.some((a) => a.classList.contains("aside"))), base.classList.toggle("lowered", lowered);
    // From the numbers on screen (a mark that wasn't there starts where it ends) to the new ones.
    const moving = morph && wide === drawnWide && !reduced(), from = new Map(next.map((m) => [m.key, (moving && shown.get(m.key)) || m.to]));
    const paint = (/** @type {number} */ t) => {
      shown = new Map(next.map((m) => {
        const a = /** @type {number[]} */ (from.get(m.key)), at = m.to.map((v, n) => a[n] + (v - a[n]) * t);
        return m.paint(at), [m.key, at];
      }));
    };
    (marks = next), (drawnWide = wide), cancelAnimationFrame(ticking);
    if (!moving) return paint(1);
    const time = motionTime(), step = (/** @type {number} */ now) => {
      const t = Math.min(1, time(now) / MORPH);
      paint(inOut(t));
      if (t < 1) ticking = requestAnimationFrame(step);
    };
    paint(0), (ticking = requestAnimationFrame(step));
  }
  new ResizeObserver(() => draw()).observe(host);
  /** A block's dot, from its pool down its ribbon to its builder. Done when it lands. */
  async function drop(/** @type {string} */ slug) {
    const way = ways.get(slug) ?? ways.get("");
    if (!way || reduced()) return;
    const dot = svg("circle", { class: "drop", r: 6 }), mid = (y1 + tall) / 2, steps = 24;
    const at = (/** @type {number} */ t) => `translate(${way.from + (way.to - way.from) * t * t * (3 - 2 * t)}px, ${y1 * (1 - t) ** 3 + 3 * mid * t * (1 - t) + tall * t ** 3}px)`;
    plot.append(dot), way.band.classList.add("lit");
    await dot.animate([{ transform: `translate(${way.from}px, 0px)` }, ...Array.from({ length: steps + 1 }, (_, i) => ({ transform: at(i / steps) }))], { duration: 800, easing: EASE }).finished;
    dot.remove(), way.band.classList.remove("lit");
  }
  /** The builder a pool's block just landed in lights up once. */
  const land = (/** @type {string} */ slug) => (ways.get(slug) ?? ways.get(""))?.block.classList.add("landed");
  return Object.assign(draw, { drop, land });
}
