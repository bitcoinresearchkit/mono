// @ts-check
// The Miners pages' line charts, drawn by the site's chart library. Both lie far down the page, so the library is read
// only as a chart nears the screen, its room held from the start so nothing under it moves.
import { dayDate } from "./data.js";
import { fullDate, monthYear, pct } from "./kit.js";

const DARK = matchMedia("(prefers-color-scheme: dark)");
/** A span longer than this (in days) names years only on the time axis: a lone month between years reads as noise. */
const YEARLY = 3 * 365.25;
/** The fewest days a view shows. */
const SEASON = 90;
/** A note's line height (two notes' words a line apart read as one sentence), and its first baseline from the plot's top. */
const NOTE = 18, FIRST = 11;

/** A share as the charts write it: a value as the page writes shares, a tick (given the step between ticks) to the step's last digit. */
export const share = (/** @type {number} */ v, /** @type {number | undefined} */ step) => pct(v, step === undefined ? undefined : step < 0.0099 ? 1 : 0);

/**
 * @param {HTMLElement} host
 * @param {{ start: number, series: { name: string, tone: string, values: (number | null)[] }[], max: number, format: (v: number, step?: number) => string,
 *   height: number, rule?: number, notes?: { day: number, text: string }[], area?: boolean }} o `start`, the first value's day; `values`, null on a
 *   day with none, a gap; `tone`, the page's colour (`--tone`) a series is drawn in; the last on top
 */
export function lineChart(host, o) {
  host.classList.add("chart"), host.style.setProperty("--rows", String(o.series.length)), host.style.setProperty("--plot", `${o.height}px`);
  host.role = "img";
  host.ariaLabel = `${o.series.map((s) => s.name).join(" and ")}, ${monthYear(dayDate(o.start))} to today`;
  new IntersectionObserver(([entry], watch) => entry.isIntersecting && (watch.disconnect(), import("/modules/bitview-charts/index.js").then((library) => draw(host, o, library)).catch(console.error)), { rootMargin: "600px" }).observe(host);
}

/** @param {HTMLElement} host @param {Parameters<typeof lineChart>[1]} o @param {typeof import("/modules/bitview-charts/index.js")} library */
function draw(host, o, { createChart, Band, Custom, Levels, Line }) {
  const box = host.appendChild(document.createElement("div"));
  box.style.height = `${o.height}px`;
  // (Colours read inside the chart's box, where a card's tile colours apply; `light-dark()` resolved for the canvases.)
  const probe = host.appendChild(document.createElement("i"));
  probe.hidden = true;
  const tone = (/** @type {string} */ css) => ((probe.style.color = css), getComputedStyle(probe).color);
  const font = `500 11px ${getComputedStyle(host).getPropertyValue("--mono")}`;
  const theme = () => ({ background: tone("var(--ground)"), text: tone("var(--soft)"), grid: tone("var(--line)"), font, crosshair: tone("var(--soft)"), across: "transparent", badge: tone("var(--ink)"), separator: "transparent", active: tone("var(--shared)") });
  const t0 = dayDate(o.start).getTime() / 1000, n = o.series[0].values.length;
  const chart = createChart(box, { theme: theme(), timeHeight: 24, embedded: true, dateFormat: (t) => fullDate(new Date(t * 1000)) });
  chart.setTimes(Float64Array.from({ length: n }, (_, i) => t0 + i * 86400));
  // (The view holds on the days drawn, none before the first or after the last, and on a season at least: each day is
  // a 30 days' share, which a closer look only blurs.)
  chart.time.minDataShare = 1;
  chart.onLayout(() => ((chart.time.minEndShare = chart.time.dataWidth / chart.time.width), (chart.time.maxSpacing = chart.time.width / SEASON)));
  const yearsOnly = (/** @type {number} */ _t, /** @type {string} */ kind) => (kind === "year" ? null : "");
  let yearly = false;
  chart.onRange((/** @type {number} */ a, /** @type {number} */ b) => {
    if (b - a > YEARLY !== yearly) (yearly = !yearly), (chart.timeAxis.format = yearly ? yearsOnly : null), chart.invalidate(true);
  });
  // (The library hands a tick's step to every value it writes; a reading keeps the page's own precision without it.)
  const value = (/** @type {number} */ v) => o.format(v), pane = chart.addPane({ format: value });
  pane.setFormat(value, (values) => values.map((v) => o.format(v, values.length > 1 ? values[1] - values[0] : undefined)));
  const rule = o.rule == null ? null : pane.add(new Levels({ format: value }));
  // (Every series fitted to 0 to `max` whatever is in view: one scale as the view moves, and a fitted one, which a drag
  // never slides up or down as it does a range set by hand.)
  const held = (/** @type {number} */ _a, /** @type {number} */ _b, /** @type {boolean} */ _positive, /** @type {Float64Array} */ out) => ((out[0] = Math.min(out[0], 0)), (out[1] = Math.max(out[1], o.max)));
  const drawn = o.series.map((s) => {
    const values = Float64Array.from(s.values, (v) => v ?? NaN), area = o.area ? pane.add(new Band({ upper: values })) : null, line = pane.add(new Line({ values }));
    for (const series of [area, line]) if (series) series.fit = held;
    return { s, values, area, line };
  });
  const legend = pane.setLegend();
  host.prepend(legend.element);
  // (Each note on a line of its own, so two never share one however narrow the plot, the latest on top: an earlier
  // note's leader stops under the words of the later ones, which reach left from their dates. Its leader down to the
  // highest line that day. Over the plot, whole each frame: a few words, placed by where the date is in view. Each
  // note's highest value is found once, its words' width once a paint, not each frame.)
  const notes = (o.notes ?? []).map((note, k, all) => {
    const i = note.day - o.start;
    return { text: note.text, i, top: Math.max(...drawn.map((d) => d.values[i]).filter((v) => !Number.isNaN(v))), base: FIRST + (all.length - 1 - k) * NOTE, width: 0 };
  });
  const ruler = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(1, 1).getContext("2d"));
  if (notes.length) pane.add(new Custom({
    draw(g, { time, scale, x0, x1 }) {
      (g.font = font), (g.fillStyle = g.strokeStyle = chart.theme.text), (g.lineWidth = 1), g.setLineDash([2, 2]);
      for (const note of notes) {
        const x = Math.round(time.x(note.i)) + 0.5;
        if (x < x0 || x > x1 || !Number.isFinite(note.top)) continue;
        const right = x + 5 + note.width > x1;
        g.beginPath(), g.moveTo(x, scale.y(note.top) - 4), g.lineTo(x, note.base - 9), g.stroke();
        (g.textAlign = right ? "end" : "start"), g.fillText(note.text, x + (right ? -5 : 5), note.base);
      }
      g.setLineDash([]);
    },
  }, { over: true }));

  const paint = () => {
    chart.theme = theme();
    ruler.font = font;
    for (const note of notes) note.width = ruler.measureText(note.text).width;
    for (const { s, area, line } of drawn) {
      line.setStyle({ color: tone(`var(--${s.tone})`) });
      area?.set({ color: tone(`color-mix(in srgb, var(--${s.tone}) 22%, transparent)`), fade: tone(`color-mix(in srgb, var(--${s.tone}) 2%, transparent)`) });
    }
    rule?.set({ lines: [{ value: /** @type {number} */ (o.rule), color: tone("var(--ink)"), width: 1, dash: [2, 3], tag: true }] });
    legend.set(drawn.map(({ s, line }) => ({ id: s.name, series: [line], label: s.name })));
    chart.fitAxes(), chart.invalidate(true);
  };
  DARK.addEventListener("change", paint), document.fonts.load(font).then(paint).catch(console.error);
  // (A double-click on the dates brings every day back into view.)
  chart.onTimeReset(() => chart.controller.viewTo(chart.time.shown(n), 300));
  paint(), chart.show(n);
}
