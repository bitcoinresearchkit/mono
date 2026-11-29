// @ts-check
// The ranking pages' hero chart, alike on both: the price over the days shown on its quiet scale at the right, where
// today is, every line by week behind it (the crowd), the views its buttons name, the day the pointer is on, and the
// page's colours, read again in place when the scheme changes. Each page draws its own lines on it.

import { createChart, Candles, Custom, Line, lastIn } from "/modules/bitview-charts/index.js";
import { WEEK, weekOf, dateOf, dated } from "./lines.js";

/** Every line by week from the week `from`, `weeks` values a line, as the worker sends them, an ask's lines an array. @typedef {{ from: number, weeks: number, sent: Float32Array[] }} Crowd */
/** The weeks of a chunk of a line's path (see crowdLayer). */
const CHUNK = 64;
/**
 * The crowd: every line by week behind everything, each stroked whole on a layer of its own, the layer laid on once at
 * `colour`'s alpha: one steady tone, however many run together (Compass's one opacity). Stroked again only when what
 * it shows moves (its days, its scale, its size, its colour, or more lines in); drawn again for anything else, it is
 * laid on as it was: hundreds of lines a frame. `changed()` on what it returns once more lines are in.
 * @param {{ pane: any, colour: () => string, last: number, crowd: () => Crowd | null }} options `colour`: the page's --crowd, resolved; `last`: the last day
 */
function crowdLayer({ pane, colour, last, crowd }) {
  const layer = document.createElement("canvas"), pen = layer.getContext("2d");
  if (!pen) throw new Error("the crowd's layer has no 2D context");
  // (Each line's path, made once in days by the log of its price, where a view's two scales are straight lines: whole,
  // and in chunks of CHUNK weeks, each from a week back so where two meet the line turns as one. With most of its weeks
  // in view a line is laid on by those scales alone, no point walked in script: about half the work of walking them all
  // (a phone without a JIT, all of Bottoms' lines: 8 against 14.5 ms). Whole while that hides fewer weeks than a chunk,
  // else the chunks that cover the view: Firefox paints on the CPU and pays for hidden weeks too (the whole path cost
  // it 12% at three quarters of the span). With fewer in view, a zoom in or a pan's strip, walking only theirs is less:
  // a path costs the same however little shows.)
  const paths = /** @type {Path2D[]} */ ([]), chunks = /** @type {Path2D[][]} */ ([]);
  let stroked = "", steady = 1, pathed = 0;
  return new Custom({
    draw(/** @type {CanvasRenderingContext2D} */ g, /** @type {any} */ { time, scale, x0, x1 }) {
      const all = crowd();
      if (!all) return;
      const { from, weeks, sent } = all;
      const a = Math.max(0, weekOf(Math.floor(time.index(x0))) - from - 1), b = Math.min(weeks - 1, weekOf(Math.ceil(time.index(x1))) - from + 1);
      // (A strip clear of its weeks: nothing of it there.)
      if (b < a) return;
      const day = (/** @type {number} */ w) => Math.min(last, (from + w) * WEEK.days + WEEK.day);
      /** A line's weeks `start` to `end` as a path. */
      const traced = (/** @type {Float32Array} */ values, /** @type {number} */ row, /** @type {number} */ start, /** @type {number} */ end) => {
        const path = new Path2D();
        for (let w = start, down = false; w <= end; w++) {
          const v = values[row + w];
          if (!(v > 0)) down = false;
          else down ? path.lineTo(day(w), Math.log10(v)) : (path.moveTo(day(w), Math.log10(v)), (down = true));
        }
        return path;
      };
      for (; pathed < sent.length; pathed++) for (let values = sent[pathed], row = 0; row < values.length; row += weeks) {
        paths.push(traced(values, row, 0, weeks - 1));
        chunks.push(Array.from({ length: Math.ceil(weeks / CHUNK) }, (_, k) => traced(values, row, Math.max(0, k * CHUNK - 1), Math.min(weeks - 1, (k + 1) * CHUNK))));
      }
      // (A day to its x, a price's log to its y.)
      const over = { a: time.x(1) - time.x(0), d: scale.y(10) - scale.y(1), e: time.x(0), f: scale.y(1) };
      const tone = colour(), now = `${a} ${b} ${over.a} ${over.e} ${over.d} ${over.f} ${g.canvas.width}x${g.canvas.height} ${g.getTransform()} ${pane.height} ${paths.length} ${tone}`;
      if (now !== stroked) {
        stroked = now;
        const [red, green, blue, alpha = 1] = /** @type {number[]} */ (tone.match(/[\d.]+/g)?.map(Number));
        steady = alpha;
        if (layer.width !== g.canvas.width || layer.height !== g.canvas.height) (layer.width = g.canvas.width), (layer.height = g.canvas.height);
        pen.resetTransform(), pen.clearRect(0, 0, layer.width, layer.height), pen.setTransform(g.getTransform());
        (pen.strokeStyle = `rgb(${red} ${green} ${blue})`), (pen.lineWidth = Math.max(1, pane.height / 400)), (pen.lineJoin = "round");
        if (b - a > weeks / 2) {
          const whole = a + weeks - 1 - b < CHUNK, k0 = Math.floor(a / CHUNK), k1 = Math.floor(b / CHUNK);
          for (let n = 0; n < paths.length; n++) {
            const placed = new Path2D();
            if (whole) placed.addPath(paths[n], over);
            else for (let k = k0; k <= k1; k++) placed.addPath(chunks[n][k], over);
            pen.stroke(placed);
          }
        } else {
          const xs = new Float64Array(b - a + 1);
          for (let w = a; w <= b; w++) xs[w - a] = over.a * day(w) + over.e;
          for (const values of sent) for (let row = 0; row < values.length; row += weeks) {
            pen.beginPath();
            for (let w = a, down = false; w <= b; w++) {
              const v = values[row + w];
              if (!(v > 0)) down = false;
              else down ? pen.lineTo(xs[w - a], over.d * Math.log10(v) + over.f) : (pen.moveTo(xs[w - a], over.d * Math.log10(v) + over.f), (down = true));
            }
            pen.stroke();
          }
        }
      }
      g.save(), g.resetTransform(), (g.globalAlpha = steady), g.drawImage(layer, 0, 0), g.restore();
    },
  }, { behind: true });
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** A price as the pages write it: whole dollars from $100, cents under, two digits under $1. */
export const usd = (/** @type {number} */ v) => (v >= 100 ? `$${WHOLE.format(v)}` : v >= 1 ? `$${v.toFixed(2)}` : `$${v.toPrecision(2)}`);
/** A price as the scale writes it: $1k, $10k, $1.2M. */
export const short = (/** @type {number} */ v) => (v >= 1e6 ? `$${+(v / 1e6).toPrecision(3)}M` : v >= 1e3 ? `$${+(v / 1e3).toPrecision(3)}k` : `$${+v.toPrecision(3)}`);
const ten = (/** @type {number} */ v) => { const power = Math.log10(v); return Math.abs(power - Math.round(power)) < 1e-9; };
/**
 * The room a view leaves past its last day, in pixels: enough for the last day's stroke. Not the engine's blank strip
 * (rightBlank, up to 48 px), which keeps room for a live chart's next bars: these pages' days are closed, and today's
 * values are tagged on the axis.
 */
const END = 4;
const GLIDE = 420, DARK = matchMedia("(prefers-color-scheme: dark)");

/** @typedef {{ hovered: number | null, view: string | null, inView: number }} Reading the day under the pointer, if any; the view (a `data-view`, or null, the reader's own); the last day in view */
/**
 * The price as it's drawn everywhere: its closes as a line, and once its candles are read, candles in a view zoomed in
 * (up open in the paper's colour, down filled in ink, both edged in ink), tagged with today's close. `line`: the page's
 * own look of it (Bottoms' paper outline).
 * @param {Float64Array} close @param {{ open: Float64Array, high: Float64Array, low: Float64Array } | null} candles
 * @param {(name: string) => string} tone @param {{ outline?: string }} [line]
 */
export function priceSeries(close, candles, tone, line = {}) {
  const ink = tone("ink"), paper = tone("paper"), look = { color: ink, tag: true, format: short, ...line };
  return candles ? new Candles({ ...candles, close, up: paper, down: ink, upWick: ink, downWick: ink, upBorder: ink, downBorder: ink, ...look }) : new Line({ values: close, ...look });
}

/**
 * A ranking page's hero chart in `box`: the price's closes `close` from the day `shown`, on a log scale quiet in the
 * axis the chart keeps right of the plot, with today's tags, as wide as its widest label or tag, so none sits over the
 * price (its powers of ten where two are in view, else its round numbers, only beside the room the price is fitted to:
 * `look` keeps room over and under it, the page's); every line by week behind (`crowd`); and the views the `[data-view]` buttons in
 * `spans` name: "all", every day shown; any other, the days `span` gives it (its first and last, the last no later than
 * the last day), each across the plot to `END` short of its edge; null once a drag or a zoom leaves a view's days, the
 * reader's own.
 *
 * `drawn` draws the page's own series on `pane`'s right side, the price among them, a tag written `short` on those that
 * end in one, in colours read with `tone` (the
 * page's `--name`, as its scheme resolves it): whenever `drawn()` is called on what this returns, and again in place,
 * the view kept, when the scheme changes or `font` is in. `tell` says the day read, as the pointer and the view move.
 * @param {HTMLElement} box
 * @param {{ close: Float64Array, shown: number, font: string, look: { top: number, bottom: number }, crowd: () => Crowd | null, spans: HTMLElement, span: (view: string) => { from: number, to: number }, drawn: (on: { pane: any, tone: (name: string) => string }) => void, tell: (reading: Reading) => void }} options
 */
export function heroChart(box, { close, shown, font, look, crowd, spans, span, drawn, tell }) {
  const last = close.length - 1, t0 = dateOf(0).getTime() / 1000;
  // (Each colour read once a scheme, from a probe's computed style.)
  const probe = document.body.appendChild(document.createElement("i")), tones = /** @type {Map<string, string>} */ (new Map());
  probe.hidden = true;
  const tone = (/** @type {string} */ name) => {
    let read = tones.get(name);
    if (read === undefined) (probe.style.color = `var(--${name})`), tones.set(name, (read = getComputedStyle(probe).color));
    return read;
  };
  const theme = () => ({ background: tone("paper"), text: tone("soft"), grid: "transparent", font, crosshair: tone("ink"), across: "transparent", badge: tone("ink"), separator: "transparent", active: "transparent" });
  const chart = createChart(box, { theme: theme(), axis: 48, leftAxis: 0, timeHeight: 28, embedded: true, dateFormat: (/** @type {number} */ t) => dated(Math.round((t - t0) / 86400)) });
  // (No words for the pointer's height: the page's key reads the day.)
  const pane = chart.addPane({ scale: { mode: "log", inside: true, ...look }, format: () => "" });
  pane.setFormat(() => "", (/** @type {number[]} */ values) => { const tens = values.filter(ten).length; return values.map((v) => (tens > 1 && !ten(v) ? "" : short(v))); });
  chart.setTimes(Float64Array.from(close, (_, i) => t0 + i * 86400));
  const { time, controller } = chart;
  // (The view holds on the days shown: no day before the first, past the last a quarter of the room at most.)
  (time.first = shown), (time.minDataShare = 1);
  const crowded = pane.add(crowdLayer({ pane, colour: () => tone("crowd"), last, crowd }));

  let view = /** @type {string | null} */ ("all"), hovered = /** @type {number | null} */ (null), goal = /** @type {{ from: number, to: number } | null} */ (null);
  const said = () => { const g = controller.target ?? time, inView = lastIn(close, g.from, g.to); tell({ hovered, view, inView: inView >= shown ? inView : last }); };
  // (As the chart shows days itself, so it holds the view where asked: one it moved would settle off its days, as a drag.)
  const rangeOf = (/** @type {string} */ v) => { const days = v === "all" ? { from: shown, to: last } : span(v); return { from: days.from, to: days.from + ((days.to - days.from) * time.width) / (time.width - END) }; };
  const press = () => { for (const b of spans.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (b).dataset.view === view)); said(); };
  const glide = (/** @type {string} */ v) => { view = v; press(); controller.viewTo((goal = rangeOf(v)), GLIDE); };
  spans.addEventListener("click", (event) => { const v = /** @type {HTMLElement} */ (event.target).closest?.("[data-view]")?.getAttribute("data-view"); if (v) glide(v); });
  chart.onLayout(() => {
    // (No wider than the days shown.)
    (time.minEndShare = (0.75 * (time.width - END)) / time.width), (time.minSpacing = (time.width - END) / (last - shown));
    if (view !== null && !controller.target) controller.viewTo(rangeOf(view), 0);
  });
  // (Over several years the time axis names years only, as Studio's: a lone month between them reads as noise.)
  let yearly = false;
  const yearsOnly = (/** @type {number} */ _time, /** @type {string} */ kind) => (kind === "year" ? null : "");
  chart.onRange((/** @type {number} */ a, /** @type {number} */ b) => {
    if (b - a > 3 * 365.25 !== yearly) (yearly = !yearly), (chart.timeAxis.format = yearly ? yearsOnly : null), chart.invalidate(true);
    // (A drag or a zoom off the view's days, not its own glide: the reader's view.)
    if (view !== null && !(controller.target && controller.target === goal)) {
      const g = rangeOf(view);
      if (Math.abs(g.from - a) * time.spacing >= 1 || Math.abs(g.to - b) * time.spacing >= 1) return void ((view = null), press());
    }
    said();
  });
  chart.onCrosshair((/** @type {number} */ index, /** @type {any} */ _pane, /** @type {number} */ _y, /** @type {boolean} */ input) => {
    if (!input) return;
    const next = index === index ? Math.max(shown, Math.min(last, index)) : null;
    if (next !== hovered) (hovered = next), said();
  });
  chart.onTimeReset(() => glide("all"));
  const draw = () => (drawn({ pane, tone }), chart.fitAxes(), chart.invalidate(true), said());
  // (In place: the chart and its view stay, its colours and words are made again.)
  const paint = () => (tones.clear(), (chart.theme = theme()), draw());
  DARK.addEventListener("change", paint), document.fonts.load(font).then(paint);
  press(), chart.show(last - shown + 1), draw();
  // (Other views: one shown follows its days, or goes back to all of them when its button is gone; all drawn again.)
  const spanned = () => (view !== null && view !== "all" ? glide(spans.querySelector(`[data-view="${view}"]`) ? view : "all") : said(), chart.invalidate(true));
  return { chart, pane, drawn: draw, crowded: () => (crowded.changed(), chart.invalidate(true)), spanned };
}
