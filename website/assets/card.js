// @ts-check
// Bitview's share cards: what every card must be, and Bitview's mark on it, drawn the same on every card. How a card is
// made (its size, density, theme, quality, each page's recipe) is cards.json, read by scripts/home.mjs for the release
// cards and by bitviewd for cards made on demand: both shoot a page the same way, through this module's `drawn` and
// `finish`; a chart's card is Studio's card(), by these rules.
import RECIPE from "./cards.json" with { type: "json" };

/**
 * In a card's px (WIDTH×HEIGHT): every word at least TEXT (a card is shown 506 wide in a feed, ×0.42, and 300 in a
 * list, ×0.25), its name (its title's, before " · Bitview") at least HEADLINE; none within EDGE of a side (5%: a 16:9
 * crop or rounded corners lose nothing). Words smaller are taken off a card, not shrunk. X lays the page's title over
 * the bottom left (BAND, its width and height): no word sits there.
 */
export const CARD = { WIDTH: RECIPE.width, HEIGHT: RECIPE.height, TEXT: 32, HEADLINE: 64, EDGE: [60, 32], BAND: [680, 120] };

const FACE = "Inter", LOGO = "/assets/logo/logo.svg";
/** @type {Promise<{ logo: HTMLImageElement, ratio: number }> | undefined} */
let loaded;
/** Its face and logo, once: the page's own Inter, added here where the page declares none, so a page never loads two
 * faces of one font; the logo's width over its height from its own viewBox. */
const load = () => (loaded ??= (async () => {
  const [faces, svg] = await Promise.all([document.fonts.load(`${CARD.TEXT}px ${FACE}`, "Bitview"), fetch(LOGO).then((r) => r.text())]);
  if (!faces.length) document.fonts.add(await new FontFace(FACE, "url(/assets/fonts/InterVariable.core.woff2)", { weight: "100 900" }).load());
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/\s+/).map(Number) ?? [];
  if (!(w > 0 && h > 0)) throw new Error(`${LOGO}: no viewBox to size the mark by`);
  const logo = new Image();
  logo.src = LOGO;
  await logo.decode();
  return { logo, ratio: w / h };
})());

/**
 * Bitview's mark in the card's top right corner, at its edge: the logo and "Bitview" on a dark pill that reads on any
 * ground. On a card whose numbers change, `date` (the day they were read, "11 Dec 2026") follows the name in the same
 * pill, as a dateline: a picture a feed keeps isn't live. `scale`: the canvas's px per card px. Returns its box, in card
 * px, where no word of the card may sit.
 * @param {CanvasRenderingContext2D} context @param {number} scale @param {string} [date]
 * @returns {Promise<{ left: number, top: number, right: number, bottom: number }>}
 */
export async function drawMark(context, scale, date) {
  const { logo, ratio } = await load(), [right, top] = CARD.EDGE, LOGO_HEIGHT = 30, GAP = 10, PAD = [14, 18], HEIGHT = 50, RULE = 32;
  const NAME = `650 ${CARD.TEXT}px "${FACE}"`, DATE = `500 ${CARD.TEXT}px "${FACE}"`;
  context.save();
  context.scale(scale, scale);
  context.font = NAME;
  const name = context.measureText("Bitview").width;
  context.font = DATE;
  const dated = date ? RULE + context.measureText(date).width : 0;
  const width = PAD[0] + LOGO_HEIGHT * ratio + GAP + name + dated + PAD[1], x = CARD.WIDTH - right - width, nameX = x + PAD[0] + LOGO_HEIGHT * ratio + GAP, middle = top + HEIGHT / 2 + 1;
  context.fillStyle = "rgb(16 16 18 / 0.86)";
  context.beginPath();
  context.roundRect(x, top, width, HEIGHT, HEIGHT / 2);
  context.fill();
  context.drawImage(logo, x + PAD[0], top + (HEIGHT - LOGO_HEIGHT) / 2, LOGO_HEIGHT * ratio, LOGO_HEIGHT);
  context.textBaseline = "middle";
  context.fillStyle = "#fff";
  context.font = NAME;
  context.fillText("Bitview", nameX, middle);
  if (date) {
    context.fillStyle = "rgb(255 255 255 / 0.62)";
    context.fillRect(nameX + name + RULE / 2 - 1, top + 13, 2, HEIGHT - 26);
    context.font = DATE;
    context.fillText(date, nameX + name + RULE, middle);
  }
  context.restore();
  return { left: x, top, right: CARD.WIDTH - right, bottom: top + HEIGHT };
}

/** The day a card's numbers were read, in its mark where they change: today, as "11 Dec 2026". */
const today = () => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date());

/** Resolves once the page is drawn as it will be shot: its root without `data-drawing` (which a page that builds after
 * it loads has, empty, from its markup until all it shows is final, as the network's quiet doesn't see what a worker
 * reads or a page computes), its fonts in, two frames on; throws at once if the page sets it to why it can't finish.
 * Called once the page has loaded. */
export async function drawn() {
  const root = document.documentElement, drawing = () => root.getAttribute("data-drawing");
  if (drawing() === "") await new Promise((done) => new MutationObserver((_, seen) => drawing() === "" || (seen.disconnect(), done(undefined))).observe(root, { attributeFilter: ["data-drawing"] }));
  const failed = drawing();
  if (failed) throw new Error(`its page can't be drawn: ${failed}`);
  await document.fonts.ready;
  await frames();
}

const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/**
 * A drawn page (`drawn`) finished as its card, by its recipe in cards.json. One that `draws` its card hands it over
 * whole, drawn by its own code to these rules: that global's card(), a JPEG's data URL, as `{ jpeg }`. One that's `own`
 * styles its own card under `[data-card]` and says so with `--card: own` there: Bitview's mark goes in its top right
 * corner, dated where the page says its numbers change (`--card-dated: yes`), and each word that breaks CARD is named
 * in `broken` (its element, its size, where; or its name, `title`, missing as a headline); a canvas's words aren't
 * read (a canvas keeps none). Any other is shot as it is: `{}`.
 * @param {{ draws?: string, own?: boolean }} recipe @param {string} markup its name, its page's head's title before " · Bitview",
 * as marked up (its character references are read here, as a browser reads a title)
 * @returns {Promise<{ jpeg?: string, own?: boolean, broken?: string[] }>}
 */
export async function finish(recipe, markup) {
  const title = new DOMParser().parseFromString(`<title>${markup}</title>`, "text/html").title;
  if (recipe.draws) return { jpeg: await /** @type {any} */ (globalThis)[recipe.draws].card(location.href, { date: today() }) };
  if (!recipe.own) return {};
  if (getComputedStyle(document.documentElement).getPropertyValue("--card").trim() !== "own") return { own: false };
  const { TEXT, HEADLINE, EDGE: [ex, ey], BAND: [bw, bh] } = CARD, k = CARD.WIDTH / innerWidth, H = innerHeight * k;
  // (Bitview's mark drawn first: no word may sit under it. Over all of it, on a canvas of its own as large as the card
  // is shot.)
  const canvas = document.createElement("canvas");
  canvas.width = CARD.WIDTH * RECIPE.density, canvas.height = H * RECIPE.density;
  Object.assign(canvas.style, { position: "fixed", inset: 0, width: "100vw", height: "100vh", zIndex: 2147483647, pointerEvents: "none" }); // A card is shot in a window of its own size, with no toolbar to resize it.
  const dated = getComputedStyle(document.documentElement).getPropertyValue("--card-dated").trim() === "yes";
  const mark = await drawMark(/** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d")), RECIPE.density, dated ? today() : undefined);
  /** @type {(e: Element) => string} */
  const name = (e) => e.id ? "#" + e.id : e.tagName.toLowerCase() + (e.classList.length ? "." + [...e.classList].join(".") : "") + (e.parentElement && !e.id ? " in " + name(e.parentElement) : "");
  const named = new RegExp("\\b" + /** @type {any} */ (RegExp).escape(title) + "\\b", "i"), /** @type {string[]} */ broken = [];
  let titled = false;
  // (Seen: its box cut by every box above it that clips; clipped to nothing, as our visually hidden words are, unseen.)
  /** @type {(e: Element, rect: DOMRect) => { left: number, top: number, right: number, bottom: number, width: number, height: number } | null} */
  const seen = (e, rect) => {
    let [l, t, r, b] = [rect.left, rect.top, rect.right, rect.bottom];
    for (let at = /** @type {Element | null} */ (e); at && at !== document.documentElement; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.clipPath.startsWith("inset(50%")) return null;
      if (at === e || style.overflowX === "visible" && style.overflowY === "visible") continue;
      const box = at.getBoundingClientRect();
      [l, t, r, b] = [Math.max(l, box.left), Math.max(t, box.top), Math.min(r, box.right), Math.min(b, box.bottom)];
    }
    return r - l >= 2 && b - t >= 2 ? { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t } : null;
  };
  /** @type {(e: Element, box: DOMRect, size: number, what: string) => void} */
  const look = (e, box, size, what) => {
    const rect = seen(e, box);
    if (!rect || !rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 || rect.left * k >= CARD.WIDTH || rect.top * k >= H) return;
    const at = [rect.left * k, rect.top * k, rect.right * k, rect.bottom * k].map(Math.round), px = Math.round(size * k * 10) / 10;
    if (px >= HEADLINE && named.test(what)) titled = true;
    if (px < TEXT) broken.push(`${name(e)} "${what.slice(0, 24)}": ${px} px, under ${TEXT}`);
    if (at[0] < ex || at[1] < ey || at[2] > CARD.WIDTH - ex || at[3] > H - ey) broken.push(`${name(e)} "${what.slice(0, 24)}": at ${at.join(" ")}, within ${ex}×${ey} of a side`);
    if (at[0] < mark.right && at[2] > mark.left && at[1] < mark.bottom && at[3] > mark.top) broken.push(`${name(e)} "${what.slice(0, 24)}": at ${at.join(" ")}, under Bitview's mark`);
    if (at[0] < bw && at[3] > H - bh) broken.push(`${name(e)} "${what.slice(0, 24)}": at ${at.join(" ")}, in the bottom left ${bw}×${bh}, where X lays its title`);
  };
  for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walk.nextNode(); ) {
    const text = /** @type {Text} */ (walk.currentNode), e = text.parentElement, what = text.data.trim();
    if (!what || !e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest("svg title, svg desc, script, style")) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const scale = e instanceof SVGGraphicsElement ? e.getScreenCTM()?.a ?? 1 : 1;
    look(e, range.getBoundingClientRect(), parseFloat(getComputedStyle(e).fontSize) * scale, what);
  }
  const measure = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(1, 1).getContext("2d"));
  for (const e of document.body.querySelectorAll("*")) for (const side of ["::before", "::after"]) {
    const style = getComputedStyle(e, side), what = style.content.replace(/^"|"$/g, "");
    if (style.content === "none" || style.content === "normal" || !/[\p{L}\p{N}]/u.test(what) && !style.content.startsWith("attr(") || !e.checkVisibility({ visibilityProperty: true })) continue;
    // (A pseudo-element has no box of its own to read: its line, at the top of its element's for ::before, the bottom for
    // ::after, from the element's start as wide as its words measure in its font.)
    const box = e.getBoundingClientRect(), line = Math.min(box.height, parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2);
    measure.font = style.font;
    const wide = Math.min(box.width, measure.measureText(what).width + (parseFloat(style.letterSpacing) || 0) * what.length);
    look(e, new DOMRect(box.x + (parseFloat(style.marginLeft) || 0), side === "::before" ? box.y : box.bottom - line, wide, line), parseFloat(style.fontSize), what + side);
  }
  if (!titled) broken.push(`its name, "${title}": not in words of ${HEADLINE} px or more`);
  document.documentElement.append(canvas);
  await frames();
  return { own: true, broken };
}
