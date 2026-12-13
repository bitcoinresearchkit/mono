// @ts-check

const SPAN = new Float64Array(2), UNDER = new Float64Array(2);

/**
 * @typedef {{ values?: Float64Array, hidden?: boolean, overlay?: import("./scale.js").Scale | null, version: number, first(i: number): number, extent(a: number, b: number, positive: boolean, out: Float64Array): void }} Host
 * @typedef {{ right: number, bottom: number, fromX: number, fromY: number }} Spot
 */

/**
 * A page's words over a series at a point: their box ends at the point and stands `gap` pixels clear above the series
 * wherever it runs under them, the pane's head raised by what they lack (see Pane's fit), placed at each draw.
 */
export class Note {
  /**
   * @param {{ series: Host, element: HTMLElement, at: number, from?: number, gap?: number, place: (spot: Spot | null) => void }} options
   * `from`: where the change it names starts (-1: none); `place`: told where the box goes, null while it can't be placed.
   */
  constructor({ series, element, at, from = -1, gap = 16, place }) {
    (this.series = series), (this.element = element), (this.at = at), (this.from = from), (this.gap = gap), (this.place = place);
    this.hidden = false;
    /** Not read on its side's scale: it has no range of its own. */
    this.scaled = false;
    this.version = 0;
    /** @type {Spot | null | undefined} */
    this.placed = undefined;
  }

  /** Never fitted to: its room is what it asks over its series. */
  extent() {}

  get overlay() {
    return this.series.overlay ?? null;
  }

  /** @param {number} i */
  first(i) {
    return this.series.first(i);
  }

  distance() {
    return Infinity;
  }

  /** Nothing on the canvas: its words are the page's. */
  draw() {}

  /**
   * The highest value under its box into `out[0]` (NaN: none, its point out of view) and the pixels it needs over it into `out[1]`.
   * @param {import("./timeline.js").Timeline} time @param {boolean} positive @param {Float64Array} out
   */
  clear(time, positive, out) {
    out[0] = NaN;
    const right = time.x(this.at);
    if (this.series.hidden || !(right >= 0 && right <= time.width)) return;
    (SPAN[0] = Infinity), (SPAN[1] = -Infinity);
    this.series.extent(Math.ceil(time.index(right - this.element.offsetWidth)), this.at, positive, SPAN);
    if (SPAN[0] <= SPAN[1]) (out[0] = SPAN[1]), (out[1] = this.element.offsetHeight + this.gap);
  }

  /**
   * Places its box, told only when that changes.
   * @param {CanvasRenderingContext2D} _g @param {import("./timeline.js").Timeline} time @param {import("./scale.js").Scale} scale
   */
  drawOver(_g, time, scale) {
    this.clear(time, scale.mode === "log", UNDER);
    const y = scale.y(UNDER[0]), bottom = y - this.gap, from = this.from;
    // (Hidden where its point is out of view, or where even the raised head leaves no room for it: never over the line.)
    let spot = null;
    if (bottom - this.element.offsetHeight >= 0) {
      if (from >= 0) (SPAN[0] = Infinity), (SPAN[1] = -Infinity), this.series.extent(from, from, false, SPAN);
      const reads = from >= 0 && SPAN[0] <= SPAN[1];
      spot = { right: time.x(this.at), bottom, fromX: reads ? time.x(from) : time.x(this.at), fromY: reads ? scale.y(SPAN[1]) : y };
    }
    const was = this.placed;
    if (spot && was ? spot.right === was.right && spot.bottom === was.bottom && spot.fromX === was.fromX && spot.fromY === was.fromY : spot === was) return;
    this.placed = spot;
    this.place(spot);
  }
}
