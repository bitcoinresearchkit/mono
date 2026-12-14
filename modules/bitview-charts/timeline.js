// @ts-check
// Pans move the view by whole CSS pixels (the rest kept), so a drawn picture can be moved.

import { rubber } from "../bitview-motion/physics.js";

/** A view: its ends, in points of the timeline. @typedef {{ from: number, to: number }} Range */

/** Under it an index counts as whole (1190.0000000000002 put point 1190 in the next column). */
export const NOISE = 1e-9;
/** @param {number} x */
const snap = (x) => (Math.abs(x - Math.round(x)) < NOISE ? Math.round(x) : x);
/** @param {number} a @param {number} b */
export const alike = (a, b) => Math.abs(a - b) <= Math.abs(a) * NOISE;

/** Months since 1970 at a month's start, else NaN. @param {number} t */
function monthStart(t) {
  const date = new Date(t * 1000);
  return t % 86400 === 0 && date.getUTCDate() === 1 ? (date.getUTCFullYear() - 1970) * 12 + date.getUTCMonth() : NaN;
}

/** How time goes on past `times`: by their last step, in whole months where it's from one month's start to another's. @param {Float64Array} times */
function onward(times) {
  const n = times.length, last = times[n - 1], seconds = last - times[n - 2], month = monthStart(last), months = month - monthStart(times[n - 2]);
  return months ? (/** @type {number} */ steps) => Date.UTC(1970, month + steps * months, 1) / 1000 : (/** @type {number} */ steps) => last + steps * seconds;
}

/** @param {Float64Array} values @param {number} i */
export function firstFrom(values, i) {
  for (let k = Math.max(0, i); k < values.length; k++) if (values[k] === values[k]) return values[k];
  return NaN;
}

/**
 * -1: none in bounds.
 * @param {ArrayLike<number>} values @param {number} from @param {number} to
 */
export function lastIn(values, from, to) {
  const first = Math.max(0, Math.ceil(from));
  for (let i = Math.min(Math.floor(to), values.length - 1); i >= first; i--) if (values[i] === values[i]) return i;
  return -1;
}

/** The least share of a view that data holds, panned back or forward as far as it goes: every chart's one bound. */
const DATA_SHARE = 1 / 6;

/** @param {number} width */
export const rightBlank = (width) => Math.round(Math.min(48, Math.max(16, width * 0.06)));

/**
 * The right edge's one formula, `blank` being the share of a view's width left after `last`, the latest point: the view
 * of `span` points that ends so; and the view from `from` that does.
 * @param {number} span @param {number} last @param {number} blank @returns {Range}
 */
export function latestView(span, last, blank) {
  const to = last + blank * span;
  return { from: to - span, to };
}

/** @param {number} from before `last` @param {number} last @param {number} blank under 1 @returns {Range} */
export const latestViewFrom = (from, last, blank) => ({ from, to: from + (last - from) / (1 - blank) });

export class Timeline {
  /** @type {(width: number) => number} */
  #reserve = () => 0;
  /** @type {((steps: number) => number) | undefined} */
  #onward;
  /** The view its bounds hold, while a pull shows it past them. @type {Range | null} */
  #bound = null;

  /** @param {{ minSpacing?: number, maxSpacing?: number }} [options] */
  constructor({ minSpacing = 0, maxSpacing = 60 } = {}) {
    /** @type {Float64Array} */
    this.times = new Float64Array(0);
    this.from = 0;
    this.to = 1;
    this.width = 1;
    this.minSpacing = minSpacing;
    this.maxSpacing = maxSpacing;
    /**
     * A page's: the furthest point past the last that something it draws reaches, in a view `spacing` px a point
     * (-Infinity: none). Asked at each move, so cheap; after a change of it, limit().
     * @type {(spacing: number) => number}
     */
    this.drawnTo = () => -Infinity;
    this.first = 0;
    this.rest = 0;
    /** A view a resize kept past `maxSpacing`: no zooming in past it. Infinity: none. */
    this.kept = Infinity;
    /** A finger's pull past an end, in its px, earlier positive; and past the zoom's bounds, in px at the plot's edge, in positive, about `pulledX`. limit() shows them. */
    this.past = 0;
    this.wide = 0;
    this.pulledX = 0;
  }

  /** The view without a pull. @returns {Range} */
  get bound() {
    return this.#bound ?? this;
  }

  #unpull() {
    if (this.#bound) ({ from: this.from, to: this.to } = this.#bound), (this.#bound = null);
  }

  // Only float noise is allowed past an edge: a value beyond it never becomes the resting readout.
  get firstVisible() {
    return Math.ceil(this.from - NOISE);
  }

  get lastVisible() {
    return Math.floor(this.to + NOISE);
  }

  get lastSlot() {
    return Math.max(this.length - 1, this.lastVisible);
  }

  /** Past the last point too, as time goes on (see onward). NaN: none. @param {number} i */
  timeAt(i) {
    const times = this.times, n = times.length;
    if (i >= 0 && i < n) return times[i];
    if (i < n || n < 2) return NaN;
    return (this.#onward ??= onward(times))(i - n + 1);
  }

  /** The first index from 0 whose time is `t` or after, of those up to `to` (past the last point too); to + 1: none. @param {number} t @param {number} to */
  indexFrom(t, to) {
    let lo = 0, hi = to + 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      this.timeAt(mid) < t ? (lo = mid + 1) : (hi = mid);
    }
    return lo;
  }

  get length() {
    return this.times.length;
  }

  /** What a page keeps blank after the last point past the width's own (see rightOffset), in a plot `width` wide. */
  get reserve() {
    return this.#reserve;
  }

  set reserve(of) {
    this.#rescale(() => (this.#reserve = of));
    this.limit();
  }

  get rightOffset() {
    return rightBlank(this.width) + this.reserve(this.width);
  }

  /** The right offset's share of a view. */
  get blankShare() {
    return this.rightOffset / this.width;
  }

  /** A view of `span` points that ends at the latest: the right offset after the last point. @param {number} span @returns {Range} */
  latest(span) {
    return latestView(span, this.length - 1, this.blankShare);
  }

  /** The view from `from`, before the last point, that ends at the latest. @param {number} from @returns {Range} */
  latestFrom(from) {
    return latestViewFrom(from, this.length - 1, this.blankShare);
  }

  /** True: `range` ends at the latest (to a pixel). @param {Range} [range] */
  atLatest({ from, to } = this.bound) {
    const span = to - from;
    return this.length > 1 && this.width > this.rightOffset && Math.abs(to - this.latest(span).to) * (this.width / span) < 1;
  }

  /** The last point, or the furthest drawn past it (see drawnTo). @param {number} spacing */
  furthest(spacing) {
    return Math.max(this.length - 1, 0, this.drawnTo(spacing));
  }

  /**
   * The farthest a view from `from`, of a span much like this one's, ends: where the data in it holds the share a view
   * panned forward keeps (see holds).
   * @param {number} from
   */
  endFrom(from) {
    return from + (this.furthest(this.spacing) - from) / this.#heldShare();
  }

  /** The share of a view that data holds panned forward as far as it goes. */
  #heldShare() {
    return Math.min(DATA_SHARE, this.dataWidth / this.width);
  }

  /**
   * `view`, one that ended at the latest, made to end there at this width, reserve and data, from the same start.
   * @param {Range} view
   */
  follow(view) {
    if (this.width > this.rightOffset) Object.assign(view, this.latestFrom(view.from));
  }

  /**
   * Makes a change to what the right offset comes of, the width or the reserve: a view ending at the latest ends there
   * still, from the same start; any other keeps its ends.
   * @param {() => void} change
   */
  #rescale(change) {
    this.#unpull();
    const ends = this.atLatest();
    change();
    if (ends) this.follow(this);
  }

  get dataWidth() {
    return this.width > this.rightOffset ? this.width - this.rightOffset : this.width;
  }

  get spacing() {
    return this.width / (this.to - this.from);
  }

  /** @param {number} i */
  x(i) {
    return ((i - this.from) * this.width) / (this.to - this.from);
  }

  /** @param {number} x */
  index(x) {
    return this.from + (x * (this.to - this.from)) / this.width;
  }

  /** @param {Float64Array} times */
  setTimes(times) {
    this.#unpull();
    const length = this.length, end = length > 0 && this.x(length - 1) <= this.width;
    (this.times = times), (this.#onward = undefined);
    if (end) {
      const added = times.length - length;
      this.from += added;
      this.to += added;
    }
    this.limit();
  }

  /** @param {number} span */
  show(span) {
    const { from, to } = this.shown(span);
    this.setRange(from, to);
  }

  /** @param {number} span */
  shown(span) {
    // (Up to the zoom's bound, or as close as a resize kept it: see kept.)
    const spacing = Math.min(Math.max(this.dataWidth / Math.max(span - 1, 0), this.minSpacing), Math.max(this.maxSpacing, this.width / this.kept));
    return this.latest(this.width / spacing);
  }

  /** @param {number} from @param {number} to */
  setRange(from, to) {
    this.#bound = null;
    this.from = from;
    this.to = to;
    this.rest = 0;
    this.limit();
  }

  /** @param {number} from @param {number} to */
  slide(from, to) {
    this.#unpull();
    const span = to - from;
    if (this.length && Math.abs(span - (this.to - this.from)) <= span * 1e-9) this.pan((this.from - from) * this.spacing - this.rest);
    else this.setRange(from, to);
  }

  /**
   * @param {number} width
   */
  resize(width) {
    if (width === this.width) return;
    this.#rescale(() => (this.width = width));
    const span = this.to - this.from;
    if (this.length && span < width / this.maxSpacing) this.kept = span;
    this.limit();
  }

  /** The px an end held back. @param {number} px */
  pan(px) {
    const whole = Math.round(px + this.rest);
    this.rest += px - whole;
    if (!whole) return 0;
    this.#unpull();
    const by = whole / this.spacing, from = (this.from -= by);
    this.to -= by;
    this.limit();
    return this.#heldBack(from);
  }

  /** The px from where a move asked the view to start to where its bounds did. @param {number} from */
  #heldBack(from) {
    const { from: at, to } = this.bound;
    return Math.round(((at - from) * this.width) / (to - at));
  }

  /**
   * `was`, its span scaled by `factor` and its point at `held` taken to `x`: a wheel's stays under it, a pinch's goes
   * with its fingers, in the room past the last point too, as far as the view's end goes (see holds).
   * @param {number} x @param {number} factor @param {Range} [was] @param {number} [held] @returns {number} the px an end held back
   */
  zoom(x, factor, was = this, held = x) {
    this.#unpull();
    const span = was.to - was.from, at = was.from + (held / this.width) * span, next = this.within(span * factor), from = at - (x / this.width) * next;
    (this.from = from), (this.to = from + next);
    this.limit();
    return this.#heldBack(from);
  }

  /**
   * The point a change of `range`'s span about its end holds where it is, by a resize's rule (see #rescale): at the
   * latest, the last point, so the view ends at the latest still (the room after it is width, not time); any other
   * view, its end.
   * @param {Range} range
   */
  endPivot(range) {
    return this.atLatest(range) ? this.length - 1 : range.to;
  }

  /**
   * Ties break a millionth of a pixel early so a pan's strip and a whole draw round alike.
   * @param {number} x @param {number} dpr
   */
  snap(x, dpr) {
    return Math.round(x * dpr + 1e-6) / dpr;
  }

  /** @param {number} span */
  within(span) {
    const least = Math.min(this.width / this.maxSpacing, this.kept);
    const most = this.minSpacing > 0 ? this.width / this.minSpacing : (Math.max(this.length - this.first, 2) * 1.1 * this.width) / this.dataWidth;
    return Math.min(Math.max(span, least), Math.max(most, least));
  }

  /** @param {number} from @param {number} to */
  held(from, to) {
    const { start, stop } = this.holds(to - from);
    return from > stop ? stop - from : to < start ? start - to : 0;
  }

  /** `range`, moved and not resized, to where the data holds it (see held); before there is data, as it is. @param {Range} range @returns {Range} */
  onto({ from, to }) {
    const by = this.length ? this.held(from, to) : 0;
    return { from: from + by, to: to + by };
  }

  /**
   * What holds a view of `span` points, wherever it's set, the one limit on it (see held). `start`, the least its end
   * is at: panned back, the data holds DATA_SHARE of it, or all of the data is in it with the offset's strip past the
   * last point. `stop`, the most its start is at: panned forward too, the data holds DATA_SHARE of it (the last thing in
   * it, the last point or what's drawn past it, see drawnTo, that share of the view from its left edge), or the view
   * ends at the right offset past it, where that is further. Either share holds all of the data at most.
   * @param {number} span
   */
  holds(span) {
    const data = Math.max(this.length - 1, 0) - this.first, blank = (span * (this.width - this.dataWidth)) / this.width;
    const start = this.first + Math.min(span * DATA_SHARE, data + blank);
    return { start, stop: this.furthest(this.width / span) - Math.min(span * this.#heldShare(), data) };
  }

  /** Holds the view at its bounds, then shows a pull past them through a rubber band. */
  limit() {
    this.#unpull();
    let span = this.to - this.from;
    if (span >= this.width / this.maxSpacing) this.kept = Infinity;
    const fits = this.within(span);
    if (fits !== span) {
      const middle = (this.from + this.to) / 2;
      (span = fits), (this.from = middle - span / 2), (this.to = middle + span / 2);
    }
    const by = this.held(this.from, this.to);
    (this.from += by), (this.to += by);
    // Layout and pan arithmetic can leave an endpoint a fraction past its bar.
    const from = snap(this.from), to = snap(this.to);
    if (to > from) (this.from = from), (this.to = to);
    if (this.past || this.wide) this.#pull();
  }

  /** (A pan's pull reaches half the data's room on the plot at most: some of it stays in sight.) */
  #pull() {
    const { from, to, width, first, spacing } = this, earlier = this.past > 0;
    this.#bound = { from, to };
    const room = (earlier ? Math.min(to, this.length - 1) - first : this.furthest(spacing) - Math.max(from, first)) * spacing;
    const at = this.index(this.pulledX), span = (to - from) * Math.exp(-rubber(this.wide, width) / width);
    const by = (Math.round(rubber(this.past, Math.min(width, room / 2))) * span) / width;
    this.from = at - (this.pulledX / width) * span - by;
    this.to = this.from + span;
  }
}
