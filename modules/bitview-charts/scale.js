// @ts-check

/** @typedef {"linear" | "log" | "percent" | "indexed"} ScaleMode */
/**
 * A scale's look. `top`, `bottom`: the shares of the height kept over and under its series; `head`: pixels kept over
 * them besides, with its series' margins (see Pane's fit). `inside`: ticks only in the
 * room its series are fitted to, none in that kept room, which is the page's own (a title over the plot). `every`: the
 * least pixels between ticks (a share card with three or four gridlines asks for more than the default). `mirror`: zero
 * at mid height, as far down as up (bars either side of a line, on one scale, the line never moving), the larger of
 * `top` and `bottom` kept on both sides; linear only. `cap`: a bar
 * more than this many times the next farthest from its base, of all the bars on the scale, is left out of the fit and
 * drawn broken, its value written beside its head (0: none). `bounds`: the least and most its series can be (a share's
 * 0 and 1), in its ticks' values: no tick past them, so the room kept over a share's 100% never reads 120% (null: none).
 * @typedef {{ mode?: ScaleMode, top?: number, bottom?: number, head?: number, inside?: boolean, every?: number, mirror?: boolean, cap?: number, bounds?: readonly [number, number] | null }} Look
 */

/** From 100 whatever the base's sign. @param {number} percent */
export const indexed = (percent) => 100 + percent;

export const EVERY = 28;
/** Half the other ticks': a short pane still names each decade it spans, not every other. */
export const EVERY_POWER = EVERY / 2;
const DECADE = [[1], [1, 3], [1, 2, 5], [1, 2, 3, 5], [1, 2, 3, 4, 5, 6, 8], [1, 2, 3, 4, 5, 6, 7, 8, 9]];
const DECADE_GAP = DECADE.map((set) => Math.min(...set.map((v, i) => Math.log10((set[i + 1] ?? 10) / v))));
let ROUND = new Float64Array(24);
export const UNBOUNDED = /** @type {const} */ ([-Infinity, Infinity]);

export class Scale {
  #mode = /** @type {ScaleMode} */ ("linear");
  #m = 1;
  #c = 0;
  #top = 0;
  #bottom = 0;
  #above = 0;
  #below = 0;
  #lo = 0;
  #hi = 1;
  #height = 1;
  // The offset is divided by the span first: a slope room / span overflows over the narrowest ranges.
  #stale = true;
  #log = false;
  #ta = 0;
  #span = 1;
  #room = 1;
  #foot = 1;
  #inside = false;
  #every = EVERY;
  #mirror = false;

  /** @param {Look} [look] */
  constructor({ mode = "linear", top = 0.1, bottom = 0.08, head = 0, inside = false, every = EVERY, mirror = false, cap = 0, bounds = UNBOUNDED } = {}) {
    (this.#mode = mode), (this.#top = top), (this.#bottom = bottom), (this.#inside = inside), (this.#every = every), (this.#mirror = mirror);
    this.head = head;
    this.bounds = bounds ?? UNBOUNDED;
    this.cap = cap;
    this.askedAbove = 0;
    this.askedBelow = 0;
    this.empty = false;
    /** @type {(time: import("./timeline.js").Timeline, a: number, b: number, out: Float64Array) => void} */
    this.reach = () => {};
    this.reached = 0;
    this.drawnLo = NaN;
    this.drawnHi = NaN;
    this.drawnHeight = NaN;
    this.drawnTop = NaN;
    this.drawnBottom = NaN;
    this.drawnAbove = NaN;
    this.drawnBelow = NaN;
    this.drawnInside = false;
    this.drawnMode = "";
    this.drawnEmpty = false;
    /** @type {readonly [number, number] | null} */
    this.drawnBounds = null;
  }

  get mode() {
    return this.#mode;
  }
  set mode(mode) {
    (this.#mode = mode), (this.#stale = true);
    if (!this.relative) (this.#m = 1), (this.#c = 0);
  }
  get m() {
    return this.#m;
  }
  get c() {
    return this.#c;
  }
  get mirror() {
    return this.#mirror;
  }
  set mirror(mirror) {
    (this.#mirror = mirror), (this.#stale = true);
  }
  /** top, bottom: shares of the height; above, below: CSS pixels (see Pane's fit). */
  get top() {
    return this.#mirror ? Math.max(this.#top, this.#bottom) : this.#top;
  }
  set top(top) {
    (this.#top = top), (this.#stale = true);
  }
  get bottom() {
    return this.#mirror ? Math.max(this.#top, this.#bottom) : this.#bottom;
  }
  set bottom(bottom) {
    (this.#bottom = bottom), (this.#stale = true);
  }
  get inside() {
    return this.#inside;
  }
  set inside(inside) {
    this.#inside = inside;
  }
  get above() {
    return this.#above;
  }
  set above(above) {
    (this.#above = above), (this.#stale = true);
  }
  get below() {
    return this.#below;
  }
  set below(below) {
    (this.#below = below), (this.#stale = true);
  }
  get lo() {
    return this.#lo;
  }
  set lo(lo) {
    (this.#lo = lo), (this.#stale = true);
  }
  get hi() {
    return this.#hi;
  }
  set hi(hi) {
    (this.#hi = hi), (this.#stale = true);
  }
  get height() {
    return this.#height;
  }
  set height(height) {
    (this.#height = height), (this.#stale = true);
  }

  /** @param {number} lo @param {number} hi */
  fit(lo, hi) {
    if (!(lo <= hi)) return;
    if (this.mode === "log" && !(lo > 0)) return;
    if (lo === hi) (this.mode === "log" ? ((lo /= 1.1), (hi *= 1.1)) : ((lo -= Math.abs(lo) * 0.1 || 1), (hi += Math.abs(hi) * 0.1 || 1)));
    this.lo = lo;
    this.hi = hi;
  }

  get relative() {
    return this.#mode === "percent" || this.#mode === "indexed";
  }

  /** @param {number} base */
  setBase(base) {
    if (!this.relative || !base || base !== base) return void ((this.#m = 1), (this.#c = 0));
    const size = Math.abs(base);
    this.#m = 100 / size;
    const offset = (-100 * base) / size;
    this.#c = this.mode === "indexed" ? indexed(offset) : offset;
  }

  #remap() {
    const log = this.#mode === "log", ta = log ? Math.log10(this.#lo) : this.#lo, tb = log ? Math.log10(this.#hi) : this.#hi;
    const top = this.top * this.#height + this.#above, room = this.#height - top - this.bottom * this.#height - this.#below;
    (this.#log = log), (this.#ta = ta), (this.#span = tb - ta), (this.#room = room), (this.#foot = top + room), (this.#stale = false);
  }

  /** NaN: none. @param {number} v */
  y(v) {
    if (this.#stale) this.#remap();
    return this.#foot - (((this.#log ? Math.log10(v) : v * this.#m + this.#c) - this.#ta) / this.#span) * this.#room;
  }

  /** @param {number} t */
  own(t) {
    if (this.#stale) this.#remap();
    return this.#foot - (((this.#log ? Math.log10(t) : t) - this.#ta) / this.#span) * this.#room;
  }

  /** @param {number} y */
  value(y) {
    if (this.#stale) this.#remap();
    const t = this.#ta + ((this.#foot - y) / this.#room) * this.#span;
    return this.#log ? 10 ** t : t;
  }

  get unchanged() {
    return this.drawnBounds === this.bounds && this.drawnLo === this.lo && this.drawnHi === this.hi && this.drawnHeight === this.height && this.drawnTop === this.top && this.drawnBottom === this.bottom && this.drawnAbove === this.above && this.drawnBelow === this.below && this.drawnInside === this.inside && this.drawnMode === this.mode && this.drawnEmpty === this.empty;
  }

  drawnNow() {
    (this.drawnBounds = this.bounds), (this.drawnLo = this.lo), (this.drawnHi = this.hi), (this.drawnHeight = this.height), (this.drawnTop = this.top), (this.drawnBottom = this.bottom), (this.drawnAbove = this.above), (this.drawnBelow = this.below), (this.drawnInside = this.inside), (this.drawnMode = this.mode), (this.drawnEmpty = this.empty);
  }

  /**
   * Its ticks, in `out`, within its bounds; how many.
   * @param {Float64Array} out
   */
  ticks(out) {
    const count = this.#ticks(out), [least, most] = this.bounds;
    if (least === -Infinity && most === Infinity) return count;
    let kept = 0;
    // (A tick a rounding error past a bound, 1.0000000000000002 for 1, is on it.)
    const low = least - 1e-9 * Math.max(1, Math.abs(least)), high = most + 1e-9 * Math.max(1, Math.abs(most));
    for (let k = 0; k < count; k++) if (out[k] >= low && out[k] <= high) out[kept++] = out[k];
    return kept;
  }

  /** @param {Float64Array} out */
  #ticks(out) {
    if (this.empty) return 0;
    const every = this.#every;
    if (this.#stale) this.#remap();
    // (Inside, the room's ends are the fitted ends themselves, taken as they are: read back through pixels, a log scale's
    // 2 comes out a hair under 2, and a tick on the end was dropped.)
    const [from, to, lo, hi] = this.#inside ? [this.#foot, this.#foot - this.#room, this.#lo, this.#hi] : [this.height, 0, this.value(this.height), this.value(0)], tall = from - to;
    // (No room, no ticks: the margins can fill a short pane, and a decade's step would then never advance.)
    if (!(tall > 0)) return 0;
    const want = Math.max(2, tall / every);
    let count = 0;
    const decades = this.mode === "log" ? Math.log10(hi) - Math.log10(lo) : 0;
    if (decades > 0) {
      const perDecade = tall / decades;
      let set = 0;
      while (set + 1 < DECADE.length && DECADE_GAP[set + 1] * perDecade >= every) set++;
      const steps = DECADE[set], every10 = perDecade >= every / 2 ? 1 : Math.ceil(every / 2 / perDecade);
      for (let p = Math.ceil(Math.floor(Math.log10(lo)) / every10) * every10; p <= Math.ceil(Math.log10(hi)) && count < out.length; p += every10)
        for (let k = 0; k < steps.length; k++) {
          const v = steps[k] * 10 ** p;
          if (v >= lo && v <= hi && count < out.length) out[count++] = v;
        }
      let filled = 0;
      {
        const a = count ? out[count - 1] : lo, b = hi, fromA = count ? every : every / 2, fromB = every / 2;
        const raw = (every * b * Math.LN10) / perDecade, power = 10 ** Math.floor(Math.log10(raw)), unit = raw / power;
        const step = (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
        // Bounded by tries: a range too narrow for a step to move would never end.
        for (let k = 0, v = Math.ceil(a / step) * step; k < out.length && v < b && count + filled < out.length; k++, v += step)
          if (Math.log10(v / a) * perDecade >= fromA && Math.log10(b / v) * perDecade >= fromB) out[count + filled++] = v;
      }
      count += filled;
      if (decades >= 1) return count;
    }
    const raw = this.mode === "log" ? (every * hi * Math.LN10 * decades) / tall : (hi - lo) / want, power = 10 ** Math.floor(Math.log10(raw)), unit = raw / power;
    const step = (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power, round = ROUND.length < out.length ? (ROUND = new Float64Array(out.length)) : ROUND;
    let rounds = 0;
    for (let v = Math.ceil(lo / step) * step; v <= hi && rounds < out.length; v += step) round[rounds++] = Math.abs(v) < step * 1e-9 ? 0 : v;
    if (!rounds && out.length) {
      const one = 10 ** Math.floor(Math.log10(hi - lo || Math.abs(hi) || 1)), v = Math.ceil(lo / one) * one;
      if (v <= hi) round[rounds++] = v;
    }
    if (decades > 0) {
      const widest = (/** @type {Float64Array} */ list, /** @type {number} */ n) => {
        let most = 0, at = lo;
        for (let k = 0; k < n; k++) (most = Math.max(most, list[k] / at)), (at = list[k]);
        return Math.max(most, hi / at);
      };
      if (!rounds || widest(round, rounds) >= widest(out, count)) return count;
    }
    for (let k = 0; k < rounds; k++) out[k] = round[k];
    return rounds;
  }
}
