// @ts-check
// Bars a capped scale may break (see Scale's `cap`), in their own module: only a page that draws them loads it.

import { Bars } from "./bars.js";
import { OWN_FROM, barStyle } from "./bar-style.js";
import { inkOn, legible } from "./color.js";
import { compact } from "./format.js";
import { pill } from "./tags.js";

/**
 * A cut bar: its head rises `RISE` past the farthest of the rest, broken across its middle by a gap of the background
 * `GAP` thick, its value in a pill beside the head, `CLEAR` from it. Its head's room is asked of its pane's scale on its
 * side.
 */
const PILL_HEIGHT = 14, RISE = PILL_HEIGHT + 3, CLEAR = 3, GAP = 3;
/** Its pill kept this far inside the first and last bars' outer sides, clear of what a page draws there. */
const INSET = 6;
/** The cut bar's head: see #head. */
const HEAD = new Float64Array(4);

export class BrokenBars extends Bars {
  /**
   * `format`: a cut bar's value, in its pill (asked as it's drawn: it may read the page's state).
   * @param {ConstructorParameters<typeof Bars>[0] & { format?: ((v: number) => string) | null }} [options]
   */
  constructor({ format = null, ...options } = {}) {
    super(options);
    this.words = format ?? compact;
    /** The bar its pane's scale cut (see Scale's `cap`), -1 none: set by the pane as it fits the scale. */
    this.cut = -1;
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

  /** The cut bar left out. @param {number} a @param {number} b @param {boolean} positive @param {Float64Array} out */
  extent(a, b, positive, out) {
    const cut = this.cut;
    if (cut >= a && cut <= b) super.extent(a, cut - 1, positive, out), super.extent(cut + 1, b, positive, out);
    else super.extent(a, b, positive, out);
  }

  /**
   * @param {CanvasRenderingContext2D} g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   * @param {number} x0 @param {number} x1 @param {number} dpr @param {import("./pane.js").Theme} [theme]
   */
  draw(g, time, scale, x0, x1, dpr, theme) {
    const i = this.cut, values = this.values;
    if (i < 0) return super.draw(g, time, scale, x0, x1, dpr);
    const v = this.#value();
    // (The cut bar drawn as Bars draws any: its value, for this draw only, the one at its end. Bars knows no cut.)
    values[i] = scale.value(this.#end(scale, v));
    try {
      super.draw(g, time, scale, x0, x1, dpr);
    } finally {
      values[i] = v;
    }
    if (!theme) throw new Error("bitview-charts: a broken bar's tear is drawn in its theme's background, and none was given");
    this.#tear(g, time, scale, x0, x1, dpr, theme);
  }

  /**
   * The cut bar's value. Its pane cuts only a bar with one, at the fit just before each draw: a bar with none here is
   * a library bug, said, never drawn as something else.
   */
  #value() {
    const v = this.values[this.cut];
    if (!Number.isFinite(v)) throw new Error(`bitview-charts BrokenBars: the cut bar ${this.cut} has no value (${v}): its values changed between its pane's fit and its draw`);
    return v;
  }

  /** The cut bar's end: `RISE` past the scale's end on its side. @param {import("./scale.js").Scale} scale @param {number} v */
  #end(scale, v) {
    return v > this.base ? scale.y(scale.hi) - RISE : scale.y(scale.lo) + RISE;
  }

  /**
   * The cut bar's head across the plot, into HEAD: [left, right, its end, up (1) or down (0)]; false where it's out of view.
   * @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale @param {number} x0 @param {number} x1 @param {number} dpr
   */
  #head(time, scale, x0, x1, dpr) {
    const i = this.cut, v = this.#value(), x = time.x(i);
    if (x < x0 - time.spacing || x > x1 + time.spacing) return false;
    const half = barStyle(time.spacing, 0).width / 2, left = time.spacing >= OWN_FROM ? time.snap(x - half, dpr) : Math.floor(x);
    (HEAD[0] = left), (HEAD[1] = time.spacing >= OWN_FROM ? time.snap(x + half, dpr) : left + 1), (HEAD[2] = this.#end(scale, v)), (HEAD[3] = v > this.base ? 1 : 0);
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
   * The cut bar's value, in a pill beside its head (after it where there's room between the first and last bars, else
   * before it; where neither side has room, none: the tear alone says the bar is cut), filled in its colour, or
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
    const wide = g.measureText(words).width + 12, first = time.x(-0.5) + INSET, last = time.x(this.values.length - 0.5) - INSET;
    const x = right + CLEAR + wide <= last ? right + CLEAR : left - CLEAR - wide >= first ? left - CLEAR - wide : null;
    if (x === null) return;
    const y = Math.round((up ? end + PILL_HEIGHT / 2 : end - PILL_HEIGHT / 2) * dpr) / dpr;
    pill(g, words, color, hollow ? legible(edge, theme.background) : inkOn(color), x, y, "left", PILL_HEIGHT, edge, null, wide);
    drew(x, y - PILL_HEIGHT / 2, wide, PILL_HEIGHT);
  }
}
