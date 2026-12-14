// @ts-check

import { Timeline } from "./timeline.js";
import { motionTime } from "../bitview-motion/clock.js";
import { FLICK_LEAST, FLICK_RATE as RATE, RUBBER, spring, thrown, velocityTracker } from "../bitview-motion/physics.js";
import { reduced } from "../bitview-motion/reduced.js";

const FLICK_SPAN = 50;
const PINCH_LEAST = 8;
/** Ms of an eased move. */
const EASED = 250;
/** Ms from a hand's last move till the view is still: more than a gesture's events are apart. */
const SETTLE = 150;

/** A finger's pull past one of the view's bounds, in its own px: let go, it springs back to the bound. */
class Pull {
  by = 0;
  /** @type {ReturnType<typeof spring> | null} */
  #back = null;
  #since = motionTime();
  /** The side of the bound it springs on. */
  #side = 0;

  get springing() {
    return this.#back !== null;
  }

  /** From where it is, or from its bound (a glide that crossed it `ago` ms before this frame). @param {number} velocity px a millisecond @param {number} [ago] */
  spring(velocity, ago) {
    // (At rest once what shows rounds to its bound. Its first frame a frame's worth, as a glide's: see thrown.)
    this.#back = spring({ from: this.by, to: 0, velocity, rest: 0.5 });
    (this.#side = Math.sign(this.by || velocity)), (this.#since = motionTime(ago ?? 1000 / 60));
  }

  hold() {
    this.#back = null;
  }

  /** @param {number} now @returns {number} the speed it crossed its bound at, thrown back in; else 0 */
  step(now) {
    const back = this.#back;
    if (!back) return 0;
    const t = this.#since(now);
    this.by = back.at(t);
    if (!back.done(t) && this.by * this.#side > 0) return 0;
    (this.by = 0), (this.#back = null);
    return back.done(t) ? 0 : back.velocity(t);
  }
}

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
  /** Where the pinch was, the zoom's glide and pull held about it. */
  #pinchX = 0;
  /** Past an end, earlier positive. */
  #past = new Pull();
  /** Past the zoom's bounds, at the plot's edge, zooming in positive. */
  #wide = new Pull();
  /** The pinch under way, since a finger last went down or up: the view and the point between the fingers as it began (less a pull past an end), and the span their distance asks for. @type {{ view: { from: number, to: number }, x: number, span: number } | null} */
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
  #settling = 0;

  /**
   * @param {HTMLElement} element @param {Timeline} time
   * @param {{ move: () => void, left: () => number, held?: () => boolean, signal?: AbortSignal, embedded?: boolean }} options `embedded`: a chart in a scrolling page; `held`: its view the page's alone, the wheel left to the page
   */
  constructor(element, time, { move, left, held = () => false, signal, embedded = false }) {
    this.#time = time;
    this.#move = move;
    element.addEventListener("wheel", (event) => {
      if (held() || (embedded && !event.ctrlKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY))) return;
      event.preventDefault();
      const box = element.getBoundingClientRect(), scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
      if (event.deltaY && (event.ctrlKey || !embedded)) time.zoom(event.clientX - box.left - left(), Math.exp(event.deltaY * scale * (event.ctrlKey ? 0.01 : 0.001)));
      if (event.deltaX && !event.ctrlKey) time.pan(-event.deltaX * scale);
      this.stop();
      this.handMoved();
      move();
    }, { passive: false, signal });
  }

  /** The view at its bounds: a pull past them is only drawn. */
  get range() {
    if (!this.#time.length) return null;
    const { from, to } = this.#time.bound;
    return { from, to };
  }

  get target() {
    return this.#to;
  }

  // A pinch counts till a finger lifts: its start is in plot pixels, so a width change would make it jump.
  get still() {
    return !(this.#settling || this.#pinch || this.#flick || this.#zoom || this.#to || this.#past.by || this.#wide.by);
  }

  /** How many moves a hand has made: a page tells them from the view's other moves (new data, a new size) by it. */
  get handMoves() {
    return this.#handMoves;
  }

  /** Counts a move a hand made: the chart's own gestures do, and a page's that moves the view on a hand's ask. */
  handMoved() {
    this.#handMoves++;
    this.unsettle();
  }

  /** Not still till SETTLE ms pass with no other call: a move no hand counts (a value axis's drag, a change of size). */
  unsettle() {
    clearTimeout(this.#settling);
    this.#settling = setTimeout(this.#settled, SETTLE);
  }

  #settled = () => {
    this.#settling = 0;
    this.#move();
  };

  /** @param {{ from: number, to: number }} to @param {number} [duration] */
  viewTo(to, duration = EASED) {
    const from = this.#time.length ? { ...this.#time.bound } : null;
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

  /** Glides stop; a pull springs back. */
  halt() {
    this.#flick = this.#zoom = this.#pinch = null;
    for (const pull of [this.#past, this.#wide])
      if (pull.by && !pull.springing) {
        pull.spring(0);
        this.#move();
      }
  }

  stop() {
    this.halt();
    this.#to = null;
  }

  /** Whether it caught a glide or a pull springing back, which stays where it is: a tap that does only stops it. */
  grab() {
    const caught = Boolean(this.#flick || this.#zoom || this.#past.springing || this.#wide.springing);
    this.#flick = this.#zoom = this.#pinch = this.#to = null;
    this.#past.hold();
    this.#wide.hold();
    this.#velocity.reset();
    this.#spread.reset();
    return caught;
  }

  /** A finger lifted, or one held for something else: no flick from its travel, and a pinch ends with a frame. */
  forget() {
    this.#velocity.reset();
    if (!this.#pinch) return;
    this.#pinch = null;
    this.#move();
  }

  /** @param {number} dx @param {number} x @param {number} at */
  drag(dx, x, at) {
    this.handMoved();
    // A pull unwinds before the view moves; what an end holds back pulls.
    const past = this.#past, by = past.by + dx;
    past.hold();
    if (past.by && past.by * by > 0) past.by = by;
    else past.by = this.#time.pan(past.by ? by : dx);
    this.#show();
    this.#velocity.add(at, x);
  }

  #show() {
    const time = this.#time, past = this.#past.by, wide = this.#wide.by;
    if (past === time.past && wide === time.wide) return;
    (time.past = past), (time.wide = wide), (time.pulledX = this.#pinchX);
    time.limit();
  }

  /**
   * One finger's move in a pinch: the point between the fingers, at `x`, goes by `dx`, their distance from `was` to
   * `now`. The view is worked out from the pinch's start each time: each finger's own event moves that point a little
   * and back, which, held at an end on the way, would add up.
   * @param {number} x @param {number} was @param {number} now @param {number} dx @param {number} at
   */
  pinch(x, was, now, dx, at) {
    this.handMoved();
    const time = this.#time, width = time.width, pinch = (this.#pinch ??= ((view) => ({ view, x: x - this.#past.by, span: (view.to - view.from) * Math.exp(-this.#wide.by / width) }))({ ...time.bound }));
    if (was > PINCH_LEAST && now > PINCH_LEAST) (pinch.span *= was / now), this.#spread.add(at, Math.log(now)), (this.#pinchX = x + dx);
    const span = time.within(pinch.span), went = x + dx - pinch.x, back = time.zoom(x + dx, span / (pinch.view.to - pinch.view.from), pinch.view, pinch.x);
    // Only the fingers' own travel pulls past an end: a zoom out that meets one is only held there.
    this.#past.by = back * went > 0 ? Math.sign(went) * Math.min(Math.abs(went), Math.abs(back)) : 0;
    this.#past.hold(), this.#wide.hold();
    this.#wide.by = Math.log(span / pinch.span) * width;
    this.#show();
  }

  /**
   * The last finger off: a pull springs back with its speed, else the view glides on. After a pinch, its zoom glides on if both fingers left within the tracker's span, never a pan: the finger left last
   * moves apart from the other, not the view.
   * @param {number} at @param {boolean} [pinched]
   */
  letGo(at, pinched = false) {
    // A zoom's speed as the plot's edge moves, in the flick's own pixels a millisecond.
    const speed = pinched ? 0 : this.#velocity.velocity(at), width = this.#time.width, edge = this.#spread.velocity(at) * width;
    this.#velocity.reset();
    this.#spread.reset();
    if (this.#past.by) this.#past.spring(speed);
    else if (Math.abs(speed) >= FLICK_LEAST) this.#flick = thrown({ velocity: speed, rate: RATE });
    if (this.#wide.by) this.#wide.spring(edge);
    else if (!this.#flick && Math.abs(edge) >= FLICK_LEAST) this.#zoom = { glide: thrown({ velocity: edge, rate: RATE }), x: this.#pinchX, width };
    this.#move();
  }

  /**
   * A glide that meets a bound hands its speed to the pull's spring, from the moment it crossed; a pull thrown back in, to
   * a glide. Both through the band's give, so what shows keeps its speed across the bound.
   * @param {number} now
   */
  step(now) {
    const zoom = this.#zoom;
    if (zoom) {
      const { from, to } = this.#time.bound, by = zoom.glide.step(now), asked = (to - from) * Math.exp(-by / zoom.width), past = Math.log(this.#time.within(asked) / asked) * zoom.width;
      if (by) this.#time.zoom(zoom.x, asked / (to - from));
      if (Math.abs(past) > 1e-6 && zoom.glide.velocity) (this.#zoom = null), this.#wide.spring(zoom.glide.velocity / RUBBER, Math.abs(past / zoom.glide.velocity));
      else if (zoom.glide.done) this.#zoom = null;
      this.#move();
    }
    if (this.#to) {
      for (const view of this.#latest) this.#time.follow(view);
      // (Quint out: the pages' --ease-out, cubic-bezier(0.23, 1, 0.32, 1), within 2%.)
      const t = Math.min(1, this.#since(now) / this.#duration), eased = 1 - (1 - t) ** 5, from = this.#from, to = this.#to;
      this.#set(from.from + (to.from - from.from) * eased, from.to + (to.to - from.to) * eased);
      if (t === 1) this.#to = null;
    }
    const flick = this.#flick;
    if (flick) {
      // Closed form, not stepped per frame: any frame rate or a late frame reads alike.
      const past = this.#time.pan(flick.step(now));
      if (past && flick.velocity) (this.#flick = null), this.#past.spring(flick.velocity / RUBBER, Math.abs(past / flick.velocity));
      else if (flick.done) this.#flick = null;
      this.#move();
    }
    if (!this.#past.springing && !this.#wide.springing) return;
    const pan = this.#past.step(now) * RUBBER, zoomed = this.#wide.step(now) * RUBBER;
    this.#show();
    if (pan) this.#flick = thrown({ velocity: pan, rate: RATE });
    if (zoomed) this.#zoom = { glide: thrown({ velocity: zoomed, rate: RATE }), x: this.#pinchX, width: this.#time.width };
    this.#move();
  }
}
