// @ts-check

import { adopt } from "./layer.js";
import { KEY_LEFT } from "./legend.js";
import { Line } from "./line.js";
import { DOT } from "./marks.js";

/**
 * Words on a line: `at`, the point they're for (its index; none: the line's end in view), and `from`, with `at`, a span's
 * first point (a change's start). `className`, the page's for its look.
 * @typedef {{ series: import("./pane.js").Series & { values: Float64Array }, text: string, color: string, at?: number, from?: number, className?: string }} Annotation
 * @typedef {import("./timeline.js").Timeline} Timeline
 */

// (Over the crosshair's lines, z-index 1 and earlier in the chart, under a pane's dots, 2. What is keyed by no colour, the
// row's "N more", takes the chart's text colour.)
const CSS = `
  :where(.bc-annotation) { position: absolute; z-index: 1; font: var(--bc-font); color: var(--bc-color, currentColor); white-space: nowrap; pointer-events: none }
  :where(.bc-leaders) { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; overflow: visible; pointer-events: none }
  :where(.bc-leaders line) { stroke: var(--bc-color, currentColor); stroke-width: 1 }
  :where(.bc-leaders circle) { fill: var(--bc-color, currentColor) }
`;
/** Pixels: a name's gap from its line; the step its search moves by; how clear of a line it keeps while searching; how many steps out from its line it tries. */
const GAP = 5, STEP = 4, CLEAR = 2, OUT = 3;
/** A name this near its line, above or under it, reads as beside it: no leader. */
const REACH = GAP + OUT * STEP + 1;
/** Pixels: a note's gap from its line (one with `at`), so the leader to its point always shows, as a chart desk hangs a
 * date's note on a rule; and how far short of its point (or past it) its words end: beside that rule, which runs up
 * their whole height, so they read as hung on it. */
const LEAD = 16, SHORT = 4;
/** An annotation's gap from its line. @param {Annotation} label */
const gapOf = ({ at }) => (at === undefined ? GAP : LEAD);
/** Pixels between two names. */
const APART = 4;
/** Pixels, in the row of words with no clear spot under the plot: an entry's key, its dot and the gap after it. */
const KEY = 2 * DOT + 5;
/** Pixels between two entries of the row. */
const ROW_GAP = 14;
/** Pixels under the row's words, to the pane's foot. */
const ROW_FOOT = 3;
/** The most of its pane's height the row takes. */
const ROW_SHARE = 1 / 3;
/** Where words that found no clear spot are (#inRow): in the row; lost while the chart moved, hidden and not searched
 * for till rest (their room, a note's, still kept). */
const JOINED = 1, LOST = 2;
/** Shown or hidden, written only on a change. @param {HTMLElement | SVGElement} el @param {boolean} on */
const show = (el, on) => {
  const visibility = on ? "" : "hidden";
  if (el.style.visibility !== visibility) el.style.visibility = visibility;
};
/**
 * Where a note's words `w` wide on a point at column `x` of a plot `width` wide start first: ending SHORT before it, else
 * starting SHORT past it; NaN, neither fits. The fit keeps room over these columns and the search tries them first.
 * @param {number} x @param {number} w @param {number} width
 */
const noteStart = (x, w, width) => (x - SHORT - w >= 0 ? x - SHORT - w : x + SHORT + w < width ? x + SHORT : NaN);

/**
 * The point a note's rule marks and its words hang on: its span's first while that's in view (a change's start), else
 * its own. @param {Annotation & { at: number }} note @param {Timeline} time
 */
const ruleAt = ({ series, at, from }, time) => (from !== undefined && Number.isFinite(series.values[from]) && time.x(from) >= 0 ? from : at);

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
  /** The row under the plot, of words that found no clear spot (#layOut): each one's place (0, over the plot; JOINED;
   * LOST), its entry's left (its key's), fixed as it joins (NaN: past the row's end, counted in its "+n"), and its width
   * (key, a note's date, words). */
  #inRow = new Uint8Array(0);
  #slots = new Float64Array(0);
  #entries = new Float64Array(0);
  /** Where its next entry starts, how many are past its end, the "+n"'s width, and the room it takes under the series. */
  #rowEnd = 0;
  #over = 0;
  #moreWidth = 0;
  #rowHeight = 0;
  /** Whether the row is decided again at the next frame at rest: after set(), a face loading, a series shown or hidden,
   * a view or size placed, and anything the pane draws changed while the chart moved (a scale's drag). */
  #stale = true;
  /** Whether the row grew in this frame's last pass, its pane fitted again for it: the pass after only adds to it; and
   * the passes since the decision, each but the last adding to it, so never more than one per annotation and two. */
  #refit = false;
  #passes = 0;
  /** The chart's words for a time: a note's date in the row. @type {(t: number) => string} */
  #day = String;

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
    /** Each one's key, a dot of its colour before its words while they're in the row. @type {SVGCircleElement[]} */
    this.keys = [];
    /** Each note's date, before its words while they're in the row, so they still say which point they're on (a name's:
     * null). @type {(HTMLSpanElement | null)[]} */
    this.dates = [];
    /** "+n" at the row's end: how many found room neither in the plot nor in the row. */
    this.more = pane.frame.appendChild(document.createElement("span"));
    (this.more.className = "bc-annotation"), (this.more.style.visibility = "hidden");
    // (Measured, found again and the chart laid out again when a face loads: one their words are set in (a page's
    // italic) changes their size, so a note's room and the places kept at the old size too, and nothing in the chart
    // moves to place them.)
    document.fonts.addEventListener("loadingdone", () => {
      (this.#measured = false), (this.#placedWidth = NaN), this.#anchors.fill(NaN);
      if (this.#time) pane.onLayout();
    }, { signal: pane.listening.signal });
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
    for (const el of [...this.words, ...this.leaders, ...this.keys, ...this.dates]) el?.remove();
    this.leaders = labels.map(({ color }) => {
      const line = this.svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "line"));
      line.style.setProperty("--bc-color", color);
      return line;
    });
    this.keys = labels.map(({ color }) => {
      const key = this.svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
      key.setAttribute("r", `${DOT}`), key.style.setProperty("--bc-color", color), (key.style.visibility = "hidden");
      return key;
    });
    /** @param {string} [className] @param {string} [text] @param {string} [color] */
    const words = (className, text = "", color = "") => {
      const p = this.pane.frame.appendChild(document.createElement("span"));
      (p.className = className ? `bc-annotation ${className}` : "bc-annotation"), (p.textContent = text), (p.style.visibility = "hidden");
      p.style.setProperty("--bc-color", color);
      return p;
    };
    this.words = labels.map(({ text, color, className }) => words(className, text, color));
    this.dates = labels.map(({ at, color, className }) => (at === undefined ? null : words(className, "", color)));
    (this.#sizes = new Float64Array(count * 2)), (this.#measured = false);
    this.#anchors = new Float64Array(count * 3).fill(NaN);
    (this.#points = new Int32Array(count)), (this.#lines = new Int32Array(count));
    // (The row's room kept till it's decided again, at rest: words set mid-gesture never move the plot.)
    (this.#inRow = new Uint8Array(count)), (this.#slots = new Float64Array(count)), (this.#entries = new Float64Array(count)), (this.#over = 0), show(this.more, false);
    (this.#placedWidth = NaN), (this.#placedChanges = NaN);
  }

  /** Pixels the pane keeps under its series for the row (pane.js #fit): 0, none. */
  get rowHeight() {
    return this.#rowHeight;
  }

  /** A scale of its pane set anew, its mode or range, by a page or a hand: the row decided again at the next rest. */
  rescaled() {
    this.#stale = true;
  }

  /** The row emptied, its keys, dates and "+n" hidden (its words are placed again as any others). */
  #empty() {
    this.#inRow.fill(0), this.#slots.fill(NaN);
    (this.#over = 0), (this.#rowHeight = 0);
    for (const el of [...this.keys, ...this.dates, this.more]) if (el) show(el, false);
  }

  /**
   * Placed again if the view, the plot's size or anything the pane draws (a series' values, one hidden or shown, a
   * scale) changed since last. The row is decided only with the chart `still`, at its first frame after a change that
   * wasn't a mark's or a value's: emptied, then joined by each word with no clear spot, and held as it is while the
   * chart moves.
   * @param {Timeline} time @param {number} dpr @param {boolean} still @param {(t: number) => string} day the chart's words for a time
   * @returns {boolean} whether the row changed what the pane's fit keeps room for: to be fitted and drawn again now
   */
  follow(time, dpr, still, day) {
    const pane = this.pane, laid = this.#placedWidth !== time.width || this.#placedHeight !== pane.height, changed = this.#placedChanges !== pane.changes;
    const moved = this.#placedFrom !== time.from || this.#placedTo !== time.to;
    (this.#time = time), (this.#dpr = dpr), (this.#day = day);
    if (changed) this.#refresh();
    // (A value or a mark's words changed at rest are placed again with the row held: a hover's mark never refits the plot.)
    if (laid || moved || (changed && !still)) this.#stale = true;
    const decide = still && this.#stale, grow = decide || this.#refit;
    if (!grow && !laid && !changed && !moved) return false;
    (this.#placedFrom = time.from), (this.#placedTo = time.to), (this.#placedWidth = time.width), (this.#placedHeight = pane.height), (this.#placedChanges = pane.changes);
    if (decide) {
      (this.#stale = false), (this.#passes = 0);
      // (Fitted again without it first, so each word is found a spot in the plot it'd have with no row.)
      if (this.#rowHeight) return this.#empty(), (this.#refit = true);
      this.#inRow.fill(0);
    }
    if (grow && ++this.#passes > this.annotations.length + 2) throw new Error(`bitview-charts: a pane's row of words still growing after ${this.#passes - 1} passes in one frame`);
    return (this.#refit = this.annotations.length > 0 && this.#layOut(time, laid, grow));
  }

  /**
   * For the pane's fit of `scale`: whether `k` is a note on one of its series with its point in view, not in the row,
   * then the highest value under its words and its rule in `out[0]` and the pixels it asks over that value in `out[1]`,
   * its height and LEAD. The values are the ones its search reads at its first start (noteStart, #columns): the points
   * from its words to its rule's pixel column (ruleAt), either side, and the one each side, as the line runs to them.
   * @param {number} k @param {Timeline} time @param {import("./scale.js").Scale} scale @param {Float64Array} out
   */
  under(k, time, scale, out) {
    const { series, at } = this.annotations[k], pane = this.pane;
    if (at === undefined || this.#inRow[k] === JOINED || series.hidden || pane.scaleOf(pane.series.indexOf(series)) !== scale) return false;
    const v = series.values;
    if (!(Number.isFinite(v[at]) && time.x(at) >= 0 && time.x(at) <= time.width)) return false;
    this.#measure();
    const x = time.x(ruleAt(/** @type {Annotation & { at: number }} */ (this.annotations[k]), time)), w = this.#sizes[2 * k], l = noteStart(x, w, time.width);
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

  /** What hangs on the pane's series: their lines' lengths and places, which are shown (one shown or hidden: the row's
   * decided again) and on a log scale. */
  #refresh() {
    const pane = this.pane, series = pane.series;
    if (this.#shown.length < series.length) (this.#shown = new Int32Array(series.length)), (this.#log = new Uint8Array(series.length)), (this.#spans = new Float64Array(series.length * 2)), (this.#stale = true);
    let shown = 0;
    for (let k = 0; k < series.length; k++) {
      if (!series[k].hidden && !series[k].crosshair) {
        if (shown >= this.#shownCount || this.#shown[shown] !== k) this.#stale = true;
        this.#shown[shown++] = k;
      }
      this.#log[k] = pane.scaleOf(k).mode === "log" ? 1 : 0;
    }
    if (shown !== this.#shownCount) this.#stale = true;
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
    if (columns && this.#crossed(t, h, m)) return false;
    if (gridded) for (let g = 0; g < this.#gridCount; g++) if (!(this.#gridlines[g] < t - m || this.#gridlines[g] > t + h + m)) return false;
    return this.#apart(l, t, w, h);
  }

  /** Whether a shown series in #spans (#spansOver) comes within `m` pixels of heights `t` to `t + h`. @param {number} t @param {number} h @param {number} m */
  #crossed(t, h, m) {
    for (let s = 0; s < this.#shownCount; s++) if (this.#spans[2 * s + 1] > t - m && this.#spans[2 * s] < t + h + m) return true;
    return false;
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
   * up to `outs` steps further out, till #take says stop; true, it did.
   * @param {number} k @param {number} l @param {number} w @param {number} h @param {boolean} gridded @param {number} l0 @param {number} r0 @param {number} outs
   */
  #beside(k, l, w, h, gridded, l0, r0, outs) {
    this.#along(k, l0, r0);
    const top = this.#span[0], bottom = this.#span[1], gap = gapOf(this.annotations[k]);
    if (!Number.isFinite(top)) return false;
    const columns = this.#spansOver(l, w);
    for (let out = 0; out <= outs; out++) {
      const above = top - gap - out * STEP - h, under = bottom + gap + out * STEP;
      if (this.#clear(l, above, w, h, CLEAR, gridded, columns) && this.#take(l, above)) return true;
      if (this.#clear(l, under, w, h, CLEAR, gridded, columns) && this.#take(l, under)) return true;
    }
    return false;
  }

  /**
   * Whether `l` is a start `k`'s words may take (before `ends`, or a note's from `past`), and a spot there was taken: a
   * name's clear of its line under its words, a note's from its words to its point, under its rule too.
   * @param {number} k @param {number} l @param {number} w @param {number} h @param {boolean} gridded @param {number} ends @param {number} past @param {number} x its rule's (a name's: its point's)
   * @param {number} [outs] steps out from its line it tries
   */
  #at(k, l, w, h, gridded, ends, past, x, outs = OUT) {
    if (l >= 0 && l <= ends) return (this.#inside = true), this.#beside(k, l, w, h, gridded, l, past === Infinity ? l + w : x, outs);
    // (Past its point, beside the line from its point on: past the line's end, that's its point alone.)
    if (l >= past && l + w < this.#time.width) return (this.#inside = true), this.#beside(k, l, w, h, gridded, x, l + w, outs);
    return false;
  }

  /**
   * A clear spot for `k`'s words, in #spotLeft and #spotTop; false, none. Its words start left of `ends`, so they end at
   * its point (its line's end in view: the plot's or the line's), or a note's SHORT of its rule (ruleAt), so they hang
   * beside it, never on it; a note's may start SHORT past its rule instead. A note tries right beside its rule first, at
   * any height, then as a name does. Near a place before (#nearLeft, #nearTop; NaN, none), the spot nearest it, a move sideways ranked behind one up or down (each STEP out from it along its own row, so a
   * name that must move keeps its column while any spot there is clear); with none, the first ending at its point,
   * then further left, else, a note's, starting past it, then further right.
   * @param {number} k @param {number} w @param {number} h @param {boolean} gridded
   */
  #search(k, w, h, gridded) {
    const time = this.#time, note = this.annotations[k].at !== undefined, x = time.x(note ? ruleAt(/** @type {Annotation & { at: number }} */ (this.annotations[k]), time) : this.#points[k]);
    const ends = (note ? x - SHORT : this.#edge - 1) - w, past = note ? x + SHORT : Infinity, near = this.#nearLeft;
    (this.#spotLeft = NaN), (this.#across = Infinity), (this.#upDown = Infinity);
    if (near !== near) {
      // (A note beside its rule first, at any height: a chart desk lengthens the rule before it moves the words off it.)
      const tall = Math.ceil(this.#foot / STEP);
      if (note && (this.#at(k, ends, w, h, gridded, ends, past, x, tall) || this.#at(k, past, w, h, gridded, ends, past, x, tall))) return true;
      // (Then from noteStart's start, the one its room was kept over: before its rule, else past it.)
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
   * Annotation `k`'s point: its own while in view, else its line's last in view; -1, none.
   * @param {number} k
   */
  #pointOf(k) {
    const time = this.#time, { series, at } = this.annotations[k], v = series.values, edge = this.#edge;
    if (series.hidden) return -1;
    // (A note's point on the plot's right edge is in view: a chart drawn edge to edge ends its latest point there.)
    if (at !== undefined) return Number.isFinite(v[at]) && time.x(at) >= 0 && time.x(at) <= time.width ? at : -1;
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
   * leader drawn always.) A name keeps its place while that's still clear, and when it must move takes the clear spot
   * nearest it (so a spot lost for a frame never flips it across its line), else the nearest that crosses only
   * gridlines. Words with no such spot are never laid over a line: at rest (`grow`) they join the row under the plot
   * (#join), but a name the pane's legend lists, which is its key already, is hidden; moving, they're hidden till rest.
   * One in the row stays in it, never searched for, till the row is decided again. A name not beside its line has a
   * leader from it to its line's last point in view. Hidden while its line is hidden or has no point in view.
   * @param {Timeline} time @param {boolean} laid whether the plot was laid out anew (a resize), not moved @param {boolean} grow whether words with no clear spot join the row
   * @returns {boolean} whether what the pane's fit keeps room for changed: the row's height, or a note in it (its room
   * over its point no longer kept)
   */
  #layOut(time, laid, grow) {
    const { pane, annotations: labels, words, leaders } = this, anchors = this.#anchors, sizes = this.#sizes, dpr = this.#dpr, n = this.#longest;
    // (To the line's end or the plot's, whichever is nearer, from the points in view.)
    this.#edge = Math.max(0, Math.floor(Math.min(time.width, time.x(n - 1) + 1)));
    if (laid) this.#measured = false;
    (this.#firstIn = Math.max(0, Math.floor(time.from))), (this.#lastIn = Math.min(n - 1, Math.ceil(time.to))), (this.#foot = pane.height - this.#rowHeight);
    this.#measure();
    for (let k = 0; k < labels.length; k++) this.#points[k] = this.#pointOf(k);
    const grid = pane.grid;
    if (this.#gridlines.length < pane.tickCount) this.#gridlines = new Float64Array(pane.tickCount * 2);
    for (let g = 0; g < pane.tickCount; g++) this.#gridlines[g] = grid.own(pane.ticks[g]);
    this.#gridCount = pane.tickCount;
    this.#placedCount = 0;
    pane.drawn(time, this.#addBox);
    const height = this.#rowHeight;
    let noted = false;
    for (let k = 0; k < words.length; k++) {
      const p = words[k], label = labels[k], v = label.series.values, w = sizes[2 * k], h = sizes[2 * k + 1], end = this.#points[k], leader = leaders[k];
      show(leader, false);
      if (this.#inRow[k]) continue;
      // (A note is found again at each frame, as at rest, so it never drifts off its point: the fit keeps its room.)
      const anchor = label.at === undefined ? anchors[3 * k] : NaN;
      if (end < 0) {
        (anchors[3 * k] = NaN), show(p, false);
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
      if (here === here && this.#clear(here, hereTop, w, h, 0, gridded, this.#spansOver(here, w))) (this.#spotLeft = here), (this.#spotTop = hereTop);
      else if (!(this.#search(k, w, h, gridded) || (gridded && this.#search(k, w, h, false)))) {
        (anchors[3 * k] = NaN), show(p, false);
        if (grow) {
          if ((label.at !== undefined || !pane.legend?.itemOf(label.series)) && this.#join(k)) noted ||= label.at !== undefined;
        } else if (this.#stale) this.#inRow[k] = LOST;
        continue;
      }
      const left = this.#spotLeft, top = this.#spotTop;
      this.#addBox(left, top, left + w, top + h);
      (p.style.left = `${left}px`), (p.style.top = `${top}px`), show(p, true);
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
      const note = label.at !== undefined, start = note ? ruleAt(/** @type {Annotation & { at: number }} */ (label), time) : end;
      if (!note) {
        this.#along(k, left, left + w);
        if (this.#span[0] - (top + h) <= REACH && top - this.#span[1] <= REACH) continue;
      }
      // (A name's from the words' edge nearest its point; a note's straight down or up at its point, past its words' far
      // edge so they hang beside it, as a chart desk hangs a date's note. A straight one on whole device pixels, so it's
      // crisp.)
      let x = time.x(start);
      const ye = this.#y(k, start), y1 = note ? (ye > top + h / 2 ? top : top + h) : Math.max(top, Math.min(ye, top + h));
      if (note || (x >= left && x <= left + w)) x = (Math.round(x * dpr - dpr / 2) + dpr / 2) / dpr;
      const x1 = note ? x : Math.max(left, Math.min(x, left + w));
      if (Math.hypot(x - x1, ye - y1) < GAP) continue;
      leader.setAttribute("x1", `${x1}`), leader.setAttribute("y1", `${y1}`), leader.setAttribute("x2", `${x}`), leader.setAttribute("y2", `${ye}`);
      // (A note's rule is taken as words are, so words placed after never sit on it; a name's leader runs aslant, so a box
      // round it would take room it doesn't cover.)
      if (note) this.#addBox(x, Math.min(ye, y1), x, Math.max(ye, y1));
      show(leader, true);
    }
    if (grow) this.#pack();
    this.#showRow(grow || laid);
    return this.#rowHeight !== height || noted;
  }

  /**
   * Whether `k`, with no clear spot, joins the row under the plot (#pack places it): keyed by a dot of its colour, a
   * note's date before its words, as it has no leader there. The pane keeps room for the row under its series; a row
   * that would take more than ROW_SHARE of the pane takes none, its words hidden, so a small pane keeps its plot.
   * @param {number} k
   */
  #join(k) {
    const height = Math.max(this.#rowHeight, this.#sizes[2 * k + 1] + ROW_FOOT + GAP);
    if (height > this.pane.height * ROW_SHARE) return false;
    const date = this.dates[k], at = this.annotations[k].at;
    let w = KEY + this.#sizes[2 * k];
    // (A note's alone has a date: `at` as well, said for the type check.)
    if (date && at !== undefined) {
      const words = this.#day(this.#time.timeAt(at));
      if (date.textContent !== words) date.textContent = words;
      w += date.getBoundingClientRect().width + APART;
    }
    (this.#inRow[k] = JOINED), (this.#entries[k] = w), (this.#rowHeight = height);
    return true;
  }

  /**
   * Each in the row its entry, held till the row's decided again (a pan never moves one): in their order from the legend's
   * key column (else the plot's edge), each whole if it fits before the plot's edge, else counted in a "+n" after the
   * last, room kept for it.
   */
  #pack() {
    const more = this.more, slots = this.#slots, entries = this.#entries, width = this.#time.width;
    for (let keep = 0; ;) {
      let at = this.pane.legend ? KEY_LEFT : 0, over = 0;
      for (let k = 0; k < slots.length; k++) {
        if (this.#inRow[k] !== JOINED) continue;
        if (at + entries[k] + (keep && ROW_GAP + keep) < width) (slots[k] = at), (at += entries[k] + ROW_GAP);
        else (slots[k] = NaN), over++;
      }
      (this.#rowEnd = at), (this.#over = over);
      if (!over) return;
      const words = `+${over}`;
      if (more.textContent !== words) more.textContent = words;
      this.#moreWidth = more.getBoundingClientRect().width;
      if (this.#moreWidth <= keep || at + this.#moreWidth < width) return;
      keep = this.#moreWidth;
    }
  }

  /** The row's entries, each where it joined (placed with `place`: packed, or the pane's height changed), and its "+n":
   * each shown while it fits the plot's width and crosses no line (one on a scale set by hand may), an entry also while
   * its point is in view. @param {boolean} place */
  #showRow(place) {
    if (!this.#rowHeight) return;
    const { pane, words, keys, dates } = this, sizes = this.#sizes, slots = this.#slots, width = this.#time.width;
    for (let k = 0; k < words.length; k++) {
      if (this.#inRow[k] !== JOINED) continue;
      const at = slots[k], w = this.#entries[k], h = sizes[2 * k + 1], top = pane.height - ROW_FOOT - h, date = dates[k];
      if (place && at === at) {
        keys[k].setAttribute("cx", `${at + DOT}`), keys[k].setAttribute("cy", `${top + h / 2}`);
        (words[k].style.left = `${at + w - sizes[2 * k]}px`), (words[k].style.top = `${top}px`);
        if (date) (date.style.left = `${at + KEY}px`), (date.style.top = `${top}px`);
      }
      const on = at === at && this.#points[k] >= 0 && at + w < width && !(this.#spansOver(at, w) && this.#crossed(top, h, 0));
      show(keys[k], on), show(words[k], on);
      if (date) show(date, on);
    }
    const at = this.#rowEnd, w = this.#moreWidth, h = this.#rowHeight - ROW_FOOT - GAP, top = pane.height - ROW_FOOT - h;
    if (place) (this.more.style.left = `${at}px`), (this.more.style.top = `${top}px`);
    show(this.more, this.#over > 0 && at + w < width && !(this.#spansOver(at, w) && this.#crossed(top, h, 0)));
  }
}
