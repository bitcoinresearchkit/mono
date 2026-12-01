// @ts-check
// A canvas plot over days, on a log or linear y, at the device's pixel ratio. Each chart draws its own marks on it.
import { dateOf, dayOf } from "../assets/lines/lines.js";

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ x0: number, x1: number, y0: number, y1: number, log?: boolean, pad?: { t: number, r: number, b: number, l: number } }} o
 */
export function frame(canvas, { x0, x1, y0, y1, log = true, pad = { t: 8, r: 8, b: 22, l: 8 } }) {
  const ratio = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * ratio), canvas.height = Math.round(h * ratio);
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const f = log ? Math.log : (/** @type {number} */ v) => v, f0 = f(y0), f1 = f(y1);
  const X = (/** @type {number} */ d) => pad.l + ((d - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Y = (/** @type {number} */ v) => pad.t + (1 - (f(v) - f0) / (f1 - f0)) * (h - pad.t - pad.b);
  const D = (/** @type {number} */ x) => x0 + ((x - pad.l) / (w - pad.l - pad.r)) * (x1 - x0);
  /** A path through value(d) for d from `from` to `to`, every `step` days, skipping missing values. */
  const path = (/** @type {(d: number) => number} */ value, /** @type {number} */ from, /** @type {number} */ to, step = 3) => {
    ctx.beginPath();
    let on = false;
    for (let d = from; ; d = Math.min(d + step, to)) {
      const v = value(d);
      if (v > 0) on ? ctx.lineTo(X(d), Y(v)) : ctx.moveTo(X(d), Y(v)), (on = true);
      else on = false;
      if (d >= to) break;
    }
  };
  const stroke = (/** @type {string} */ color, width = 1, dash = /** @type {number[]} */ ([])) => {
    ctx.strokeStyle = color, ctx.lineWidth = width, ctx.lineJoin = ctx.lineCap = "round";
    ctx.setLineDash(dash), ctx.stroke(), ctx.setLineDash([]);
  };
  return { ctx, w, h, X, Y, D, path, stroke, pad, c: palette() };
}

/** Year starts between two days, every `every` years. */
export const years = (/** @type {number} */ x0, /** @type {number} */ x1, every = 2) => {
  const out = [];
  for (let y = dateOf(x0).getUTCFullYear() + 1; ; y++) {
    const d = dayOf(`${y}-01-01`);
    if (d > x1) return out;
    if (y % every === 0) out.push({ d, y });
  }
};

const TOKENS = /** @type {const} */ (["ink", "soft", "floor", "guide", "field", "price", "rule", "band", "paper"]);
/** The page's colour tokens as the browser resolves them for the scheme in use (canvas can't read light-dark()), read
 * once a draw: each read restyles the probe. */
const palette = () => {
  const probe = document.body.appendChild(document.createElement("i")), style = getComputedStyle(probe);
  const c = /** @type {Record<(typeof TOKENS)[number], string>} */ (Object.fromEntries(TOKENS.map((name) => ((probe.style.color = `var(--${name})`), [name, style.color]))));
  probe.remove();
  return c;
};

