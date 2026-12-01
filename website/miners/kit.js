// @ts-check
// What the Miners pages build with: elements, the site's number and time writing, a pool's logo, a line chart that
// answers a finger, and the facts of one pool. No look lives here: miners.css has it.
import { LOGOS, LIGHT, logo as logoFile } from "/assets/pools/logos.js";
import { dayDate, get, tagText } from "./data.js";

/**
 * Each pool's own colour, as its logo draws it (pools whose logo is black and white have none and stay neutral). It is
 * the colour visitors already know the pool by, so a pool and every builder that is a pool wear it everywhere. Luxor's
 * yellow is MARA's and SpiderPool's, and Braiins's teal is ViaBTC's, so both are drawn darker: they often stand side by side.
 */
const BRAND = {
  "1thash": "#2d5df9", antpool: "#10ac7c", arkpool: "#e9de26", binancepool: "#f0b90b", bitcoincom: "#00c58a", bitfufupool: "#f6ac00", bitfury: "#eabd26",
  braiinspool: "#007d87", braiinssolo: "#007d87", btclab: "#fc941c", btctop: "#3490be", cloverpool: "#5e9d31", dmnd: "#ee4136", emcdpool: "#573fdd",
  est3lar: "#ca2121", f2pool: "#4062ff", foundryusa: "#ff8200", huobipool: "#27abe0", innopolistech: "#ff3333", kucoinpool: "#54ac93", luxor: "#835b00",
  marapool: "#f2a900", maxipool: "#f99f00", minerium: "#053ea1", miningsquared: "#ffb900", mononaut: "#22676d", neopool: "#189cd8", nicehash: "#fbc241",
  ocean: "#72bbff", okexpool: "#003af2", okkong: "#f9c300", pegapool: "#0fcb97", phoenix: "#ca5001", poolin: "#036eb7", publicpool: "#f39951",
  rawpool: "#004bf2", sbicrypto: "#0065f5", secpool: "#734ef7", sigmapoolcom: "#5743a5", solopoolcom: "#fa7902", spiderpool: "#ffbe1e", terrapool: "#189c49",
  titan: "#304ffe", trustpool: "#2081ff", ultimuspool: "#1652ee", viabtc: "#52cbca", wayicn: "#0072ef", whitepool: "#eabc4c", wiz: "#3200d9",
};
/** A pool's colour class (`--c`, and `--c-ink` for what is written on it), or "rest" for a pool without one. */
export const tint = (/** @type {string} */ slug) => (slug in BRAND ? `c-${slug}` : "rest");
// (Each colour's lightness is held inside one band per ground, so every pool's colour carries the same weight and reads
// on the ground it is drawn on; ink, for the tiles it is written on, is white on a dark colour and black on a light one.)
const tints = new CSSStyleSheet();
tints.replaceSync(Object.entries(BRAND).map(([slug, hex]) => `.c-${slug}{--brand:${hex}}`).join("") +
  `${Object.keys(BRAND).map((slug) => `.c-${slug}`).join(",")}{--c:light-dark(oklch(from var(--brand) clamp(.45,l,.58) max(c,.105) h),oklch(from var(--brand) clamp(.52,l,.695) max(c,.105) h));--c-ink:oklch(from var(--brand) clamp(0,(.66 - clamp(.52,l,.695)) * 1000,1) 0 0)}`);
document.adoptedStyleSheets.push(tints);

/**
 * @param {string} tag @param {Record<string, any>} [props] @param {...(Node | string | null | false | undefined | (Node | string | null | false | undefined)[])} kids
 * @returns {any}
 */
export function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "style") for (const [k, v] of Object.entries(value)) node.style.setProperty(k, String(v));
    else if (key.startsWith("aria")) node.setAttribute(`aria-${key.slice(4).toLowerCase()}`, String(value));
    else if (key in node) /** @type {any} */ (node)[key] = value;
    else node.setAttribute(key, String(value));
  }
  node.append(.../** @type {(Node | string)[]} */ (kids.flat().filter((k) => k != null && k !== false)));
  return node;
}

/** @param {string} tag @param {Record<string, any>} [attrs] @param {...(Node | string)} kids @returns {any} */
export function svg(tag, attrs = {}, ...kids) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) value != null && node.setAttribute(key, String(value));
  node.append(...kids);
  return node;
}

export const grouped = (/** @type {number} */ n) => Math.round(n).toLocaleString("en-US");
/** A share as a percent: whole from 10%, one decimal under, "<0.1%" for a sliver. */
export const pct = (/** @type {number} */ x, digits = x >= 0.0995 ? 0 : 1) => (x > 0 && x < 0.0005 ? "<0.1%" : `${(x * 100).toFixed(digits)}%`);
export const btc = (/** @type {number} */ v, digits = v >= 100 ? 0 : v >= 1 ? 2 : 3) => `${v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })} ₿`;
export const short = (/** @type {number} */ v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : grouped(v));
export const hashrate = (/** @type {number} */ v) => `${(v / 1e18).toFixed(v >= 1e20 ? 0 : 1)} EH/s`;
const ago = (/** @type {number} */ seconds) => {
  const s = Math.max(0, Date.now() / 1000 - seconds);
  return s < 90 ? "just now" : s < 3570 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
export const monthYear = (/** @type {Date} */ d) => d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export const fullDate = (/** @type {Date} */ d) => d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const plural = (/** @type {number} */ n, /** @type {string} */ one, many = `${one}s`) => `${grouped(n)} ${n === 1 ? one : many}`;
export const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export const poolHref = (/** @type {string} */ slug) => `/miners/${slug}/`;
/** The pool this address names, or none on the main page. */
export const slugHere = location.pathname.match(/^\/miners\/([a-z0-9]+)\/?$/)?.[1];

/** A pool's mark: its logo for the ground it sits on, or its initials where it has none. */
export function logo(/** @type {string} */ slug, /** @type {string} */ name, ground = /** @type {"auto" | "dark"} */ ("auto")) {
  if (!LOGOS.has(slug) || slug === "unknown" || slug === "default") {
    const words = name.replace(/[^A-Za-z0-9 ]/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").split(/\s+/).filter(Boolean), one = words[0] ?? "?";
    return el("span", { className: "logo initials", ariaHidden: "true" }, (words.length > 1 ? words.map((w) => w[0]).join("") : one.slice(0, 2)).slice(0, 2).toUpperCase());
  }
  const dark = logoFile(slug, false);
  return el("picture", { className: "logo" }, ground === "auto" && LIGHT.has(slug) && el("source", { media: "(prefers-color-scheme: light)", srcset: logoFile(slug, true) }), el("img", { src: dark, alt: "", loading: "lazy", decoding: "async" }));
}

/**
 * A line chart of daily series on one axis, redrawn to its box's width, with a rule and a readout under the pointer.
 * @param {HTMLElement} host
 * @param {{ start: number, series: { name: string, cls: string, values: number[] }[], max: number, ticks: number[], format: (v: number) => string,
 *   height?: number, rule?: number, notes?: { day: number, text: string, cls?: string }[], area?: boolean }} o `start` is the first value's day
 */
export function chart(host, o) {
  const n = o.series[0].values.length, height = o.height ?? 220, top = 14 + (o.notes?.length ?? 0) * 13, bottom = 22;
  const readout = el("div", { className: "readout", hidden: true }), plot = svg("svg", { role: "img", "aria-label": `${o.series.map((s) => s.name).join(" and ")}, ${monthYear(dayDate(o.start))} to today` });
  host.classList.add("chart");
  // (Its height is held before its first draw, so nothing under it moves when the lines arrive.)
  host.style.minHeight = `${height}px`;
  host.replaceChildren(plot, readout);
  let width = 0;
  const y = (/** @type {number} */ v) => top + (1 - v / o.max) * (height - top - bottom), x = (/** @type {number} */ i) => (i / (n - 1)) * width;
  function draw() {
    width = host.clientWidth;
    if (!width) return;
    plot.setAttribute("viewBox", `0 0 ${width} ${height}`), plot.setAttribute("width", width), plot.setAttribute("height", height);
    const step = Math.max(1, Math.floor(n / (width * 2))), kids = [];
    for (const t of o.ticks) kids.push(svg("line", { class: "grid", x1: 0, x2: width, y1: y(t), y2: y(t) }), svg("text", { class: "tick", x: 0, y: y(t) - 4 }, o.format(t)));
    const years = Math.ceil(n / 365.25), every = Math.ceil(years / Math.max(2, Math.floor(width / 64)));
    for (let year = dayDate(o.start).getUTCFullYear() + 1; ; year++) {
      const i = (Date.UTC(year, 0, 1) - dayDate(o.start).getTime()) / 864e5;
      if (i >= n) break;
      if (years <= 2 || year % every === 0) kids.push(svg("line", { class: "grid year", x1: x(i), x2: x(i), y1: height - bottom, y2: height - bottom + 4 }), svg("text", { class: "tick year", x: x(i), y: height - 5, "text-anchor": x(i) > width - 24 ? "end" : "middle" }, String(year)));
    }
    if (years <= 2) for (let m = 0, d = dayDate(o.start); m < 24; m++) {
      const at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1 + m, 1), i = (at - d.getTime()) / 864e5, date = new Date(at);
      if (i >= n) break;
      if (date.getUTCMonth() && m % Math.ceil(24 / Math.max(2, width / 50)) === 0) kids.push(svg("text", { class: "tick year", x: x(i), y: height - 5, "text-anchor": "middle" }, date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })));
    }
    if (o.rule != null) kids.push(svg("line", { class: "rule", x1: 0, x2: width, y1: y(o.rule), y2: y(o.rule) }));
    for (const s of o.series) {
      let d = "";
      for (let i = 0; i < n; i += step) d += `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(s.values[i]).toFixed(1)}`;
      d += `L${x(n - 1).toFixed(1)} ${y(s.values[n - 1]).toFixed(1)}`;
      if (o.area) kids.push(svg("path", { class: `area ${s.cls}`, d: `${d}L${width} ${y(0)}L0 ${y(0)}Z` }));
      kids.push(svg("path", { class: `line ${s.cls}`, d, fill: "none" }), svg("circle", { class: `end ${s.cls}`, cx: x(n - 1) - 3, cy: y(s.values[n - 1]), r: 3 }));
    }
    // (Each note a line lower than the one before, so two never share a line however narrow the plot.)
    (o.notes ?? []).forEach((note, at) => {
      const i = note.day - o.start, right = x(i) > width * 0.6, v = Math.max(...o.series.map((s) => s.values[i])), line = top - 4 + at * 13;
      kids.push(svg("line", { class: "note", x1: x(i), x2: x(i), y1: y(v) - 4, y2: line - 8 }), svg("text", { class: `tick note ${note.cls ?? ""}`, x: x(i) + (right ? -5 : 5), y: line, "text-anchor": right ? "end" : "start" }, note.text));
    });
    kids.push(svg("line", { class: "cross", y1: top, y2: height - bottom, hidden: "" }));
    plot.replaceChildren(...kids);
  }
  new ResizeObserver(draw).observe(host);
  const point = (/** @type {PointerEvent} */ e) => {
    const box = plot.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - box.left) / box.width) * (n - 1)))), cross = /** @type {SVGElement} */ (plot.querySelector(".cross"));
    cross.removeAttribute("hidden"), cross.setAttribute("x1", String(x(i))), cross.setAttribute("x2", String(x(i)));
    readout.hidden = false;
    readout.replaceChildren(el("b", {}, fullDate(dayDate(o.start + i))), ...o.series.map((s) => el("span", { className: s.cls }, el("i", {}), `${s.name} `, el("b", {}, o.format(s.values[i])))));
    readout.style.setProperty("--x", `${Math.max(0, Math.min(width - readout.offsetWidth, x(i) - readout.offsetWidth / 2))}px`);
  };
  plot.addEventListener("pointermove", point), plot.addEventListener("pointerdown", point);
  plot.addEventListener("pointerleave", () => ((readout.hidden = true), plot.querySelector(".cross")?.setAttribute("hidden", "")));
}

/** A time as "12 min ago" (or "12 min"), kept current by `live`. */
export const when = (/** @type {number} */ time, bare = false) => el("span", { className: "ago", "data-at": time, "data-bare": bare ? "" : null }, bare ? ago(time).replace(" ago", "") : ago(time));

/**
 * Calls `onBlock` with the tip's height each time the chain grows, and keeps every `when` on the page current. A
 * failure is logged once, until a tick goes through again.
 */
export function live(/** @type {(height: number) => unknown} */ onBlock, /** @type {number} */ from) {
  let tip = from, failing = false;
  setInterval(async () => {
    if (document.hidden) return;
    for (const node of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-at]"))) node.textContent = "bare" in node.dataset ? ago(Number(node.dataset.at)).replace(" ago", "") : ago(Number(node.dataset.at));
    try {
      const height = await get("/api/blocks/tip/height");
      if (height > tip) await onBlock((tip = height));
      failing = false;
    } catch (error) {
      if (!failing) (failing = true), console.error(error);
    }
  }, 15_000);
}

/** A sideways list of blocks, newest first, that asks for older ones as its end comes into view and takes new ones at its start. */
export function blockRow(/** @type {string} */ cls, /** @type {string} */ label, /** @type {any[]} */ first, /** @type {(height: number) => Promise<any[]>} */ older, /** @type {(block: any) => HTMLElement} */ item, /** @type {HTMLElement} */ lead) {
  const list = el("ol", { className: cls, tabIndex: 0, ariaLabel: label }, lead, first.map(item)), more = el("li", { className: "more", ariaHidden: "true" });
  let newest = first[0]?.height ?? 0, oldest = first.at(-1)?.height ?? 0, busy = false;
  list.append(more);
  new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting || busy || oldest <= 0 || list.children.length > 200) return;
    busy = true;
    const next = await older(oldest - 1);
    if (next.length) more.before(...next.map(item)), (oldest = next.at(-1).height);
    else more.remove();
    busy = false;
  }, { root: list, rootMargin: "0px 600px 0px 0px" }).observe(more);
  return Object.assign(list, { add: (/** @type {any[]} */ blocks) => {
    const fresh = blocks.filter((b) => b.height > newest);
    if (!fresh.length) return;
    const items = fresh.map((b) => Object.assign(item(b), { className: "new" }));
    // (A row may open with a card of its own, the block not found yet: new blocks land after it.)
    lead ? lead.after(...items) : list.prepend(...items);
    newest = fresh[0].height;
  } });
}

/** What a full block (the API's) says in a line or two. */
export function blockFacts(/** @type {any} */ b) {
  const x = b.extras ?? {};
  return {
    height: /** @type {number} */ (b.height), time: /** @type {number} */ (b.timestamp), slug: x.pool?.slug ?? "unknown", name: x.pool?.slug === "unknown" ? "No known pool" : (x.pool?.name ?? "No known pool"),
    txs: /** @type {number} */ (b.tx_count), fees: (x.totalFees ?? 0) / 1e8, reward: (x.reward ?? 0) / 1e8, full: b.weight / 4e6, median: x.medianFee ?? 0, tag: tagText(x.coinbaseSignatureAscii ?? ""),
    match: /** @type {number | null} */ (x.matchRate ?? null), empty: b.tx_count === 1, bip54: !!x.coinbaseBip54, sv2: /sv2\//i.test(x.coinbaseSignatureAscii ?? ""), bip110: !!(b.version & 16) && b.version >>> 29 === 1,
  };
}

/**
 * One pool's record in plain values.
 * @param {Awaited<ReturnType<typeof import("./data.js").pool>>} p
 */
export function poolFacts(p) {
  const about = p.about, last = p.found.map(blockFacts), days = p.share.length;
  // Missing days are skipped, never read as zero; every series has a value on the pool's first day.
  const latest = (/** @type {(number | null)[]} */ v) => /** @type {number} */ (v.findLast((x) => x !== null));
  const peak = p.share.reduce((best, v, i) => (v !== null && v > /** @type {number} */ (p.share[best]) ? i : best), 0), year = p.daily.slice(-365), counted = year.filter((v) => v !== null);
  return {
    name: /** @type {string} */ (about.pool.name), link: /** @type {string} */ (about.pool.link), site: String(about.pool.link).replace(/^https?:\/\/(www\.)?|\/$/g, ""),
    addresses: /** @type {string[]} */ (about.pool.addresses), tags: /** @type {string[]} */ (about.pool.regexes), blocks: /** @type {number} */ (about.blockCount.all), first: dayDate(p.start), lastBlock: last[0],
    peak: { share: /** @type {number} */ (p.share[peak]), day: p.start + peak }, hashrate: latest(p.hashrate), earned: latest(p.coinbase), fees: latest(p.fees), month: latest(p.coinbaseMonth),
    empty: latest(p.empty), bip54: p.bip54.at(-1) ?? null, sv2: last.filter((b) => b.sv2).length, bip110: last.filter((b) => b.bip110).length,
    best: year.reduce((best, v, i) => (v !== null && v > best.n ? { n: v, day: p.start + days - year.length + i } : best), { n: 0, day: 0 }), perDay: counted.reduce((s, v) => s + v, 0) / counted.length,
    writes: [...new Set(last.map((b) => b.tag).filter(Boolean))].slice(0, 3),
  };
}

/**
 * The time frames as one row of choices; `pick` is called with the chosen frame.
 * @template {{ key: string, label: string }} F
 * @param {F[]} frames @param {F} current @param {(frame: F) => void} pick
 */
export function frameSwitch(frames, current, pick) {
  const buttons = frames.map((f) => el("button", { type: "button", role: "radio", ariaChecked: String(f === current), onclick: () => (buttons.forEach((b, i) => b.setAttribute("aria-checked", String(frames[i] === f))), pick(f)) }, f.label));
  return el("div", { className: "frames", role: "radiogroup", ariaLabel: "Time frame" }, buttons);
}

/** Bitview's mark and name, home; on a pool's page, then a link back to Miners. */
export const brand = (/** @type {boolean} */ back) =>
  el("div", { className: "brand" }, el("a", { href: "/", ariaLabel: "Bitview, home" }, el("img", { src: "/assets/logo/logo.svg", alt: "", width: 20, height: 20 }), el("b", {}, "Bitview")), ...(back ? [el("span", { ariaHidden: "true" }, "/"), el("a", { href: "/miners/" }, "Miners")] : []));
