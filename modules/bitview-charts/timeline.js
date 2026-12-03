// @ts-check
// Pans move the view by whole CSS pixels (the rest kept), so a drawn picture can be moved.

/** A view: its ends, in points of the timeline. @typedef {{ from: number, to: number }} Range */

/** Under it an index counts as whole (1190.0000000000002 put point 1190 in the next column). */
export const NOISE = 1e-9;
/** @param {number} x */
const snap = (x) => (Math.abs(x - Math.round(x)) < NOISE ? Math.round(x) : x);
/** @param {number} a @param {number} b */
export const alike = (a, b) => Math.abs(a - b) <= Math.abs(a) * NOISE;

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

  /** @param {{ minSpacing?: number, maxSpacing?: number, minDataShare?: number }} [options] */
  constructor({ minSpacing = 0, maxSpacing = 60, minDataShare = 1 / 6 } = {}) {
    /** @type {Float64Array} */
    this.times = new Float64Array(0);
    this.from = 0;
    this.to = 1;
    this.width = 1;
    this.minSpacing = minSpacing;
    this.maxSpacing = maxSpacing;
    this.minDataShare = minDataShare;
    /** @type {number | undefined} */
    this.minEndShare = undefined;
    this.first = 0;
    this.rest = 0;
    /** A view a resize kept past `maxSpacing`: no zooming in past it. Infinity: none. */
    this.kept = Infinity;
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

  /** NaN: none. @param {number} i */
  timeAt(i) {
    const times = this.times, n = times.length;
    if (i >= 0 && i < n) return times[i];
    if (i < n || n < 2) return NaN;
    return times[n - 1] + (i - n + 1) * (times[n - 1] - times[n - 2]);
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
  atLatest({ from, to } = this) {
    const span = to - from;
    return this.length > 1 && this.width > this.rightOffset && Math.abs(to - this.latest(span).to) * (this.width / span) < 1;
  }

  /**
   * Makes a change to what the right offset comes of, the width or the reserve: a view ending at the latest ends there
   * still, from the same start; any other keeps its ends.
   * @param {() => void} change
   */
  #rescale(change) {
    const ends = this.atLatest();
    change();
    if (ends && this.width > this.rightOffset) ({ from: this.from, to: this.to } = this.latestFrom(this.from));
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
    const length = this.length, end = length > 0 && this.x(length - 1) <= this.width;
    this.times = times;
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
    this.from = from;
    this.to = to;
    this.rest = 0;
    this.limit();
  }

  /** @param {number} from @param {number} to */
  slide(from, to) {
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

  /** False: held at an end. @param {number} px */
  pan(px) {
    const whole = Math.round(px + this.rest);
    this.rest += px - whole;
    if (!whole) return true;
    const by = whole / this.spacing;
    const was = this.from;
    this.from -= by;
    this.to -= by;
    this.limit();
    return this.from !== was;
  }

  /**
   * About the point at `x`; from the room past the last point, about that point: the room is width, not time, and
   * would grow with the bars. A zoom out opens none (see trailing).
   * @param {number} x @param {number} factor
   */
  zoom(x, factor) {
    const at = this.about(this.index(x)), next = this.within((this.to - this.from) * factor), from = at - (this.x(at) / this.width) * next;
    ({ from: this.from, to: this.to } = this.trailing({ from, to: from + next }));
    this.limit();
  }

  /**
   * The most of its width a view reached from `was` by a zoom or the navigator leaves empty past the last point: the
   * right offset's share, or `was`'s where it had more. Only a pan opens more.
   * @param {Range} was
   */
  #emptyShare(was) {
    return Math.max(this.blankShare, (was.to - (this.length - 1)) / (was.to - was.from));
  }

  /**
   * `range`, moved back where it would leave more than that empty.
   * @param {Range} range @param {Range} [was]
   */
  trailing({ from, to }, was = this) {
    const over = Math.max(0, to - latestView(to - from, this.length - 1, this.#emptyShare(was)).to);
    return { from: from - over, to: to - over };
  }

  /** The farthest a view from `from`, its end dragged from `was`'s, ends: see trailing. @param {number} from @param {Range} was */
  reach(from, was) {
    return latestViewFrom(from, this.length - 1, this.#emptyShare(was)).to;
  }

  /**
   * The point a change of span about `at` holds where it is: past the last point, in a view from `from` holding it,
   * that point (the room after it is width, not time).
   * @param {number} at @param {number} [from]
   */
  about(at, from = this.from) {
    const last = this.length - 1;
    return at > last && last > from ? last : at;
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
    const { last, start, end } = this.holds(to - from);
    return from > last - end ? last - end - from : to < start ? start - to : 0;
  }

  /**
   * Both shares are of the whole view: `start`, the least its end is at, so that panned back the data holds
   * `minDataShare` of it (1: the first point at the left edge); `end`, the points its data holds of it panned past its
   * end, `minEndShare` of it, or `minDataShare` where a page gives it none (a page that wants the last point to stop at the
   * end of the room its points have, the view less the right offset, says `dataWidth / width`). Each is capped at all
   * of the data, the start's with the offset's strip beyond the last point.
   * @param {number} span
   */
  holds(span) {
    const last = Math.max(this.length - 1, 0), data = last - this.first, blank = (span * (this.width - this.dataWidth)) / this.width;
    return { last, start: this.first + Math.min(span * this.minDataShare, data + blank), end: Math.min(span * (this.minEndShare ?? this.minDataShare), data) };
  }

  /** @param {number} px */
  room(px) {
    const { last, start, end } = this.holds(this.to - this.from);
    return Math.max(0, (px > 0 ? this.to - start : last - end - this.from) * this.spacing);
  }

  limit() {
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
  }
}
