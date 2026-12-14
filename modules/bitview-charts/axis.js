// @ts-check
// The time axis under the panes, in UTC.

import { kept } from "./format.js";
import { Tags, pill } from "./tags.js";
import { layer } from "./layer.js";

const DAY = 86400;
const SAMPLE = { year: Date.UTC(2000, 0, 1) / 1000, month: Date.UTC(2000, 8, 1) / 1000, day: Date.UTC(2000, 8, 28) / 1000, hour: Date.UTC(2000, 8, 28, 22, 30) / 1000, minute: Date.UTC(2000, 8, 28, 22, 30) / 1000 };
/** @param {Float64Array} column */
const grown = (column) => ((longer) => (longer.set(column), longer))(new Float64Array(column.length * 2));
/** A label's centre in the axis as it's sized now, whole inside it. @param {TimeAxis} axis @param {number} x @param {number} half */
const placed = (axis, x, half) => Math.min(Math.max(x * axis.k + axis.shift, half), axis.width - half);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** [seconds a step (about), step in its unit, its unit], from the finest. */
const STEPS = /** @type {const} */ ([
  [600, 10, "minute"], [1800, 30, "minute"], [3600, 1, "hour"], [6 * 3600, 6, "hour"], [DAY, 1, "day"], [7 * DAY, 7, "day"], [30 * DAY, 1, "month"],
  [91 * DAY, 3, "month"], [182 * DAY, 6, "month"], [365 * DAY, 1, "year"], [2 * 365 * DAY, 2, "year"], [5 * 365 * DAY, 5, "year"], [10 * 365 * DAY, 10, "year"],
]);

/** Hinnant's civil-from-days: no Date made each frame. */
let civilYear = 0, civilMonth = 0, civilDay = 0;
/** @param {number} t seconds */
function civil(t) {
  const z = Math.floor(t / DAY) + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153), m = mp < 10 ? mp + 3 : mp - 9;
  civilYear = yoe + era * 400 + (m <= 2 ? 1 : 0);
  civilMonth = m - 1;
  civilDay = doy - Math.floor((153 * mp + 2) / 5) + 1;
}

/** @param {number} t */
function kindOf(t) {
  if ((((t % DAY) + DAY) % DAY) !== 0) return "time";
  civil(t);
  return civilDay !== 1 ? "day" : civilMonth ? "month" : "year";
}

export class TimeAxis {
  /** @type {Map<string, number>} */
  #widths = new Map();
  #widthsFont = "";
  /** @type {Map<string, number>} */
  #rooms = new Map();
  /** @type {((t: number, kind: string, unit: string) => string | null) | null} */
  #roomsFormat = null;

  constructor() {
    this.canvas = layer("time-axis", "position: absolute; left: 0; display: block");
    const g = this.canvas.getContext("2d", { alpha: false });
    if (!g) throw new Error("bitview-charts: no 2D canvas");
    this.g = g;
    this.height = 0;
    this.width = 0;
    this.k = 1;
    this.shift = 0;
    this.drawnX = new Float64Array(64);
    this.drawnHalf = new Float64Array(64);
    /** @type {string[]} */
    this.drawnText = [];
    this.drawnCount = 0;
    const date = (/** @type {number} */ t) => new Date(t * 1000);
    const day = (/** @type {Date} */ d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${d.getUTCDate() === 1 && d.getUTCMonth() === 0 ? ` ${d.getUTCFullYear()}` : ""}`;
    const clock = kept((t) => {
      const d = date(t);
      return d.getUTCHours() || d.getUTCMinutes() ? `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` : day(d);
    });
    this.labels = {
      year: kept((t) => String(date(t).getUTCFullYear())),
      month: kept((t) => (date(t).getUTCMonth() ? MONTHS[date(t).getUTCMonth()] : String(date(t).getUTCFullYear()))),
      day: kept((t) => day(date(t))),
      hour: clock,
      minute: clock,
    };
    /**
     * "": none there; null: its own. `unit`: the step its row counts in (a month's first day reads as a day among days).
     * @type {((t: number, kind: string, unit: string) => string | null) | null}
     */
    this.format = null;
    this.page = new Tags();
    this.halves = new Float64Array(8);
  }

  /** Half a label's width. @param {string} text */
  half(text) {
    let half = this.#widths.get(text);
    if (half === undefined) {
      if (this.#widths.size >= 512) this.#widths.clear();
      this.#widths.set(text, (half = this.g.measureText(text).width / 2));
    }
    return half;
  }

  /** @param {number} top @param {number} width @param {number} height @param {number} dpr */
  place(top, width, height, dpr) {
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) (this.canvas.width = w), (this.canvas.height = h);
    Object.assign(this.canvas.style, { top: `${top}px`, width: `${width}px`, height: `${height}px` });
    this.width = width;
    this.height = height;
    this.k = 1;
    this.shift = 0;
  }

  /**
   * As last laid out, across `width`, each label at `x * k + shift` and true to size: for a page that stretches the
   * chart while its box moves. `place` ends it.
   * @param {number} width @param {number} k @param {number} shift @param {import("./pane.js").Theme} theme @param {number} dpr
   */
  stretch(width, k, shift, theme, dpr) {
    this.place(parseFloat(this.canvas.style.top), width, this.height, dpr);
    this.k = k;
    this.shift = shift;
    this.#paint(theme, dpr);
  }

  /** @param {import("./pane.js").Theme} theme @param {number} dpr */
  #paint(theme, dpr) {
    const g = this.g, page = this.page, y = this.height / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = theme.background;
    g.fillRect(0, 0, this.width, this.height);
    g.font = theme.font;
    g.fillStyle = theme.text;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let k = 0; k < this.drawnCount; k++) g.fillText(this.drawnText[k], placed(this, this.drawnX[k], this.drawnHalf[k]), y);
    for (let k = 0; k < page.count; k++) pill(g, page.texts[k], page.colors[k], page.inks[k], placed(this, page.at[k], this.halves[k]), y, "center");
  }

  /**
   * @param {import("./timeline.js").Timeline} time @param {import("./pane.js").Theme} theme @param {number} dpr @param {number} plot
   * @param {import("./pane.js").Pane[]} panes @param {boolean} ahead
   */
  draw(time, theme, dpr, plot, panes, ahead) {
    const page = this.page;
    this.g.font = theme.font;
    if (this.#widthsFont !== theme.font || this.#roomsFormat !== this.format) {
      this.#widths.clear();
      this.#rooms.clear();
      this.#widthsFont = theme.font;
      this.#roomsFormat = this.format;
    }
    (page.count = 0), (page.length = plot), (this.drawnCount = 0);
    for (const pane of panes) for (let k = 0; k < pane.series.length; k++) if (!pane.series[k].hidden && !pane.series[k].faint) pane.series[k].timeTags?.(page.add);
    if (this.halves.length < page.count) this.halves = new Float64Array(page.count * 2);
    for (let k = 0; k < page.count; k++) (this.halves[k] = this.half(page.texts[k]) + 6), (page.at[k] = Math.min(Math.max(page.at[k], this.halves[k]), plot - this.halves[k]));
    this.layout(time, plot, page, ahead);
    this.#paint(theme, dpr);
  }

  /** @param {(typeof STEPS)[number][2]} unit */
  #room(unit) {
    let room = this.#rooms.get(unit);
    if (room === undefined) {
      const t = SAMPLE[unit];
      this.#rooms.set(unit, (room = 4 * this.half(this.format?.(t, kindOf(t), unit) || this.labels[unit](t))));
    }
    return room;
  }

  /** Whether a label there would touch a tag. @param {number} x @param {Tags} page @param {number} half */
  covered(x, page, half) {
    for (let k = 0; k < page.count; k++) if (Math.abs(page.at[k] - x) < this.halves[k] + half + 4) return true;
    return false;
  }

  /**
   * Lays out the labels (`add`), the tags placed: what PointsAxis replaces.
   * @param {import("./timeline.js").Timeline} time @param {number} plot @param {Tags} page @param {boolean} ahead
   */
  layout(time, plot, page, ahead) {
    if (time.length < 2) return;
    // (Time's labels, not the data's: with ahead, the room past the last point is named by the same rule; without, a
    // date there would read as one the data reaches.)
    const a = Math.max(0, Math.floor(time.from)), b = Math.ceil(ahead ? time.to : Math.min(time.to, time.length - 1));
    if (b <= a) return;
    const perPx = (time.timeAt(b) - time.timeAt(a)) / Math.max(1, time.x(b) - time.x(a));
    let k = 0;
    while (k < STEPS.length - 1 && STEPS[k][0] / perPx < this.#room(STEPS[k][2])) k++;
    if (this.#row(time, plot, page, a, b, STEPS[k]) >= 2) return;
    // (Two dates at least: one alone says neither which way time runs nor how far apart its days are. Finer steps, down
    // to the data's own spacing, till a row holds two; where none does, the row that held the most.)
    let gap = Infinity;
    for (let i = a + 1; i <= b; i++) gap = Math.min(gap, time.timeAt(i) - time.timeAt(i - 1));
    let best = k, most = this.drawnCount;
    while (k > 0 && STEPS[k - 1][0] >= gap) {
      this.drawnCount = 0;
      const drawn = this.#row(time, plot, page, a, b, STEPS[--k]);
      if (drawn >= 2) return;
      if (drawn > most) (best = k), (most = drawn);
    }
    if (best !== k) (this.drawnCount = 0), this.#row(time, plot, page, a, b, STEPS[best]);
  }

  /** A label to draw, its centre at x. @param {string} text @param {number} x @param {number} half */
  add(text, x, half) {
    if (this.drawnCount === this.drawnX.length) (this.drawnX = grown(this.drawnX)), (this.drawnHalf = grown(this.drawnHalf));
    (this.drawnText[this.drawnCount] = text), (this.drawnX[this.drawnCount] = x), (this.drawnHalf[this.drawnCount++] = half);
  }

  /**
   * Returns how many it laid out.
   * @param {import("./timeline.js").Timeline} time @param {number} plot @param {Tags} page
   * @param {number} a @param {number} b @param {(typeof STEPS)[number]} step
   */
  #row(time, plot, page, a, b, step) {
    const first = time.timeAt(a), end = time.timeAt(b), [seconds, size, unit] = step, label = this.labels[unit], room = this.#room(unit);
    let drawn = 0;
    civil(first);
    const calendar = unit === "year" || unit === "month";
    let y = unit === "year" ? Math.floor(civilYear / size) * size : civilYear, m = unit === "month" ? Math.floor(civilMonth / size) * size : 0;
    let t = calendar ? Date.UTC(y, m, 1) / 1000 : Math.floor(first / seconds) * seconds, last = -Infinity, lastRight = -Infinity;
    for (let guard = 0; guard < 400 && t <= end; guard++) {
      const i = time.indexFrom(t, b), when = time.timeAt(i), next = unit === "year" ? Date.UTC((y += size), 0, 1) / 1000 : unit === "month" ? Date.UTC(y, (m += size), 1) / 1000 : t + seconds;
      if (i <= b && when < next) {
        // A multi-year tick before the first point is skipped when it would name another year (2008 for January 2009).
        if (calendar) {
          civil(when);
          const start = Date.UTC(civilYear, unit === "year" ? 0 : civilMonth, 1) / 1000;
          if (start !== t) { t = next; continue; }
        }
        const x = time.x(i);
        const named = calendar || unit === "day" ? t : when, words = x - last < room ? "" : this.format ? this.format(named, kindOf(named), unit) : null;
        if (words !== "") {
          const text = words ?? label(named), half = this.half(text);
          if (x < half || x + half > plot || x - half < lastRight + 4 || this.covered(x, page, half)) { t = next; continue; }
          this.add(text, x, half), (last = x), (lastRight = x + half), drawn++;
        }
      }
      t = next;
    }
    return drawn;
  }
}
