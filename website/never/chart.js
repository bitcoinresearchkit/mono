// @ts-check
// Never's chart: the daily price as candles over every average up to the shortest never closed under, each in gray from its
// first value to the first close under it, where it ends on a quiet mark (they stand in walls at each crash), and in
// orange the title holder's line: each day the shortest average not yet closed under, stepping down where it fell. The
// day still open is the last candle, marked so: shown, in no average and no count.
import { createChart, Custom, Candles, Line } from "/modules/bitview-charts/index.js";

/** Strokes the gray averages are laid in, every eighth average a stroke: neighbours fall in different strokes, so
 * where averages bunch the gray deepens, up to eight deep, for eight strokes a draw instead of one an average. */
const PASSES = 8;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** An ISO day as "27 Nov 2026". */
export const dated = (/** @type {string} */ iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
/** Dollars as "$52,395", cents kept under $10 or where asked (a gap of dollars and cents). */
export const usd = (/** @type {number} */ v, cents = v < 10) => `$${v.toLocaleString("en-US", cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
const short = (/** @type {number} */ v) => (v >= 1e3 ? `$${+(v / 1e3).toPrecision(3)}k` : `$${+v.toPrecision(3)}`);

/**
 * @typedef {{ ground: string, ink: string, soft: string, gray: string, lit: string, orange: string, rule: string, font: string }} Look
 *   `ground`, the page's paper as its palette names it (a CSS variable: the chart's box takes it, its canvases it
 *   resolved); `gray`, one stroke of the broken averages (they deepen where they bunch); `lit`, a row's averages lit
 *   over them
 * @typedef {ReturnType<typeof import("./never.js").sweep>} Swept
 * @typedef {Awaited<ReturnType<typeof import("./never.js").read>>} Days
 * @typedef {import("./never.js").Run} Run
 */

/**
 * @param {HTMLElement} box
 * @param {{ days: Days, swept: Swept, look: Look, lit?: Run | null, range?: { from: number, to: number } | null, read: (weeks: number, day: number) => void }} options
 *   `lit`, a row's averages drawn whole; `range`, the view to open on (none: every day); `read`, told the average
 *   pointed at (0: none) and, on the title holder's line, the day (else -1)
 */
export function build(box, { days, swept, look, lit = null, range = null, read }) {
  const { close, date, now } = days, last = swept.days - 1, N = swept.shortest, { firstBreak, born, average, asOf } = swept;
  // (The candles' days: the completed ones, then the open one, when there is one.)
  const unclosed = now ? [now] : [];
  const column = (/** @type {"open" | "high" | "low" | "close"} */ key) => Float64Array.of(...days[key], ...unclosed.map((day) => day[key]));
  const times = Float64Array.from([...date, ...unclosed.map((day) => day.date)], (iso) => Date.parse(iso) / 1000), shown = times.length;
  const chart = createChart(box, {
    theme: { background: look.ground, text: look.soft, grid: look.rule, font: look.font, crosshair: look.soft, across: look.rule, badge: look.ink, separator: look.rule, active: look.orange },
    timeHeight: 28,
    embedded: true,
    dateFormat: (t) => dated(new Date(t * 1000).toISOString()),
  });
  const ground = chart.theme.background;
  chart.setTimes(times);
  // (The view holds on the days priced: none before the first, and past the last a quarter of the room at most.)
  chart.time.minDataShare = 1;
  chart.onLayout(() => (chart.time.minEndShare = (0.75 * chart.time.dataWidth) / chart.time.width));
  const price = chart.addPane({ scale: { mode: "log", top: 0.06, bottom: 0.04 }, format: short });

  const end = (/** @type {number} */ weeks) => (weeks === N || firstBreak[weeks] < 0 ? last : firstBreak[weeks]);
  // (A column of days a point, a power of two of them a CSS pixel wide at least: the same columns at any pan, so a pan
  // never shimmers. Read off the sums, none stored.)
  /** @param {CanvasRenderingContext2D} g @param {import("/modules/bitview-charts/custom.js").View} view @param {number} from @param {number} to @param {number} every @param {boolean} whole */
  function trace(g, { time, scale, x0, x1 }, from, to, every, whole) {
    const step = 2 ** Math.max(0, Math.ceil(Math.log2(1 / time.spacing)));
    const a = Math.floor(time.index(x0)) - step, b = Math.ceil(time.index(x1)) + step;
    for (let weeks = from; weeks <= to; weeks += every) {
      const first = Math.max(a, born(weeks)), stop = Math.min(b, whole ? last : end(weeks));
      if (stop <= first) continue;
      g.moveTo(time.x(first), scale.y(average(weeks, first)));
      for (let i = (Math.floor(first / step) + 1) * step; i < stop; i += step) g.lineTo(time.x(i), scale.y(average(weeks, i)));
      g.lineTo(time.x(stop), scale.y(average(weeks, stop)));
    }
  }
  /** Each broken average's end, a dot where the close first fell under it. @param {CanvasRenderingContext2D} g @param {import("/modules/bitview-charts/custom.js").View} view @param {number} from @param {number} to @param {number} r */
  function ends(g, { time, scale, x0, x1 }, from, to, r) {
    for (let weeks = from; weeks <= to; weeks++) {
      const x = time.x(firstBreak[weeks]);
      if (x < x0 - r || x > x1 + r) continue;
      const y = scale.y(average(weeks, firstBreak[weeks]));
      g.moveTo(x + r, y), g.arc(x, y, r, 0, 6.2832);
    }
  }
  /** The gray average nearest a pointer on day `i` at height `y`, of those drawn there or ended before it (0: none),
   * and how far it is, to its end where it ended. @param {number} i @param {number} y @param {import("/modules/bitview-charts/scale.js").Scale} scale @param {import("/modules/bitview-charts/timeline.js").Timeline} time */
  function nearest(i, y, scale, time) {
    let weeks = 0, gap = Infinity;
    for (let w = 1; w <= N; w++) {
      if (born(w) > i) break;
      const at = Math.min(i, end(w)), d = Math.hypot((i - at) * time.spacing, scale.y(average(w, at)) - y);
      if (d < gap) (gap = d), (weeks = w);
    }
    return { weeks, gap };
  }
  const fan = price.add(new Custom({
    distance: (i, y, scale, _x, time) => nearest(i, y, scale, time).gap,
    reading(i, y, scale, time) {
      const { weeks } = nearest(i, y, scale, time);
      return weeks ? average(weeks, Math.min(i, end(weeks))) : NaN;
    },
    draw(g, view) {
      // (A device pixel wide, no wider: measured at a phone's size, Chromium strokes these 14 times faster than at a
      // pixel and a half, 5 ms a draw against 72.)
      (g.lineWidth = 1 / view.dpr), (g.lineJoin = "bevel"), (g.strokeStyle = look.gray);
      for (let pass = 0; pass < PASSES; pass++) g.beginPath(), trace(g, view, 1 + pass, N, PASSES, false), g.stroke();
      // (Each end a ring on the paper: an end lies on the price where it fell through, so a dot in the price's ink
      // would vanish into it. Zoomed out, a crash's rings stack into a wall wider than the price's line, deeper the
      // more days a pixel holds; up close, a ring each, quiet.)
      (g.fillStyle = ground), (g.strokeStyle = look.ink), (g.lineWidth = 1);
      g.beginPath(), ends(g, view, 1, N - 1, 2), g.fill();
      (g.globalAlpha = Math.min(0.9, Math.max(0.4, 0.55 - 0.15 * Math.log2(view.time.spacing)))), g.stroke(), (g.globalAlpha = 1);
      if (lit) (g.lineWidth = 1), (g.strokeStyle = look.lit), g.beginPath(), trace(g, view, lit.from, Math.min(lit.to, N), 1, true), g.stroke();
    },
  }, { behind: true }));
  price.add(new Candles({ open: column("open"), high: column("high"), low: column("low"), close: column("close"), up: ground, down: look.ink, upWick: look.ink, downWick: look.ink, upBorder: look.ink, downBorder: look.ink, color: look.ink, width: 1.25, tag: true }));
  // (Days of none, when every average with a value had been closed under, have no orange: there was no holder.)
  const held = Float64Array.from({ length: swept.days }, (_, i) => (asOf[i] ? average(asOf[i], i) : NaN));
  const fell = Uint8Array.from({ length: swept.days }, (_, i) => (i < last && asOf[i + 1] !== asOf[i] ? 1 : 0));
  const holder = price.add(new Line({ values: held, breaks: fell, color: look.orange, width: 2, tag: true }));
  // (Each fall drawn as the holder's own last step to its break, then straight down to the next holder that day: the
  // goalpost's every move a drop, which a line from one day to the next would draw as a slope.)
  const falls = [];
  for (let i = 1; i <= last; i++) if (asOf[i - 1] && asOf[i] !== asOf[i - 1]) falls.push(i);
  price.add(new Custom({
    draw(g, { time, scale, x0, x1 }) {
      (g.lineWidth = 2), (g.lineJoin = "miter"), (g.lineCap = "butt"), (g.strokeStyle = look.orange), g.beginPath();
      for (const i of falls) {
        const x = time.x(i);
        if (x < x0 - 2 || time.x(i - 1) > x1 + 2) continue;
        const was = asOf[i - 1];
        g.moveTo(time.x(i - 1), scale.y(average(was, i - 1))), g.lineTo(x, scale.y(average(was, i)));
        if (asOf[i]) g.lineTo(x, scale.y(average(asOf[i], i)));
      }
      g.stroke();
    },
  }));

  // (The price now: a dot at it, ringed in the ground so a filled candle never swallows it, and the open day named on the
  // time axis, where words hide no price and no average.)
  if (now) price.add(new Custom({
    draw(g, { time, scale }) {
      (g.strokeStyle = ground), (g.lineWidth = 3), g.beginPath(), g.arc(time.x(swept.days), scale.y(now.close), 3.5, 0, 6.2832), g.stroke();
      (g.fillStyle = look.ink), g.fill();
    },
    timeTags: (add) => add(chart.time.x(swept.days), "today, still open", look.ink),
  }));

  // (The one pointed at with the crosshair, out of the picture: it changes at every move.)
  let pointed = 0;
  price.add(new Custom({
    draw(g, view) {
      if (!pointed) return;
      (g.lineWidth = 1.5), (g.lineJoin = "round"), (g.strokeStyle = look.ink), g.beginPath(), trace(g, view, pointed, pointed, 1, false), g.stroke();
      if (firstBreak[pointed] >= 0) (g.fillStyle = ground), g.beginPath(), ends(g, view, pointed, pointed, 3.5), g.fill(), g.stroke();
    },
  }, { crosshair: true }));
  let day = -1;
  chart.onCrosshair((index, _pane, y) => {
    const hit = chart.crosshair.hit, on = hit === holder ? index : -1, near = hit === fan ? nearest(index, y, fan.view.scale, chart.time).weeks : 0;
    if (near === pointed && on === day) return;
    (pointed = near), (day = on), chart.invalidate(), read(on >= 0 ? asOf[on] : near, on);
  });

  const whole = () => chart.controller.viewTo(chart.time.shown(shown), 500);
  chart.show(shown);
  if (range) chart.setRange(range.from, range.to);
  return {
    chart,
    /** Light a row's averages, each whole to today, and bring its last break into view (never broken: the whole
     * history). */
    focus(/** @type {Run | null} */ run) {
      (lit = run), fan.changed(), chart.invalidate(true);
      if (!run) return whole();
      if (run.last < 0) return whole();
      // (About two years around it, moved to where the chart holds a view on its data.)
      const from = run.last - 540, to = run.last + 180, shift = chart.time.held(from, to);
      chart.controller.viewTo({ from: from + shift, to: to + shift }, 500);
    },
    /** The view now, to open a rebuilt chart on. */
    range: () => ({ from: chart.time.from, to: chart.time.to }),
  };
}
