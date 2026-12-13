// @ts-check

import { Line } from "./line.js";
import { NOISE } from "./timeline.js";
import { OWN_FROM, barStyle } from "./bar-style.js";
import { inkOn, legible } from "./color.js";
import { compact } from "./format.js";
import { pill } from "./tags.js";

const ROUND_UP = [0, 0, 0, 0], ROUND_DOWN = [0, 0, 0, 0];
export const PARTIAL = 0.4;
const OWN = new Float64Array(2);
/**
 * A cut bar (see Scale's `cap`): its head rises `RISE` past the farthest of the rest, broken across its middle by a gap
 * of the background `GAP` thick, its value in a pill beside the head, `CLEAR` from it. Its head's room is asked of its
 * pane's scale on its side.
 */
const PILL_HEIGHT = 14, RISE = PILL_HEIGHT + 3, CLEAR = 3, GAP = 3;
/** Its pill kept this far inside the first and last bars' outer sides, clear of what a page draws there. */
const INSET = 6;
/** The cut bar's head: see #head. */
const HEAD = new Float64Array(4);
/** Found once a draw, every color's pass reading it. */
let FAR = new Int32Array(0), FAR_FROM = 0;

/**
 * @param {CanvasRenderingContext2D} g @param {number} x @param {number} width @param {number} y @param {number} baseY
 * @param {number} sign @param {number} dpr @param {number} pad @param {number} radius @param {boolean} open its base end kept where it is
 */
function barShape(g, x, width, y, baseY, sign, dpr, pad, radius, open) {
  if (!sign) return;
  const up = sign > 0, height = Math.max(1 / dpr, up ? baseY - y : y - baseY), near = open ? 0 : pad;
  const top = up ? baseY - height - pad : baseY - near, tall = height + pad + near;
  if (tall <= 0) return;
  if (radius) g.roundRect(x, top, width, tall, up ? ROUND_UP : ROUND_DOWN);
  else g.rect(x, top, width, tall);
}

export class Bars extends Line {
  /**
   * `edge`: a hollow bar, a 1px line of this colour just inside its box but along its base, `color` its fill. `format`:
   * a cut bar's value, in its pill (asked as it's drawn: it may read the page's state).
   * @param {{ values?: Float64Array, base?: number, color?: string, colors?: Uint8Array | Uint16Array | null, palette?: string[], gradient?: import("./color.js").Gradient | null, radius?: number | ((spacing: number) => number), outline?: string | null, edge?: string | null, partial?: boolean, format?: ((v: number) => string) | null }} [options]
   */
  constructor({ values, base = 0, color = "#f7f8f8", colors = null, palette = [], gradient = null, radius = 2, outline = null, edge = null, partial = false, format = null } = {}) {
    super({ values, color, colors, palette, gradient, marker: 0, outline, partial });
    this.words = format ?? compact;
    this.base = base;
    this.radius = radius;
    this.edge = edge;
    /** The bar its scale's `cap` cut this fit, -1 none. */
    this.cut = -1;
  }

  /** @param {Parameters<Line["setStyle"]>[0] & { radius?: number | ((spacing: number) => number), base?: number, edge?: string | null }} look */
  setStyle({ radius = this.radius, base = this.base, edge = this.edge, ...look }) {
    super.setStyle(look);
    (this.radius = radius), (this.base = base), (this.edge = edge);
  }

  /**
   * Its farthest from its base between `a` and `b`, that bar's index, and the next farthest: `out` [far, at, next].
   * @param {number} a @param {number} b @param {Float64Array} out
   */
  peaks(a, b, out) {
    const values = this.values, base = this.base;
    let far = 0, at = -1, next = 0;
    for (let i = Math.max(0, a), last = Math.min(values.length - 1, b); i <= last; i++) {
      const off = Math.abs(values[i] - base);
      if (off > far) (next = far), (far = off), (at = i);
      else if (off > next) next = off;
    }
    (out[0] = far), (out[1] = at), (out[2] = next);
  }

  /** @param {number} spacing @param {Float64Array} out */
  margins(spacing, out) {
    if (this.cut >= 0) out[this.values[this.cut] > this.base ? 0 : 1] = RISE;
  }

  /** @param {number} a @param {number} b @param {boolean} positive @param {Float64Array} out */
  extent(a, b, positive, out) {
    (OWN[0] = Infinity), (OWN[1] = -Infinity);
    const cut = this.cut;
    if (cut >= a && cut <= b) super.extent(a, cut - 1, positive, OWN), super.extent(cut + 1, b, positive, OWN);
    else super.extent(a, b, positive, OWN);
    if (!(OWN[0] <= OWN[1])) return;
    if (!positive || this.base > 0) (OWN[0] = Math.min(OWN[0], this.base)), (OWN[1] = Math.max(OWN[1], this.base));
    (out[0] = Math.min(out[0], OWN[0])), (out[1] = Math.max(out[1], OWN[1]));
  }

  /**
   * @param {CanvasRenderingContext2D} g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   * @param {number} x0 @param {number} x1 @param {number} dpr @param {import("./pane.js").Theme} [theme]
   */
  draw(g, time, scale, x0, x1, dpr, theme) {
    if (!this.values.length) return;
    const colors = this.pointColors(), palette = this.pointPalette(), partial = time.spacing >= OWN_FROM ? this.partialAt() : -1;
    // (Hollow: the edge's colour over the whole box, the fill inside it.)
    const inner = this.edge ? -1 : 0;
    if (time.spacing < OWN_FROM) this.#farthest(time, scale, Math.floor(x0) - 3, Math.ceil(x1) + 3);
    if (this.outline) (g.fillStyle = this.outline), g.beginPath(), this.#shapes(g, time, scale, x0, x1, dpr, null, -1, Math.max(1.5, 1 / dpr), partial), g.fill();
    if (this.edge) (g.fillStyle = this.edge), g.beginPath(), this.#shapes(g, time, scale, x0, x1, dpr, null, -1, 0, partial), g.fill();
    for (let pass = colors ? 0 : -1; pass < (colors ? palette.length : 0); pass++) {
      g.fillStyle = pass < 0 ? this.color : palette[pass];
      g.beginPath();
      this.#shapes(g, time, scale, x0, x1, dpr, colors, pass, inner, partial);
      g.fill();
    }
    if (this.cut >= 0 && theme) this.#tear(g, time, scale, x0, x1, dpr, theme);
    if (partial < 0 || time.x(partial) < x0 - time.spacing || time.x(partial) > x1 + time.spacing) return;
    const alpha = g.globalAlpha;
    g.globalAlpha = alpha * PARTIAL;
    if (this.outline) (g.fillStyle = this.outline), g.beginPath(), this.#shapes(g, time, scale, x0, x1, dpr, null, -1, Math.max(1.5, 1 / dpr), -1, partial), g.fill();
    g.fillStyle = this.colorAt(partial);
    g.beginPath();
    this.#shapes(g, time, scale, x0, x1, dpr, null, -1, 0, -1, partial);
    g.fill();
    g.globalAlpha = alpha;
  }

  /** The cut bar's end: `RISE` past the scale's end on its side. @param {import("./scale.js").Scale} scale @param {number} v */
  #cutEnd(scale, v) {
    return v > this.base ? scale.y(scale.hi) - RISE : scale.y(scale.lo) + RISE;
  }

  /**
   * The cut bar's head across the plot, into HEAD: [left, right, its end, up (1) or down (0)]; false where it's out of view.
   * @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale @param {number} x0 @param {number} x1 @param {number} dpr
   */
  #head(time, scale, x0, x1, dpr) {
    const i = this.cut, v = this.values[i], x = time.x(i);
    if (!(v === v) || x < x0 - time.spacing || x > x1 + time.spacing) return false;
    const half = barStyle(time.spacing, 0).width / 2, left = time.spacing >= OWN_FROM ? time.snap(x - half, dpr) : Math.floor(x);
    (HEAD[0] = left), (HEAD[1] = time.spacing >= OWN_FROM ? time.snap(x + half, dpr) : left + 1), (HEAD[2] = this.#cutEnd(scale, v)), (HEAD[3] = v > this.base ? 1 : 0);
    return true;
  }

  /**
   * The cut bar's break: a zigzag gap of the background across its head, as a tear.
   * @param {CanvasRenderingContext2D} g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   * @param {number} x0 @param {number} x1 @param {number} dpr @param {import("./pane.js").Theme} theme
   */
  #tear(g, time, scale, x0, x1, dpr, theme) {
    if (!this.#head(time, scale, x0, x1, dpr)) return;
    const [left, right, end, up] = HEAD, at = Math.round((end + (up ? 1 : -1) * (RISE - GAP) / 2) * dpr) / dpr;
    // (Teeth about 5px wide, each GAP of the background deep; one on the narrowest bars.)
    const teeth = Math.max(1, Math.round((right - left) / 5)), step = (right - left) / teeth, tooth = Math.min(2.5, step / 2);
    g.fillStyle = theme.background;
    g.beginPath(), g.moveTo(left, at);
    for (let k = 0; k < teeth; k++) g.lineTo(left + (k + 0.5) * step, at - tooth), g.lineTo(left + (k + 1) * step, at);
    for (let k = teeth; k > 0; k--) g.lineTo(left + (k - 0.5) * step, at - tooth + GAP), g.lineTo(left + (k - 1) * step, at + GAP);
    g.closePath(), g.fill();
  }

  /**
   * The cut bar's value, in a pill beside its head (after it where there's room, else before), filled in its colour, or
   * outlined where it's hollow. On its pane's layer over the rest, last: it covers what it touches (a page's lines too).
   * @param {CanvasRenderingContext2D} g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   * @param {number} x0 @param {number} x1 @param {number} dpr @param {import("./pane.js").Theme} theme
   * @param {(x: number, y: number, width: number, height: number) => void} drew
   */
  drawCut(g, time, scale, x0, x1, dpr, theme, drew) {
    if (this.cut < 0 || !this.#head(time, scale, x0, x1, dpr)) return;
    const [left, right, end, up] = HEAD, i = this.cut;
    const hollow = Boolean(this.edge), color = hollow ? theme.background : this.colorAt(i), edge = this.edge ?? "", words = this.words(this.values[i]);
    (g.font = theme.font), (g.textBaseline = "middle");
    const wide = g.measureText(words).width + 12, first = time.x(-0.5) + INSET, last = time.x(this.values.length - 0.5) - INSET, after = right + CLEAR + wide <= last;
    const y = Math.round((up ? end + PILL_HEIGHT / 2 : end - PILL_HEIGHT / 2) * dpr) / dpr;
    pill(g, words, color, hollow ? legible(edge, theme.background) : inkOn(color), after ? right + CLEAR : left - CLEAR, y, after ? "left" : "right", PILL_HEIGHT, edge, [first, last]);
    // (Its row between the first and last bars: wherever the pill was clamped to.)
    drew(first, y - PILL_HEIGHT / 2, last - first, PILL_HEIGHT);
  }

  /**
   * @param {CanvasRenderingContext2D} g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   * @param {number} x0 @param {number} x1 @param {number} dpr @param {Uint8Array | Uint16Array | null} colors @param {number} pass @param {number} pad
   * @param {number} [skip] none: -1 @param {number} [only] all: -1
   */
  #shapes(g, time, scale, x0, x1, dpr, colors, pass, pad, skip = -1, only = -1) {
    const values = this.values, n = values.length, base = this.base, log = scale.mode === "log";
    const spacing = time.spacing, wide = spacing >= OWN_FROM, baseY = scale.y(log && !(base > 0) ? scale.lo : base);
    const style = barStyle(spacing, typeof this.radius === "function" ? this.radius(spacing) : this.radius);
    const half = style.width / 2, radius = style.radius > 0 ? Math.max(0, style.radius + pad) : 0;
    ROUND_UP[0] = ROUND_UP[1] = ROUND_DOWN[2] = ROUND_DOWN[3] = radius;
    const a = Math.max(0, Math.floor(time.index(x0)) - 1), b = Math.min(n - 1, Math.ceil(time.index(x1)) + 1);
    if (wide) {
      for (let i = only < 0 ? a : Math.max(a, only); i <= (only < 0 ? b : Math.min(b, only)); i++) {
        const v = values[i];
        if (!(log ? v > 0 : v === v) || i === skip || (colors && colors[i] !== pass)) continue;
        const x = time.x(i), y = i === this.cut ? this.#cutEnd(scale, v) : scale.y(v);
        const left = time.snap(x - half, dpr) - pad, right = time.snap(x + half, dpr) + pad;
        barShape(g, left, right - left, y, baseY, Math.sign(v - base), dpr, pad, radius, pad < 0);
      }
      return;
    }
    for (let x = Math.floor(x0 - pad) - 1; x <= Math.ceil(x1 + pad) + 1; x++) {
      const far = FAR[x - FAR_FROM];
      if (far < 0 || (colors && colors[far] !== pass)) continue;
      if (pad < 0) continue;
      const y = far === this.cut ? this.#cutEnd(scale, values[far]) : scale.y(values[far]);
      barShape(g, x - pad, 1 + 2 * pad, y, baseY, Math.sign(values[far] - base), dpr, pad, 0, false);
    }
  }

  /** @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale @param {number} from @param {number} to */
  #farthest(time, scale, from, to) {
    if (FAR.length < to - from + 1) FAR = new Int32Array(to - from + 1);
    FAR_FROM = from;
    for (let x = from; x <= to; x++) FAR[x - from] = this.farthestIn(time, scale, x);
  }

  /**
   * The point the pixel column `x` draws for all of its own, zoomed out: its farthest from the base; -1 where it has none or each point has its own bar.
   * @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale @param {number} x whole
   */
  farthestIn(time, scale, x) {
    if (time.spacing >= OWN_FROM) return -1;
    const values = this.values, base = this.base, log = scale.mode === "log";
    const b = Math.min(values.length - 1, Math.ceil(time.index(x + 1) - NOISE) - 1);
    let far = -1, most = -1;
    for (let i = Math.max(0, Math.ceil(time.index(x) - NOISE)); i <= b; i++) {
      const v = values[i];
      if (!(log ? v > 0 : v === v)) continue;
      const off = Math.abs(v - base);
      if (off > most) (most = off), (far = i);
    }
    return far;
  }
}
