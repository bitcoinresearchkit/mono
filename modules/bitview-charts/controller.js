// @ts-check

import { Timeline } from "./timeline.js";
import { motionTime } from "../bitview-motion/clock.js";
import { FLICK_LEAST, FLICK_RATE as RATE, thrown, velocityTracker } from "../bitview-motion/physics.js";
import { reduced } from "../bitview-motion/reduced.js";

const FLICK_SPAN = 50;
const PINCH_LEAST = 8;

export class Controller {
  #time;
  #move;
  /** @type {ReturnType<typeof thrown> | null} */
  #flick = null;
  /** @type {{ glide: ReturnType<typeof thrown>, x: number, width: number } | null} */
  #zoom = null;
  #velocity = velocityTracker(FLICK_SPAN);
  /** The log of the pinching fingers' distance. */
  #spread = velocityTracker(FLICK_SPAN);
  /** Where the pinch was, the zoom's glide held about it. */
  #pinchX = 0;
  /** The pinch under way, since a finger last went down or up: the view and the point between the fingers as it began, and the span their distance asks for. @type {{ view: { from: number, to: number }, x: number, span: number } | null} */
  #pinch = null;
  /** @type {{ from: number, to: number } | null} */
  #to = null;
  /** @type {{ from: number, to: number }} */
  #from = { from: 0, to: 0 };
  /** Those of the eased move's two views that ended at the latest when asked: they do still, whatever the width by then. @type {{ from: number, to: number }[]} */
  #latest = [];
  #duration = 0;
  #since = motionTime();
  #handMoves = 0;

  /**
   * @param {HTMLElement} element @param {Timeline} time
   * @param {{ move: () => void, left: () => number, signal?: AbortSignal, embedded?: boolean, still?: boolean }} options `embedded`: a chart in a scrolling page;
   * `still`: no wheel listener, the wheel left to the page (its scroll, its zoom)
   */
  constructor(element, time, { move, left, signal, embedded = false, still = false }) {
    this.#time = time;
    this.#move = move;
    if (!still) element.addEventListener("wheel", (event) => {
      if (embedded && !event.ctrlKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const box = element.getBoundingClientRect(), scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
      if (event.deltaY && (event.ctrlKey || !embedded)) time.zoom(event.clientX - box.left - left(), Math.exp(event.deltaY * scale * (event.ctrlKey ? 0.01 : 0.001)));
      if (event.deltaX && !event.ctrlKey) time.pan(-event.deltaX * scale);
      this.stop();
      this.handMoved();
      move();
    }, { passive: false, signal });
  }

  get range() {
    return this.#time.length ? { from: this.#time.from, to: this.#time.to } : null;
  }

  get target() {
    return this.#to;
  }

  /** How many moves a hand has made: a page tells them from the view's other moves (new data, a new size) by it. */
  get handMoves() {
    return this.#handMoves;
  }

  /** Counts a move a hand made: the chart's own gestures do, and a page's that moves the view on a hand's ask. */
  handMoved() {
    this.#handMoves++;
  }

  /** @param {{ from: number, to: number }} to @param {number} duration */
  viewTo(to, duration) {
    const from = this.range;
    this.stop();
    if (!(to.from < to.to)) return;
    if (!from || !(from.from < from.to) || !duration || reduced()) return this.#set(to.from, to.to);
    this.#to = to;
    this.#from = from;
    this.#latest = [from, to].filter((view) => this.#time.atLatest(view));
    this.#duration = duration;
    this.#since = motionTime();
    this.#move();
  }

  /** @param {number} from @param {number} to */
  #set(from, to) {
    this.#time.slide(from, to);
    this.#move();
  }

  halt() {
    this.#flick = this.#zoom = this.#pinch = null;
  }

  stop() {
    this.halt();
    this.#to = null;
  }

  /** Whether it caught a flick or a pinch's glide: a tap that does only stops it. */
  grab() {
    const caught = Boolean(this.#flick || this.#zoom);
    this.stop();
    this.#velocity.reset();
    this.#spread.reset();
    return caught;
  }

  /** A finger lifted, or one held for something else: no flick from its travel, and a pinch begins anew. */
  forget() {
    this.#velocity.reset();
    this.#pinch = null;
  }

  /** @param {number} dx @param {number} x @param {number} at */
  drag(dx, x, at) {
    this.handMoved();
    this.#time.pan(dx);
    this.#velocity.add(at, x);
  }

  /**
   * One finger's move in a pinch: the point between the fingers, at `x`, goes by `dx`, their distance from `was` to
   * `now`. The view is worked out from the pinch's start each time: each finger's own event moves that point a little
   * and back, which, held at an end on the way, would add up.
   * @param {number} x @param {number} was @param {number} now @param {number} dx @param {number} at
   */
  pinch(x, was, now, dx, at) {
    this.handMoved();
    const time = this.#time, pinch = (this.#pinch ??= { view: { from: time.from, to: time.to }, x, span: time.to - time.from });
    if (was > PINCH_LEAST && now > PINCH_LEAST) (pinch.span = time.within((pinch.span * was) / now)), this.#spread.add(at, Math.log(now)), (this.#pinchX = x + dx);
    time.zoom(x + dx, pinch.span / (pinch.view.to - pinch.view.from), pinch.view, pinch.x);
  }

  /**
   * After a pinch, its zoom glides on if both fingers left within the tracker's span, never a pan: the finger left last
   * moves apart from the other, not the view.
   * @param {number} at @param {boolean} [pinched]
   */
  flick(at, pinched = false) {
    // A zoom's speed as the plot's edge moves, in the flick's own pixels a millisecond.
    const speed = pinched ? 0 : this.#velocity.velocity(at), width = this.#time.width, edge = this.#spread.velocity(at) * width;
    this.#velocity.reset();
    this.#spread.reset();
    if (reduced()) return;
    if (Math.abs(speed) >= FLICK_LEAST) this.#fling(speed, at);
    else if (Math.abs(edge) >= FLICK_LEAST) {
      this.#zoom = { glide: thrown({ velocity: edge, rate: RATE, at }), x: this.#pinchX, width };
      this.#move();
    }
  }

  /** @param {number} speed @param {number} at */
  #fling(speed, at) {
    // A flick that would pass an end slows faster to rest there: held at it, it would stop dead.
    const room = this.#time.room(speed), toEnd = Math.abs(speed) / RATE > room;
    this.#flick = thrown({ velocity: speed, rate: toEnd ? Math.abs(speed) / Math.max(room, 1e-9) : RATE, at, land: toEnd });
    this.#move();
  }

  /** @param {number} now */
  step(now) {
    const zoom = this.#zoom;
    if (zoom) {
      const by = zoom.glide.step(now), span = this.#time.to - this.#time.from;
      // (A frame stamped at or before the lift asks for no zoom: that isn't the limit.)
      if (by) this.#time.zoom(zoom.x, Math.exp(-by / zoom.width));
      // Held at the least or most it zooms to: no more to glide.
      if (zoom.glide.done || (by && this.#time.to - this.#time.from === span)) this.#zoom = null;
      this.#move();
    }
    if (this.#to) {
      for (const view of this.#latest) this.#time.follow(view);
      const t = Math.min(1, this.#since(now) / this.#duration), eased = 1 - (1 - t) ** 3, from = this.#from, to = this.#to;
      this.#set(from.from + (to.from - from.from) * eased, from.to + (to.to - from.to) * eased);
      if (t === 1) this.#to = null;
    }
    const flick = this.#flick;
    if (!flick) return;
    // Closed form, not stepped per frame: any frame rate or a late frame reads alike.
    const by = flick.step(now);
    if (!this.#time.pan(by) || flick.done) this.halt();
    else this.#move();
    if (flick.done && by) this.#move();
  }
}
