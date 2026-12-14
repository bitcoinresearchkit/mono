// @ts-check
import { SLOP, fine, press, sideways } from "./index.js";
import { Custom } from "./custom.js";

/** Each end's line, and the ring on it. */
const LINE = 1.5, RING = 12;
/** A finger's press this far beside the chart, on the bare page around it, takes the nearer end too: half a 44px target. */
const REACH = 22;
/** A finger's press this soon after the page last scrolled stops a fling: it asks for no stop. In ms. */
const STILL = 100;

/**
 * Two ends on a pane's plot that pick a range of stops, the bounds between groups of `every` points (stop s is just
 * before point s × every). The page holds the range: `range()` reads it, `set(from, to)` asks for another, which the
 * page keeps. Whenever the range changes, by the ends or by the page, the page calls `update()`: the sliders say it
 * and the chart draws it. An end is a hairline down the plot with a ring at the value `at`.
 *
 * A press anywhere on the chart (a finger's also just beside it) takes the nearer end: a mouse's or pen's at once, a
 * finger's once it sets off sideways as the chart's own drags do (`sideways`: any steeper is the page's scroll, and the
 * press is let go). A finger's tap on the chart moves that end there, unless the page was still scrolling (that tap
 * stops a fling); beside the chart a finger only drags. The other end is kept a stop away at least. For the keyboard and assistive tech each end is a slider (arrows, Home, End), its
 * focus ringed on the plot.
 *
 * While a chart has ends they are its only hand: no pan, zoom, wheel or crosshair. They hold its view on every stop,
 * with room past the first and last for a whole ring. They leave with the chart (its `destroy()`), a drag too.
 */
export class Ends {
  /**
   * @param {import("./index.js").Chart} chart @param {import("./pane.js").Pane} pane
   * @param {{ stops: number, every?: number, range: () => [number, number], set: (from: number, to: number) => void, name: string, label: (stop: number, end: 0 | 1) => string, color: string, focus: string, at?: number }} options
   */
  constructor(chart, pane, { stops, every = 1, range, set, name, label, color, focus, at = 0 }) {
    if (chart.hand) throw new Error("bitview-charts Ends: this chart already has a hand (another Ends); a chart takes one");
    this.chart = chart;
    this.pane = pane;
    this.stops = stops;
    this.every = every;
    this.range = range;
    this.set = set;
    this.label = label;
    this.color = color;
    this.focus = focus;
    this.at = at;
    /** The range the sliders last said. */
    this.said = [NaN, NaN];
    /** The range, plot width and ring height the sliders' places were last set for. */
    this.placed = [NaN, NaN, NaN, NaN];
    /** When the page last scrolled: an event's timeStamp. */
    this.scrolled = -Infinity;
    const signal = chart.listening.signal;
    this.sliders = [0, 1].map((end) => {
      const slider = document.createElement("div");
      slider.tabIndex = 0;
      slider.setAttribute("role", "slider");
      slider.setAttribute("aria-label", `${name}, ${end ? "to" : "from"}`);
      // (Out of sight and of the pointer's way: its focus is drawn on the plot.)
      slider.style.cssText = "position: absolute; top: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); outline: none; pointer-events: none";
      slider.onkeydown = (event) => {
        const [from, to] = this.range(), step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -stops, End: stops }[event.key];
        if (!step) return;
        event.preventDefault(), this.move(end, (end ? to : from) + step);
      };
      slider.onfocus = slider.onblur = () => chart.invalidate();
      chart.element.append(slider);
      return slider;
    });
    pane.add(new Custom({ draw: (g, view) => this.#draw(g, view) }, { over: true }));
    // (Its cursor over the whole chart while it's the hand: set once, not at each move.)
    (chart.hand = this), (chart.element.style.cursor = "ew-resize");
    signal.addEventListener("abort", () => {
      for (const slider of this.sliders) slider.remove();
      (chart.hand = null), (chart.element.style.cursor = "");
    });
    addEventListener("scroll", (event) => void (this.scrolled = event.timeStamp), { capture: true, passive: true, signal });
    // (The rings sit a few px inside the chart, which takes presses only on itself: a finger aimed at an end's ring by
    // the screen's edge lands on the page around it. A press on the chart's own ancestors, never another element, counts.)
    addEventListener("pointerdown", (event) => {
      const target = event.target;
      if (fine(event) || !(target instanceof Node) || target === chart.element || !target.contains(chart.element)) return;
      const box = chart.element.getBoundingClientRect();
      if (event.clientY >= box.top && event.clientY < box.bottom && event.clientX >= box.left - REACH && event.clientX < box.right + REACH) this.down(event, true);
    }, { signal });
    chart.onLayout(() => this.#view());
    this.#view();
    this.update();
  }

  /** The range changed (see the class): the sliders say it, and the chart draws it. */
  update() {
    const [from, to] = this.range(), said = this.said;
    if (said[0] !== from || said[1] !== to) {
      (said[0] = from), (said[1] = to);
      this.sliders.forEach((slider, end) => {
        const stop = end ? to : from;
        slider.setAttribute("aria-valuemin", String(end ? from + 1 : 0)), slider.setAttribute("aria-valuemax", String(end ? this.stops : to - 1));
        slider.setAttribute("aria-valuenow", String(stop)), slider.setAttribute("aria-valuetext", this.label(stop, /** @type {0 | 1} */ (end)));
      });
    }
    this.chart.invalidate();
  }

  /** Every stop in view, and room past the ends for a ring: the room in px, as points at the plot's width. */
  #view() {
    const width = this.chart.time.width, n = this.stops * this.every, room = RING / 2 + 2;
    if (width <= 2 * room) return;
    const past = (room * n) / (width - 2 * room);
    this.chart.setRange(-0.5 - past, n - 0.5 + past, { exact: true });
  }

  /** An end to a stop, the other kept at least one stop off; asked of the page only where the range changes. @param {number} end @param {number} stop */
  move(end, stop) {
    const [from, to] = this.range(), stops = this.stops;
    const a = end ? from : Math.max(0, Math.min(to - 1, stop)), b = end ? Math.max(from + 1, Math.min(stops, stop)) : to;
    if (a !== from || b !== to) this.set(a, b);
  }

  /** A stop's place across the plot. @param {number} stop */
  x(stop) {
    return this.chart.time.x(stop * this.every - 0.5);
  }

  /** A press on its chart, or a finger's `beside` it. @param {PointerEvent} down @param {boolean} [beside] */
  down(down, beside = false) {
    const mouse = fine(down);
    if (mouse && down.button) return;
    const time = this.chart.time, left = this.chart.element.getBoundingClientRect().left + this.chart.left;
    const stopAt = (/** @type {PointerEvent} */ event) => Math.max(0, Math.min(this.stops, Math.round((time.index(event.clientX - left) + 0.5) / this.every)));
    // (The nearer end; between two on one stop's side, the one the pointer is past.)
    const [from, to] = this.range(), at = stopAt(down), x = down.clientX - left;
    const end = Math.abs(at - from) < Math.abs(at - to) || (Math.abs(at - from) === Math.abs(at - to) && x < (this.x(from) + this.x(to)) / 2) ? 0 : 1;
    let taken = mouse;
    if (taken) this.move(end, at);
    const tap = !beside && down.timeStamp - this.scrolled >= STILL;
    // (Beside the chart the page's touch-action lets the browser take a sideways drag as its own pan, cancelling the
    // pointer at its first move: as for the chart's held crosshair, the press's touchmoves are cancelled once it's the
    // end's. That holds because SLOP decides before the browser's own touch slop (8 dp in Chromium). Only while the
    // press lasts: a non-passive touch listener makes every touch wait on the page.)
    const pressing = beside ? new AbortController() : null;
    if (pressing) {
      const claim = (/** @type {TouchEvent} */ event) => taken && event.cancelable && event.preventDefault();
      addEventListener("touchmove", claim, { passive: false, signal: AbortSignal.any([pressing.signal, this.chart.listening.signal]) });
    }
    const release = () => (pressing?.abort(), stop());
    const stop = press(down, {
      move: (event) => {
        if (!taken) {
          const dx = event.clientX - down.clientX, dy = event.clientY - down.clientY;
          if (Math.hypot(dx, dy) < SLOP) return;
          if (!sideways(dx, dy)) return void release();
          taken = true;
        }
        this.move(end, stopAt(event));
      },
      end: (up) => void (pressing?.abort(), up && !taken && tap && this.move(end, at)),
      // (A mouse's drag is the chart's alone, as its own are: nothing under the pointer on the way reacts.)
      captor: mouse ? this.chart.element : undefined,
      signal: this.chart.listening.signal,
    });
    if (mouse) this.chart.element.setPointerCapture(down.pointerId);
  }

  /** @param {CanvasRenderingContext2D} g @param {import("./custom.js").View} view */
  #draw(g, { time, scale, dpr, theme }) {
    const range = this.range(), height = scale.height, ring = Math.max(RING / 2 + 2, Math.min(height - RING / 2 - 2, scale.y(this.at))), placed = this.placed;
    const moved = placed[0] !== range[0] || placed[1] !== range[1] || placed[2] !== time.width || placed[3] !== ring;
    if (moved) (placed[0] = range[0]), (placed[1] = range[1]), (placed[2] = time.width), (placed[3] = ring);
    range.forEach((stop, end) => {
      // (Whole on the plot at its ends, and on whole device pixels.)
      const x = Math.round(this.x(stop) * dpr) / dpr, slider = this.sliders[end];
      g.fillStyle = this.color;
      g.fillRect(x - LINE / 2, 0, LINE, height);
      g.beginPath(), g.arc(x, ring, RING / 2 - LINE / 2, 0, 2 * Math.PI);
      (g.fillStyle = theme.background), g.fill();
      (g.lineWidth = LINE), (g.strokeStyle = this.color), g.stroke();
      if (slider.matches(":focus-visible")) {
        g.beginPath(), g.arc(x, ring, RING / 2 + 3, 0, 2 * Math.PI);
        (g.lineWidth = 2), (g.strokeStyle = this.focus), g.stroke();
      }
      // (The slider's place, on its end's ring: where a focus scrolls to.)
      if (moved) (slider.style.left = `${this.chart.left + x}px`), (slider.style.top = `${this.pane.top + ring}px`);
    });
  }
}
