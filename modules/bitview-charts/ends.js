// @ts-check
import { press } from "./index.js";
import { Custom } from "./custom.js";

/** A finger's press is a drag once it has gone this far sideways: till then a scroll may still take it. */
const SLOP = 6;
/** Each end's line, and the ring on it. */
const LINE = 1.5, RING = 12;
/** A finger's press this far beside the chart, on the bare page around it, takes the nearer end too: half a 44px target. */
const REACH = 22;

/**
 * Two ends on a pane's plot that pick a range of stops, the bounds between groups of `every` points (stop s is just
 * before point s × every). The page holds the range: `range()` reads it, `set(from, to)` asks for another, which the
 * page keeps and then redraws the chart. An end is a hairline down the plot with a ring at the value `at`.
 *
 * A press anywhere on the chart (a finger's also just beside it) takes the nearer end: a mouse's at once, a finger's
 * once it moves sideways (an up or down swipe stays the page's scroll), a tap moving it there. The other end is kept a stop away at least. For the
 * keyboard and assistive tech each end is a slider (arrows, Home, End), its focus ringed on the plot.
 *
 * While a chart has ends they are its only hand: no pan, zoom, wheel or crosshair. They hold its view on every stop,
 * with room past the first and last for a whole ring.
 */
export class Ends {
  /**
   * @param {import("./index.js").Chart} chart @param {import("./pane.js").Pane} pane
   * @param {{ stops: number, every?: number, range: () => [number, number], set: (from: number, to: number) => void, name: string, label: (stop: number) => string, color: string, focus: string, at?: number }} options
   */
  constructor(chart, pane, { stops, every = 1, range, set, name, label, color, focus, at = 0 }) {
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
    /** The range, plot width and ring height the sliders last said: written again only on a change. */
    this.said = new Float64Array(4).fill(NaN);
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
    chart.hand = this;
    // (The rings sit a few px inside the chart, which takes presses only on itself: a finger aimed at an end's ring by
    // the screen's edge lands on the page around it. A press on the chart's own ancestors, never another element, counts.)
    addEventListener("pointerdown", (event) => {
      const target = event.target;
      if (event.pointerType === "mouse" || !(target instanceof Node) || target === chart.element || !target.contains(chart.element)) return;
      const box = chart.element.getBoundingClientRect();
      if (event.clientY >= box.top && event.clientY < box.bottom && event.clientX >= box.left - REACH && event.clientX < box.right + REACH) this.down(event);
    }, { signal: chart.listening.signal });
    chart.onLayout(() => this.#view());
    this.#view();
  }

  /** Every stop in view, and room past the ends for a ring: the room in px, as points at the plot's width. */
  #view() {
    const width = this.chart.time.width, n = this.stops * this.every, room = RING / 2 + 2;
    if (width <= 2 * room) return;
    const past = (room * n) / (width - 2 * room);
    this.chart.setRange(-0.5 - past, n - 0.5 + past, { exact: true });
  }

  /** An end to a stop, the other kept at least one stop off. @param {number} end @param {number} stop */
  move(end, stop) {
    const [from, to] = this.range(), stops = this.stops;
    end ? this.set(from, Math.max(from + 1, Math.min(stops, stop))) : this.set(Math.max(0, Math.min(to - 1, stop)), to);
  }

  /** A stop's place across the plot. @param {number} stop */
  x(stop) {
    return this.chart.time.x(stop * this.every - 0.5);
  }

  /** A press on its chart. @param {PointerEvent} down */
  down(down) {
    if (down.pointerType === "mouse" && down.button) return;
    const time = this.chart.time, left = this.chart.element.getBoundingClientRect().left + this.chart.left;
    const stopAt = (/** @type {PointerEvent} */ event) => Math.max(0, Math.min(this.stops, Math.round((time.index(event.clientX - left) + 0.5) / this.every)));
    // (The nearer end; between two on one stop's side, the one the pointer is past.)
    const [from, to] = this.range(), at = stopAt(down), x = down.clientX - left;
    const end = Math.abs(at - from) < Math.abs(at - to) || (Math.abs(at - from) === Math.abs(at - to) && x < (this.x(from) + this.x(to)) / 2) ? 0 : 1;
    let taken = down.pointerType === "mouse";
    if (taken) this.move(end, at);
    press(down, {
      move: (event) => {
        if (!taken && Math.abs(event.clientX - down.clientX) < SLOP) return;
        (taken = true), this.move(end, stopAt(event));
      },
      end: (up) => void (up && !taken && this.move(end, at)),
    });
  }

  /** @param {CanvasRenderingContext2D} g @param {import("./custom.js").View} view */
  #draw(g, { time, scale, dpr, theme }) {
    const range = this.range(), height = scale.height, ring = Math.max(RING / 2 + 2, Math.min(height - RING / 2 - 2, scale.y(this.at))), said = this.said;
    const changed = said[0] !== range[0] || said[1] !== range[1] || said[2] !== time.width || said[3] !== ring;
    if (changed) (said[0] = range[0]), (said[1] = range[1]), (said[2] = time.width), (said[3] = ring);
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
      if (changed) this.#say(end, stop, x, ring, range);
    });
  }

  /**
   * An end's slider: its values, and its place on the end's ring (where a focus scrolls to).
   * @param {number} end @param {number} stop @param {number} x @param {number} y @param {[number, number]} range
   */
  #say(end, stop, x, y, [from, to]) {
    const slider = this.sliders[end];
    slider.setAttribute("aria-valuemin", String(end ? from + 1 : 0)), slider.setAttribute("aria-valuemax", String(end ? this.stops : to - 1));
    slider.setAttribute("aria-valuenow", String(stop)), slider.setAttribute("aria-valuetext", this.label(stop));
    (slider.style.left = `${this.chart.left + x}px`), (slider.style.top = `${this.pane.top + y}px`);
  }
}
