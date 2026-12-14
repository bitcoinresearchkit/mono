// @ts-check

import { adopt } from "./layer.js";
import { Line } from "./line.js";

/**
 * Words on a line: `at`, the point they're for (its index; none: the line's end in view), and `from`, with `at`, a span's
 * first point (a change's start). `className`, the page's for its look.
 * @typedef {{ series: import("./pane.js").Series & { values: Float64Array }, text: string, color: string, at?: number, from?: number, className?: string }} Annotation
 * @typedef {import("./timeline.js").Timeline} Timeline
 */

// (Over the crosshair's lines, z-index 1 and earlier in the chart, under a pane's dots, 2.)
const CSS = `
  :where(.bc-annotation) { position: absolute; z-index: 1; font: var(--bc-font); color: var(--bc-color); white-space: nowrap; pointer-events: none }
  :where(.bc-leaders) { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; overflow: visible; pointer-events: none }
  :where(.bc-leaders line) { stroke: var(--bc-color); stroke-width: 1 }
`;
/** Pixels: a name's gap from its line; the step its search moves by; how clear of a line it keeps while searching; how many steps out from its line it tries. */
const GAP = 5, STEP = 4, CLEAR = 2, OUT = 3;
/** A name this near its line, above or under it, reads as beside it: no leader. */
const REACH = GAP + OUT * STEP + 1;
/** Pixels: a note's gap from its line (one with `at`), so the leader to its point always shows, as a chart desk hangs a
 * date's note on a rule; and how far short of its point (or past it) its words end, off that rule. */
const LEAD = 16, SHORT = 12;
/** An annotation's gap from its line. @param {Annotation} label */
const gapOf = ({ at }) => (at === undefined ? GAP : LEAD);
/** Pixels between two names. */
const APART = 4;
/**
 * Where a note's words `w` wide on a point at column `x` of a plot `width` wide start first: ending SHORT before it, else
 * starting SHORT past it; NaN, neither fits. The fit keeps room over these columns and the search tries them first.
 * @param {number} x @param {number} w @param {number} width
 */
const noteStart = (x, w, width) => (x - SHORT - w >= 0 ? x - SHORT - w : x + SHORT + w < width ? x + SHORT : NaN);

/**
 * Words on a pane's lines, over its plot: a line's name at its end in its colour (as the Economist's chart style guide
 * labels lines), so no colour needs a key, or a note on a point or a span. Placed again by the chart's frame whenever
 * the view, the plot's size or anything the pane draws changes, allocating nothing but the strings it writes to the page.
 */
export class Annotations {
  /** The view they were last placed in (none till the first frame), and the device pixel ratio. @type {Timeline} */
  #time = /** @type {any} */ (null);
  #dpr = 1;
  /** What they were last placed for: the view, the plot's size and the pane's count of changes. */
  #placedFrom = NaN;
  #placedTo = NaN;
  #placedWidth = NaN;
  #placedHeight = NaN;
  #placedChanges = NaN;
  /** Each one's width and height, measured at each layout and when a face loads (a move doesn't change them). */
  #sizes = new Float64Array(0);
  #measured = false;
  /** Each one's place as last found: a point on its line (one with a value; NaN, none) and its offset from it. */
  #anchors = new Float64Array(0);
  /** Each one's point this frame: its own while in view, else its line's last in view; -1, none. */
  #points = new Int32Array(0);
  /** Refreshed at each change of the pane: the longest of their lines; each one's line's index in it; the series it shows (each in the way, named or not); which are on a log scale. */
  #longest = 0;
  #lines = new Int32Array(0);
  #shown = new Int32Array(0);
  #shownCount = 0;
  #log = new Uint8Array(0);
  /** The gridlines' heights, as last drawn. */
  #gridlines = new Float64Array(16);
  #gridCount = 0;
  /** Boxes words keep APART from (left, top, right, bottom): what the pane drew off its lines (a mark's dot, its words), then each one placed. */
  #placed = new Float64Array(64);
  #placedCount = 0;
  /** Made once. @param {number} l @param {number} t @param {number} r @param {number} b */
  #addBox = (l, t, r, b) => {
    if (this.#placedCount * 4 >= this.#placed.length) ((grown) => (grown.set(this.#placed), (this.#placed = grown)))(new Float64Array(this.#placed.length * 2));
    const k = this.#placedCount++ * 4;
    (this.#placed[k] = l), (this.#placed[k + 1] = t), (this.#placed[k + 2] = r), (this.#placed[k + 3] = b);
  };
  /** Each shown series' highest and lowest heights over a spot's columns (Infinity, -Infinity: none). */
  #spans = new Float64Array(0);
  // (A frame's: the plot to its line's end or its own, whichever is nearer; the points in view; the plot's height.)
  #edge = 0;
  #firstIn = 0;
  #lastIn = 0;
  #foot = 0;
  // (A span's columns, #col0 to the one before #col1, and its points, #point0 to #point1; its heights, highest first.)
  #col0 = 0;
  #col1 = 0;
  #point0 = 0;
  #point1 = -1;
  #range = new Float64Array(2);
  #span = new Float64Array(2);
  // (A search's: the place it's nearest to, and the spot found, with its distance across and up or down from it; NaN, none.)
  #nearLeft = NaN;
  #nearTop = NaN;
  #spotLeft = NaN;
  #spotTop = NaN;
  #across = Infinity;
  #upDown = Infinity;
  #inside = false;

  /** @param {import("./pane.js").Pane} pane its lines' */
  constructor(pane) {
    if (pane.annotations) throw new Error("bitview-charts: a pane has one Annotations");
    adopt(CSS);
    this.pane = pane;
    pane.annotations = this;
    /** A name's leader, drawn while it isn't beside its line; first, so it passes under the words. */
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.classList.add("bc-leaders"), this.svg.setAttribute("aria-hidden", "true");
    pane.frame.prepend(this.svg);
    /** @type {Annotation[]} */
    this.annotations = [];
    /** @type {HTMLSpanElement[]} */
    this.words = [];
    /** @type {SVGLineElement[]} */
    this.leaders = [];
    // (Measured, found again and the chart laid out again when a face loads: one their words are set in (a page's
    // italic) changes their size, so a note's room and the places kept at the old size too, and nothing in the chart
    // moves to place them. Let go with the pane's frame.)
    const loaded = () => {
      if (!this.svg.isConnected) return document.fonts.removeEventListener("loadingdone", loaded);
      (this.#measured = false), (this.#placedWidth = NaN), this.#anchors.fill(NaN);
      if (this.#time) pane.onLayout();
    };
    document.fonts.addEventListener("loadingdone", loaded);
  }

  /**
   * Shown from the chart's next frame (after a change, the chart's invalidate(), as for its other parts).
   * @param {Annotation[]} annotations in the order they're placed, the first nearest its line's end
   */
  set(annotations) {
    for (const { series, text, at, from } of annotations) {
      if (!this.pane.series.includes(series)) throw new Error(`bitview-charts: "${text}" is on a series not in its pane`);
      for (const i of [at, from]) if (i !== undefined && !(Number.isInteger(i) && i >= 0 && i < series.values.length)) throw new Error(`bitview-charts: "${text}" is for point ${i}, not one of its series' (0 to ${series.values.length - 1})`);
      if (from !== undefined && at === undefined) throw new Error(`bitview-charts: "${text}" has a span's first point but no point`);
    }
    const labels = (this.annotations = annotations), count = labels.length;
    for (const el of [...this.words, ...this.leaders]) el.remove();
    this.leaders = labels.map(({ color }) => {
      const line = this.svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "line"));
      line.style.setProperty("--bc-color", color);
      return line;
    });
    this.words = labels.map(({ text, color, className }) => {
      const p = this.pane.frame.appendChild(document.createElement("span"));
      (p.className = className ? `bc-annotation ${className}` : "bc-annotation"), (p.textContent = text), (p.style.visibility = "hidden");
      p.style.setProperty("--bc-color", color);
      return p;
    });
    (this.#sizes = new Float64Array(count * 2)), (this.#measured = false);
    this.#anchors = new Float64Array(count * 3).fill(NaN);
    (this.#points = new Int32Array(count)), (this.#lines = new Int32Array(count));
    (this.#placedWidth = NaN), (this.#placedChanges = NaN);
  }

  /**
   * Placed again if the view, the plot's size or anything the pane draws (a series' values, one hidden or shown, a
   * scale) changed since last.
   * @param {Timeline} time @param {number} dpr
   */
  follow(time, dpr) {
    const pane = this.pane, laid = this.#placedWidth !== time.width || this.#placedHeight !== pane.height;
    (this.#time = time), (this.#dpr = dpr);
    if (!laid && this.#placedFrom === time.from && this.#placedTo === time.to && this.#placedChanges === pane.changes) return;
    if (this.#placedChanges !== pane.changes) this.#refresh();
    (this.#placedFrom = time.from), (this.#placedTo = time.to), (this.#placedWidth = time.width), (this.#placedHeight = pane.height), (this.#placedChanges = pane.changes);
    if (this.annotations.length) this.#layOut(time, laid);
  }

  /**
   * For the pane's fit of `scale`: whether `k` is a note on one of its series with its point in view, then the highest
   * value under its words and its rule to that point in `out[0]` and the pixels it asks over that value in `out[1]`, its
   * height and LEAD. The values are the ones its search reads at its first start (noteStart, #columns): the points from
   * its words to its point's pixel column, either side, and the one each side, as the line runs to them.
   * @param {number} k @param {Timeline} time @param {import("./scale.js").Scale} scale @param {Float64Array} out
   */
  under(k, time, scale, out) {
    const { series, at } = this.annotations[k], pane = this.pane;
    if (at === undefined || series.hidden || pane.scaleOf(pane.series.indexOf(series)) !== scale) return false;
    const x = time.x(at), v = series.values;
    if (!(Number.isFinite(v[at]) && x >= 0 && x < time.width)) return false;
    this.#measure();
    const w = this.#sizes[2 * k], l = noteStart(x, w, time.width);
    if (l !== l) return false;
    const range = this.#range, a = Math.max(0, Math.floor(time.index(Math.floor(Math.min(l, x))))), b = Math.min(v.length - 1, Math.ceil(time.index(Math.floor(Math.max(l + w, x)) + 1)));
    (range[0] = Infinity), (range[1] = -Infinity);
    series.extent(a, b, scale.mode === "log", range, time);
    if (!(range[0] <= range[1])) return false;
    (out[0] = range[1]), (out[1] = this.#sizes[2 * k + 1] + LEAD);
    return true;
  }

  /** Each one's width and height, unless measured since a layout or a face loaded. */
  #measure() {
    if (this.#measured) return;
    for (let k = 0; k < this.words.length; k++) {
      // (Its fractional size: a whole pixel's rounding would end a note up to half a pixel off its point.)
      const box = this.words[k].getBoundingClientRect();
      (this.#sizes[2 * k] = box.width), (this.#sizes[2 * k + 1] = box.height);
    }
    this.#measured = true;
  }

  /** What hangs on the pane's series: their lines' lengths and places, which are shown and on a log scale. */
  #refresh() {
    const pane = this.pane, series = pane.series;
    if (this.#shown.length < series.length) (this.#shown = new Int32Array(series.length)), (this.#log = new Uint8Array(series.length)), (this.#spans = new Float64Array(series.length * 2));
    let shown = 0;
    for (let k = 0; k < series.length; k++) {
      if (!series[k].hidden && !series[k].crosshair) this.#shown[shown++] = k;
      this.#log[k] = pane.scaleOf(k).mode === "log" ? 1 : 0;
    }
    this.#shownCount = shown;
    this.#longest = 0;
    for (let k = 0; k < this.annotations.length; k++) (this.#lines[k] = series.indexOf(this.annotations[k].series)), (this.#longest = Math.max(this.#longest, this.annotations[k].series.values.length));
  }

  /** Annotation `k`'s point `i`'s height. @param {number} k @param {number} i */
  #y(k, i) {
    const series = this.annotations[k].series;
    return this.pane.y(series, series.values[i], this.#time);
  }

  /** Takes columns `l` to `r` inside the plot as the span; false, none there. @param {number} l @param {number} r */
  #columns(l, r) {
    const time = this.#time, from = this.#firstIn, to = this.#lastIn, last = Math.min(Math.floor(r), this.#edge - 1);
    (this.#col0 = Math.max(0, Math.floor(l))), (this.#col1 = last + 1);
    if (last < this.#col0) return false;
    const c0 = this.#col0, x1 = this.#col1;
    // (Its points from the first at or past c0 to the last before x1, found by the timeline then checked against x.)
    let a = Math.max(from, Math.ceil(time.index(c0)));
    while (a > from && time.x(a - 1) >= c0) a--;
    while (a <= to && time.x(a) < c0) a++;
    let b = Math.min(to, Math.ceil(time.index(x1)));
    while (b >= a && time.x(b) >= x1) b--;
    while (b < to && time.x(b + 1) < x1) b++;
    (this.#point0 = a), (this.#point1 = b);
    return true;
  }

  /**
   * Series `k`'s highest and lowest heights over the span as pixels, in #span (Infinity, -Infinity: none): its points'
   * in it (a log scale's above zero), and a line's where its segments enter and leave it (zoomed in, one segment
   * spreads over many columns), a segment joining two points with a height, both in view. Across a gap inside the
   * span, the heights of both runs together: a little stricter than each column's own, and no series has one today.
   * @param {number} k
   */
  #heights(k) {
    const pane = this.pane, time = this.#time, series = pane.series[k], range = this.#range, span = this.#span, a = this.#point0, b = this.#point1;
    (range[0] = Infinity), (range[1] = -Infinity), (span[0] = Infinity), (span[1] = -Infinity);
    if (a <= b) series.extent(a, b, this.#log[k] === 1, range, time);
    // (The scale puts a greater value higher.)
    if (range[0] <= range[1]) (span[0] = pane.y(series, range[1], time)), (span[1] = pane.y(series, range[0], time));
    if (!(series instanceof Line)) return;
    const v = series.values, from = this.#firstIn, end = Math.min(this.#lastIn, v.length - 1);
    for (let side = 0; side < 2; side++) {
      const i = side ? b + 1 : a, at = side ? this.#col1 : this.#col0;
      if (i - 1 < from || i > end) continue;
      const p = time.x(i - 1), q = time.x(i);
      if (!(p < at && at <= q)) continue;
      // (Between the two points' heights, as the line is drawn: straight on the plot, a log scale's too.)
      const y0 = pane.y(series, v[i - 1], time), y1 = pane.y(series, v[i], time);
      if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
      const cross = y0 + ((y1 - y0) * (at - p)) / (q - p);
      (span[0] = cross < span[0] ? cross : span[0]), (span[1] = cross > span[1] ? cross : span[1]);
    }
  }

  /** Annotation `k`'s line's heights over columns `l` to `r`, in #span. @param {number} k @param {number} l @param {number} r */
  #along(k, l, r) {
    if (this.#columns(l, r)) this.#heights(this.#lines[k]);
    else (this.#span[0] = Infinity), (this.#span[1] = -Infinity);
  }

  /** Each shown series' heights over columns `l` to `l + w`, in #spans: once for every spot in those columns; false, none there. @param {number} l @param {number} w */
  #spansOver(l, w) {
    if (!this.#columns(l, l + w)) return false;
    for (let s = 0; s < this.#shownCount; s++) this.#heights(this.#shown[s]), (this.#spans[2 * s] = this.#span[0]), (this.#spans[2 * s + 1] = this.#span[1]);
    return true;
  }

  /** Whether a box is APART from every placed box. @param {number} l @param {number} t @param {number} w @param {number} h */
  #apart(l, t, w, h) {
    const placed = this.#placed;
    for (let k = 0; k < this.#placedCount * 4; k += 4) if (!(l >= placed[k + 2] + APART || l + w <= placed[k] - APART || t >= placed[k + 3] + APART || t + h <= placed[k + 1] - APART)) return false;
    return true;
  }

  /**
   * Whether a box in the plot (past its line's end too) is clear of every shown series (by `m` pixels; `columns`, whether
   * #spans holds theirs over its columns, from #spansOver), every placed box and, with `gridded`, every gridline.
   * @param {number} l @param {number} t @param {number} w @param {number} h @param {number} m @param {boolean} gridded @param {boolean} columns
   */
  #clear(l, t, w, h, m, gridded, columns) {
    // (A hair's tolerance at the top: a note's room raised to fit it exactly puts its top at 0 give or take a rounding.)
    if (!(l >= 0 && l + w < this.#time.width && t >= -1e-6 && t + h <= this.#foot)) return false;
    if (columns) for (let s = 0; s < this.#shownCount; s++) if (this.#spans[2 * s + 1] > t - m && this.#spans[2 * s] < t + h + m) return false;
    if (gridded) for (let g = 0; g < this.#gridCount; g++) if (!(this.#gridlines[g] < t - m || this.#gridlines[g] > t + h + m)) return false;
    return this.#apart(l, t, w, h);
  }

  /**
   * A spot taken by a search: with no place to be near, the first (true: stop); else kept while nearest, a move across
   * ranked behind one up or down. @param {number} l @param {number} t
   */
  #take(l, t) {
    if (this.#nearLeft !== this.#nearLeft) return (this.#spotLeft = l), (this.#spotTop = t), true;
    const across = Math.abs(l - this.#nearLeft), upDown = Math.abs(t - this.#nearTop);
    if (across < this.#across || (across === this.#across && upDown < this.#upDown)) (this.#spotLeft = l), (this.#spotTop = t), (this.#across = across), (this.#upDown = upDown);
    return false;
  }

  /**
   * Takes each clear spot for `k`'s words from `l`, above or under its line from `l0` to `r0`, nearest the line first,
   * till #take says stop; true, it did.
   * @param {number} k @param {number} l @param {number} w @param {number} h @param {boolean} gridded @param {number} l0 @param {number} r0
   */
  #beside(k, l, w, h, gridded, l0, r0) {
    this.#along(k, l0, r0);
    const top = this.#span[0], bottom = this.#span[1], gap = gapOf(this.annotations[k]);
    if (!Number.isFinite(top)) return false;
    const columns = this.#spansOver(l, w);
    for (let out = 0; out <= OUT; out++) {
      const above = top - gap - out * STEP - h, under = bottom + gap + out * STEP;
      if (this.#clear(l, above, w, h, CLEAR, gridded, columns) && this.#take(l, above)) return true;
      if (this.#clear(l, under, w, h, CLEAR, gridded, columns) && this.#take(l, under)) return true;
    }
    return false;
  }

  /**
   * Whether `l` is a start `k`'s words may take (before `ends`, or a note's from `past`), and a spot there was taken: a
   * name's clear of its line under its words, a note's from its words to its point, under its rule too.
   * @param {number} k @param {number} l @param {number} w @param {number} h @param {boolean} gridded @param {number} ends @param {number} past @param {number} x its point's
   */
  #at(k, l, w, h, gridded, ends, past, x) {
    if (l >= 0 && l <= ends) return (this.#inside = true), this.#beside(k, l, w, h, gridded, l, past === Infinity ? l + w : x);
    // (Past its point, beside the line from its point on: past the line's end, that's its point alone.)
    if (l >= past && l + w < this.#time.width) return (this.#inside = true), this.#beside(k, l, w, h, gridded, x, l + w);
    return false;
  }

  /**
   * A clear spot for `k`'s words, in #spotLeft and #spotTop; false, none. Its words start left of `ends`, so they end at
   * its point (its line's end in view: the plot's or the line's), or a note's SHORT of it, so they never touch the
   * rule to it; a note's may start SHORT past its point instead. Near a place before (#nearLeft, #nearTop; NaN, none),
   * the spot nearest it, a move sideways ranked behind one up or down (each STEP out from it along its own row, so a
   * name that must move keeps its column while any spot there is clear); with none, the first ending at its point,
   * then further left, else, a note's, starting past it, then further right.
   * @param {number} k @param {number} w @param {number} h @param {boolean} gridded
   */
  #search(k, w, h, gridded) {
    const time = this.#time, note = this.annotations[k].at !== undefined, x = time.x(this.#points[k]);
    const ends = (note ? x - SHORT : this.#edge - 1) - w, past = note ? x + SHORT : Infinity, near = this.#nearLeft;
    (this.#spotLeft = NaN), (this.#across = Infinity), (this.#upDown = Infinity);
    if (near !== near) {
      // (A note's first start is noteStart's, the one its room was kept over: before its point, else past it.)
      const first = note ? noteStart(x, w, time.width) : ends;
      if (first <= ends) for (let l = first; l >= 0; l -= STEP) if (this.#at(k, l, w, h, gridded, ends, past, x)) return true;
      for (let l = past; l + w < time.width; l += STEP) if (this.#at(k, l, w, h, gridded, ends, past, x)) return true;
      return false;
    }
    // (Out both ways from the start nearest `near` before the point, and a note's past it, till no start out further
    // can be as near as a spot found.)
    const own = Math.max(0, Math.min(near, ends)), beyond = Math.min(Math.max(past, near), time.width - 1 - w);
    const reach = Math.min(Math.abs(own - near), note ? Math.abs(beyond - near) : Infinity);
    for (let out = 0; ; out += STEP) {
      this.#inside = false;
      this.#at(k, own - out, w, h, gridded, ends, past, x), out && this.#at(k, own + out, w, h, gridded, ends, past, x);
      if (note) this.#at(k, beyond - out, w, h, gridded, ends, past, x), out && this.#at(k, beyond + out, w, h, gridded, ends, past, x);
      if (!this.#inside || reach + out + STEP > this.#across) return this.#spotLeft === this.#spotLeft;
    }
  }

  /**
   * A place held inside the plot, then moved up or down the least it takes to be apart from every placed box, in
   * #spotLeft and #spotTop: the nearest of its own height and each height just over or under a placed box; false, none.
   * @param {number} l @param {number} t @param {number} w @param {number} h
   */
  #fit(l, t, w, h) {
    const left = Math.max(0, Math.min(l, this.#time.width - 1 - w)), top = Math.max(0, Math.min(t, this.#foot - h)), placed = this.#placed;
    let best = NaN;
    for (let k = -4; k < this.#placedCount * 4; k += 4)
      for (let side = 0; side < (k < 0 ? 1 : 2); side++) {
        const y = k < 0 ? top : side ? placed[k + 1] - APART - h : placed[k + 3] + APART;
        if (y >= 0 && y + h <= this.#foot && (best !== best || Math.abs(y - top) < Math.abs(best - top)) && this.#apart(left, y, w, h)) best = y;
      }
    (this.#spotLeft = left), (this.#spotTop = best);
    return best === best;
  }

  /**
   * Annotation `k`'s point: its own while in view, else its line's last in view; -1, none.
   * @param {number} k
   */
  #pointOf(k) {
    const time = this.#time, { series, at } = this.annotations[k], v = series.values, edge = this.#edge;
    if (series.hidden) return -1;
    if (at !== undefined) return Number.isFinite(v[at]) && time.x(at) >= 0 && time.x(at) < edge ? at : -1;
    for (let i = Math.min(this.#lastIn, v.length - 1, Math.ceil(time.index(edge))); i >= this.#firstIn; i--) {
      const x = time.x(i);
      if (x < 0) break;
      if (x < edge && Number.isFinite(v[i])) return i;
    }
    return -1;
  }

  /**
   * Each one's words ending at its point (a name: its line's end in view), above or under its line (a step or three
   * further out first), moved left till they cross no shown series, no gridline, no mark (its dot or words) and no
   * words placed before. (Below, a "name" is a line's; a note, found the same way, is found again at each frame and its
   * leader drawn always.) A name keeps its place
   * while that's still clear, and when it must move takes the clear spot nearest it (so a spot lost for a frame never
   * flips it across its line). With no clear spot, in a move a name keeps its place riding with its line (so a drag
   * never blinks it); on a new layout, or with no room left there, it takes the nearest spot that crosses only
   * gridlines, else ends over its point. A place that's no clear spot is held inside the plot and moved up or down the
   * least it takes to keep APART pixels from every other name. A note with no clear spot is hidden: never over its
   * line. A name not beside its line has a
   * leader from it to its line's last point in view. A name is hidden while its line is hidden or has no point in view,
   * or while no height in the plot keeps it APART from the names placed before it.
   * @param {Timeline} time @param {boolean} laid whether the plot was laid out anew (a resize), not moved
   */
  #layOut(time, laid) {
    const { pane, annotations: labels, words, leaders } = this, anchors = this.#anchors, sizes = this.#sizes, dpr = this.#dpr, n = this.#longest;
    // (To the line's end or the plot's, whichever is nearer, from the points in view.)
    this.#edge = Math.max(0, Math.floor(Math.min(time.width, time.x(n - 1) + 1)));
    (this.#firstIn = Math.max(0, Math.floor(time.from))), (this.#lastIn = Math.min(n - 1, Math.ceil(time.to))), (this.#foot = pane.height);
    if (laid) this.#measured = false;
    this.#measure();
    for (let k = 0; k < labels.length; k++) this.#points[k] = this.#pointOf(k);
    const grid = pane.grid;
    if (this.#gridlines.length < pane.tickCount) this.#gridlines = new Float64Array(pane.tickCount * 2);
    for (let g = 0; g < pane.tickCount; g++) this.#gridlines[g] = grid.own(pane.ticks[g]);
    this.#gridCount = pane.tickCount;
    this.#placedCount = 0;
    pane.drawn(time, this.#addBox);
    for (let k = 0; k < words.length; k++) {
      const p = words[k], label = labels[k], v = label.series.values, w = sizes[2 * k], h = sizes[2 * k + 1], end = this.#points[k], leader = leaders[k];
      // (A note is found again at each frame, as at rest, so it never drifts off its point: the fit keeps its room.)
      const anchor = label.at === undefined ? anchors[3 * k] : NaN;
      leader.style.visibility = "hidden";
      if (end < 0) {
        (anchors[3 * k] = NaN), (p.style.visibility = "hidden");
        continue;
      }
      // (Riding with its line, a name held where its words may start: its line running off the plot pins it at the edge,
      // else each frame of the pull it'd sit past the edge and be searched for again.)
      const ride = time.x(anchor) + anchors[3 * k + 1];
      (this.#nearLeft = anchor === anchor ? Math.max(0, Math.min(ride, this.#edge - 1 - w)) : NaN), (this.#nearTop = this.#y(k, anchor) + anchors[3 * k + 2]);
      const here = this.#nearLeft, hereTop = this.#nearTop;
      // (A note sits over the gridlines, its rule's words knocking them out, as a chart desk sets them: a page gives it a
      // background.)
      const gridded = label.at === undefined;
      let found = here === here && this.#clear(here, hereTop, w, h, 0, gridded, this.#spansOver(here, w));
      if (found) (this.#spotLeft = here), (this.#spotTop = hereTop);
      // (A note with no clear spot is hidden, never laid over its line; a name falls back as below.)
      else found = this.#search(k, w, h, gridded) || (gridded && ((here === here && !laid && this.#fit(here, hereTop, w, h)) || this.#search(k, w, h, false)
        || this.#fit(time.x(end) - w, this.#y(k, end) - GAP - h, w, h)));
      if (!found) {
        (anchors[3 * k] = NaN), (p.style.visibility = "hidden");
        continue;
      }
      const left = this.#spotLeft, top = this.#spotTop;
      this.#addBox(left, top, left + w, top + h);
      (p.style.left = `${left}px`), (p.style.top = `${top}px`), (p.style.visibility = "");
      // (Its point: its line's first with a value from under its left end, at most its last in view.)
      let i = v.length - 1;
      for (let lo = 0, hi = v.length - 1; lo <= hi;) {
        const mid = (lo + hi) >> 1;
        if (time.x(mid) < left) lo = mid + 1;
        else (i = mid), (hi = mid - 1);
      }
      for (i = Math.min(i, end); !Number.isFinite(v[i]); i++);
      (anchors[3 * k] = i), (anchors[3 * k + 1] = left - time.x(i)), (anchors[3 * k + 2] = top - this.#y(k, i));
      // (A note's leader marks its point, a span's start, always; a name's leads to its point only from words not beside
      // their line.)
      const note = label.at !== undefined, start = label.from ?? end;
      if (!note) {
        this.#along(k, left, left + w);
        if (this.#span[0] - (top + h) <= REACH && top - this.#span[1] <= REACH) continue;
      } else if (!Number.isFinite(v[start]) || time.x(start) < 0) continue;
      // (A name's from the words' edge nearest its point; a note's straight down or up at its point, its words beside the
      // rule's top, as a chart desk hangs a date's note. A straight one on whole device pixels, so it's crisp.)
      let x = time.x(start);
      const ye = this.#y(k, start), y1 = Math.max(top, Math.min(ye, top + h));
      if (note || (x >= left && x <= left + w)) x = (Math.round(x * dpr - dpr / 2) + dpr / 2) / dpr;
      const x1 = note ? x : Math.max(left, Math.min(x, left + w));
      if (Math.hypot(x - x1, ye - y1) < GAP) continue;
      leader.setAttribute("x1", `${x1}`), leader.setAttribute("y1", `${y1}`), leader.setAttribute("x2", `${x}`), leader.setAttribute("y2", `${ye}`);
      leader.style.visibility = "";
    }
  }
}
