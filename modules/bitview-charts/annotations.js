// @ts-check

import { adopt } from "./layer.js";
import { Line } from "./line.js";

/**
 * Words on a line: `at`, the point they're for (its index; none: the line's end in view), and `from`, with `at`, a span's
 * first point (a change's start). `className`, the page's for its look.
 * @typedef {{ series: import("./pane.js").Series & { values: Float64Array }, text: string, color: string, at?: number, from?: number, className?: string }} Annotation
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
/** Pixels: a note's gap from its line (one with `at`), so the leader to its point always shows, as a chart desk hangs a date's note on a rule. */
const LEAD = 16;
/** An annotation's gap from its line. @param {Annotation} label */
const gapOf = ({ at }) => (at === undefined ? GAP : LEAD);
/** Pixels between two names. */
const APART = 4;

/**
 * Words on a pane's lines, over its plot: a line's name at its end in its colour (as the Economist's chart style guide
 * labels lines), so no colour needs a key, or a note on a point or a span. Placed again by the chart's frame whenever
 * the view, the plot's size or anything the pane draws changes.
 */
export class Annotations {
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
    /** Each name's place as last found, as a point on its line (one with a value) and its offset from it; null, none. @type {({ i: number, dx: number, dy: number } | null)[]} */
    this.anchors = [];
    /** Each name's size, measured at each layout (a move doesn't change it). @type {[number, number][]} */
    this.sizes = [];
    /** What they were last placed for: the view, the plot's size and the pane's count of changes. */
    this.key = new Float64Array(5).fill(NaN);
    /** The view they were last placed in. @type {import("./timeline.js").Timeline | null} */
    this.time = null;
    // (Measured and placed again when a face loads: one their words are set in (a page's italic) changes their size, and
    // nothing in the chart moves to place them. Let go with the pane's frame.)
    const loaded = () => {
      if (!this.svg.isConnected) return document.fonts.removeEventListener("loadingdone", loaded);
      this.sizes = [];
      if (this.time && this.annotations.length) this.#place(this.time, true);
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
    const labels = (this.annotations = annotations);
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
    this.anchors = labels.map(() => null);
    this.sizes = [];
    this.key.fill(NaN);
  }

  /**
   * Placed again if the view, the plot's size or anything the pane draws (a series' values, one hidden or shown, a
   * scale) changed since last.
   * @param {import("./timeline.js").Timeline} time
   */
  follow(time) {
    const key = this.key, pane = this.pane, laid = key[2] !== time.width || key[3] !== pane.height;
    this.time = time;
    if (!laid && key[0] === time.from && key[1] === time.to && key[4] === pane.changes) return;
    (key[0] = time.from), (key[1] = time.to), (key[2] = time.width), (key[3] = pane.height), (key[4] = pane.changes);
    if (this.annotations.length) this.#place(time, laid);
  }

  /**
   * Each one's words ending at its point (a name: its line's end in view), above or under its line (a step or three
   * further out first), moved left till they cross no shown series, no gridline, no mark (its dot or words) and no
   * words placed before. (Below, a "name" is any of them, and a note's leader is drawn always.) A name keeps its place
   * while that's still clear, and when it must move takes the clear spot nearest it (so a spot lost for a frame never
   * flips it across its line). With
   * no clear spot, in a move it keeps its place riding with its line (so a drag never blinks it); on a new layout, or
   * with no room left there, it takes the nearest spot that crosses only gridlines, else ends over its point (a note's, a gap
   * short of it). A place that's no clear spot is held inside the plot and moved up or down the least it takes to keep APART
   * pixels from every other name. A name not beside its line has a leader from it to its line's last point in view. A
   * name is hidden while its line is hidden or has no point in view, or while no height in the plot keeps it APART
   * from the names placed before it.
   * @param {import("./timeline.js").Timeline} time @param {boolean} laid whether the plot was laid out anew (a resize), not moved
   */
  #place(time, laid) {
    const { pane, annotations: labels, words, leaders, anchors } = this, foot = pane.height, dpr = devicePixelRatio || 1;
    const y = (/** @type {Annotation} */ { series }, /** @type {number} */ v) => pane.y(series, v, time);
    // (To the line's end or the plot's, whichever is nearer, from the points in view.)
    const n = Math.max(...labels.map(({ series }) => series.values.length));
    const width = Math.max(0, Math.floor(Math.min(time.width, time.x(n - 1) + 1))), from = Math.max(0, Math.floor(time.from)), to = Math.min(n - 1, Math.ceil(time.to));
    if (laid || !this.sizes.length) this.sizes = words.map((p) => [p.offsetWidth, p.offsetHeight]);
    /** Each one's point: its own while in view, else its line's last in view; -1, none. */
    const last = labels.map(({ series, at }) => {
      const v = series.values;
      if (series.hidden) return -1;
      if (at !== undefined) return Number.isFinite(v[at]) && time.x(at) >= 0 && time.x(at) < width ? at : -1;
      for (let i = Math.min(to, v.length - 1, Math.ceil(time.index(width))); i >= from; i--) {
        const at = time.x(i);
        if (at < 0) break;
        if (at < width && Number.isFinite(v[i])) return i;
      }
      return -1;
    });
    // (Every series the pane draws is in the way, named or not.)
    const shown = pane.series.flatMap((series, k) => (series.hidden || series.crosshair ? [] : [k]));
    const log = pane.series.map((_, k) => pane.scaleOf(k).mode === "log");
    // (A span's columns, c0 to the one before x1, and its points, a to b.)
    let c0 = 0, x1 = 0, a = 0, b = -1;
    /** Takes columns `l` to `r` inside the plot as the span; false, none there. @param {number} l @param {number} r */
    const columns = (l, r) => {
      const c1 = Math.min(Math.floor(r), width - 1);
      (c0 = Math.max(0, Math.floor(l))), (x1 = c1 + 1);
      if (c1 < c0) return false;
      // (Its points from the first at or past c0 to the last before x1, found by the timeline then checked against x.)
      a = Math.max(from, Math.ceil(time.index(c0)));
      while (a > from && time.x(a - 1) >= c0) a--;
      while (a <= to && time.x(a) < c0) a++;
      b = Math.min(to, Math.ceil(time.index(x1)));
      while (b >= a && time.x(b) >= x1) b--;
      while (b < to && time.x(b + 1) < x1) b++;
      return true;
    };
    const range = new Float64Array(2), span = new Float64Array(2);
    /**
     * Series `k`'s highest and lowest heights over the span as pixels, in `span` (Infinity, -Infinity: none): its points'
     * in it (a log scale's above zero), and a line's where its segments enter and leave it (zoomed in, one segment
     * spreads over many columns), a segment joining two points with a height, both in view. Across a gap inside the
     * span, the heights of both runs together: a little stricter than each column's own, and no series has one today.
     * @param {number} k
     */
    const heights = (k) => {
      const series = pane.series[k];
      (range[0] = Infinity), (range[1] = -Infinity), (span[0] = Infinity), (span[1] = -Infinity);
      if (a <= b) series.extent(a, b, log[k], range, time);
      // (The scale puts a greater value higher.)
      if (range[0] <= range[1]) (span[0] = pane.y(series, range[1], time)), (span[1] = pane.y(series, range[0], time));
      if (!(series instanceof Line)) return;
      const v = series.values, end = Math.min(to, v.length - 1);
      for (let side = 0; side < 2; side++) {
        const i = side ? b + 1 : a, at = side ? x1 : c0;
        if (i - 1 < from || i > end) continue;
        const p = time.x(i - 1), q = time.x(i);
        if (!(p < at && at <= q)) continue;
        // (Between the two points' heights, as the line is drawn: straight on the plot, a log scale's too.)
        const y0 = pane.y(series, v[i - 1], time), y1 = pane.y(series, v[i], time);
        if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
        const cross = y0 + ((y1 - y0) * (at - p)) / (q - p);
        (span[0] = cross < span[0] ? cross : span[0]), (span[1] = cross > span[1] ? cross : span[1]);
      }
    };
    /** Annotation `k`'s line's heights over columns `l` to `r`, in `span`. @param {number} k @param {number} l @param {number} r */
    const along = (k, l, r) => (columns(l, r) ? heights(pane.series.indexOf(labels[k].series)) : ((span[0] = Infinity), (span[1] = -Infinity)));
    const grid = pane.grid, gridlines = Array.from(pane.ticks.subarray(0, pane.tickCount), (v) => grid.own(v));
    /** Each box words keep APART from: what the pane drew off its lines (a mark's dot, its pill), then each placed. @type {number[][]} */
    const placed = [];
    pane.drawn(time, (l, t, r, b) => placed.push([l, t, r, b]));
    /** Whether a box is APART from every placed box. @param {number} l @param {number} t @param {number} w @param {number} h */
    const apart = (l, t, w, h) => placed.every(([l2, t2, r2, b2]) => l >= r2 + APART || l + w <= l2 - APART || t >= b2 + APART || t + h <= t2 - APART);
    /**
     * Whether a box in the plot (past its line's end too) is clear of every shown series (by `m` pixels), every placed
     * box and, with `gridded`, every gridline.
     * @param {number[]} spot @param {number} w @param {number} h @param {number} m @param {boolean} gridded
     */
    const clear = ([l, t], w, h, m, gridded) => l >= 0 && l + w < time.width && t >= 0 && t + h <= foot
      && (!columns(l, l + w) || shown.every((k) => (heights(k), !(span[1] > t - m && span[0] < t + h + m))))
      && (!gridded || gridlines.every((y) => y < t - m || y > t + h + m))
      && apart(l, t, w, h);
    /**
     * Gives `take` each clear spot for `k`'s words from `l`, above or under its line from `l0` to `r0`, nearest the line
     * first, till it returns true; true, it did.
     * @param {number} k @param {number} l @param {number} w @param {number} h @param {boolean} gridded
     * @param {(spot: number[]) => boolean} take @param {number} [l0] @param {number} [r0]
     */
    const beside = (k, l, w, h, gridded, take, l0 = l, r0 = l + w) => {
      along(k, l0, r0);
      const top = span[0], bottom = span[1], gap = gapOf(labels[k]);
      if (!Number.isFinite(top)) return false;
      for (let out = 0; out <= OUT; out++)
        for (const spot of [[l, top - gap - out * STEP - h], [l, bottom + gap + out * STEP]]) if (clear(spot, w, h, CLEAR, gridded) && take(spot)) return true;
      return false;
    };
    /**
     * A clear spot for `k`'s words. Its words start left of `ends`, so they end at its point (its line's end in view: the
     * plot's or the line's), or a note's a gap short of it, so they never touch the rule to it; a note's may start a gap
     * past its point instead. With a place before, `near`, the spot nearest it, a move sideways ranked behind one up or
     * down (each STEP out from `near` along its own row, so a name that must move keeps its column while any spot there
     * is clear); with none, the first ending at its point, then further left, else, a note's, starting past it, then
     * further right. Null, none.
     * @param {number} k @param {number} w @param {number} h @param {boolean} gridded @param {number[] | null} near
     */
    const first = (k, w, h, gridded, near) => {
      const note = labels[k].at !== undefined, x = time.x(last[k]), ends = (note ? x - GAP : width - 1) - w, past = note ? x + GAP : Infinity;
      /** @type {number[] | null} */
      let best = null, dx = Infinity, dy = Infinity, inside = false;
      const take = (/** @type {number[]} */ spot) => {
        if (!near) return !!(best = spot);
        const ex = Math.abs(spot[0] - near[0]), ey = Math.abs(spot[1] - near[1]);
        if (ex < dx || (ex === dx && ey < dy)) (best = spot), (dx = ex), (dy = ey);
        return false;
      };
      /** Whether `l` is a start its words may take, and a clear spot there was taken. @param {number} l */
      const at = (l) => {
        if (l >= 0 && l <= ends) return (inside = true), beside(k, l, w, h, gridded, take);
        // (Past its point, beside the line from its point on: past the line's end, that's its point alone.)
        if (l >= past && l + w < time.width) return (inside = true), beside(k, l, w, h, gridded, take, x, l + w);
        return false;
      };
      if (!near) {
        for (let l = ends; l >= 0; l -= STEP) if (at(l)) return best;
        for (let l = past; l + w < time.width; l += STEP) if (at(l)) return best;
        return null;
      }
      // (Out both ways from the start nearest `near` before the point, and a note's past it, till no start out further
      // can be as near as a spot found.)
      const own = Math.max(0, Math.min(near[0], ends)), beyond = Math.min(Math.max(past, near[0]), time.width - 1 - w);
      const reach = Math.min(Math.abs(own - near[0]), note ? Math.abs(beyond - near[0]) : Infinity);
      for (let out = 0; ; out += STEP) {
        inside = false;
        at(own - out), out && at(own + out);
        if (note) at(beyond - out), out && at(beyond + out);
        if (!inside || reach + out + STEP > dx) return best;
      }
    };
    /**
     * A place held inside the plot, then moved up or down the least it takes to be apart from every placed box: the
     * nearest of its own height and each height just over or under a placed box; null, none.
     * @param {number[]} spot @param {number} w @param {number} h
     */
    const held = ([l, t], w, h) => {
      const left = Math.max(0, Math.min(l, time.width - 1 - w)), top = Math.max(0, Math.min(t, foot - h));
      const tops = [top, ...placed.flatMap(([, t2, , b2]) => [b2 + APART, t2 - APART - h])].filter((y) => y >= 0 && y + h <= foot && apart(left, y, w, h));
      return tops.length ? [left, tops.reduce((a, b) => (Math.abs(b - top) < Math.abs(a - top) ? b : a))] : null;
    };
    words.forEach((p, k) => {
      const label = labels[k], v = label.series.values, [w, h] = this.sizes[k], a = anchors[k], end = last[k], leader = leaders[k];
      leader.style.visibility = "hidden";
      if (end < 0) return (anchors[k] = null), (p.style.visibility = "hidden");
      // (Riding with its line, a name held where its words may start: its line running off the plot pins it at the edge,
      // else each frame of the pull it'd sit past the edge and be searched for again.)
      const ride = a && time.x(a.i) + a.dx, here = a && [label.at === undefined ? Math.max(0, Math.min(ride, width - 1 - w)) : ride, y(label, v[a.i]) + a.dy];
      const spot = here && clear(here, w, h, 0, true) ? here
        : first(k, w, h, true, here) ?? (here && !laid ? held(here, w, h) : null)
          ?? first(k, w, h, false, here) ?? held([time.x(end) - (label.at === undefined ? 0 : GAP) - w, y(label, v[end]) - gapOf(label) - h], w, h);
      if (!spot) return (anchors[k] = null), (p.style.visibility = "hidden");
      placed.push([spot[0], spot[1], spot[0] + w, spot[1] + h]);
      Object.assign(p.style, { left: `${spot[0]}px`, top: `${spot[1]}px`, visibility: "" });
      // (Its point: its line's first with a value from under its left end, at most its last in view.)
      let i = v.length - 1;
      for (let lo = 0, hi = v.length - 1; lo <= hi;) { const mid = (lo + hi) >> 1; time.x(mid) < spot[0] ? (lo = mid + 1) : ((i = mid), (hi = mid - 1)); }
      for (i = Math.min(i, end); !Number.isFinite(v[i]); i++);
      anchors[k] = { i, dx: spot[0] - time.x(i), dy: spot[1] - y(label, v[i]) };
      // (A note's leader marks its point, a span's start, always; a name's leads to its point only from words not beside
      // their line.)
      const note = label.at !== undefined, start = label.from ?? end;
      if (!note) {
        along(k, spot[0], spot[0] + w);
        if (span[0] - (spot[1] + h) <= REACH && spot[1] - span[1] <= REACH) return;
      } else if (!Number.isFinite(v[start]) || time.x(start) < 0) return;
      // (A name's from the words' edge nearest its point; a note's straight down or up at its point, its words beside the
      // rule's top, as a chart desk hangs a date's note. A straight one on whole device pixels, so it's crisp.)
      let x = time.x(start);
      const ye = y(label, v[start]), y1 = Math.max(spot[1], Math.min(ye, spot[1] + h));
      if (note || (x >= spot[0] && x <= spot[0] + w)) x = (Math.round(x * dpr - dpr / 2) + dpr / 2) / dpr;
      const x1 = note ? x : Math.max(spot[0], Math.min(x, spot[0] + w));
      if (Math.hypot(x - x1, ye - y1) < GAP) return;
      leader.setAttribute("x1", `${x1}`), leader.setAttribute("y1", `${y1}`), leader.setAttribute("x2", `${x}`), leader.setAttribute("y2", `${ye}`);
      leader.style.visibility = "";
    });
  }
}
