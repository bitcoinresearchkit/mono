// @ts-check
// Exposed's two charts. The waterline: all bitcoin since 2009 under the 21 million line, stacked by how its key stands,
// and the edge between exposed and hidden drawn over it, the page's subject. The wakes: what left the coins unmoved
// since before the first halving, one bar a week, 2009's and 2010's drawn inside it.
import { createChart, stack, Custom, Levels, inkOn, rightBlank } from "/modules/bitview-charts/index.js";
import { BANDS, btc, dated, millions, pct } from "./data.js";

/**
 * @typedef {Record<(typeof BANDS)[number] | "ink" | "soft" | "rule" | "deep" | "tide" | "y2009" | "y2010" | "later", string> & { ground: string, font: string }} Look
 *   `ground`, the page's paper as a CSS variable (the chart's box takes it, its canvases it resolved); `deep`, the
 *   water's colour at the foot (it deepens down from `hidden`); the rest resolved
 * @typedef {Awaited<ReturnType<typeof import("./data.js").history>>} History
 * @typedef {Awaited<ReturnType<typeof import("./data.js").movement>>} Movement
 */

const CAP = 21e6;
/** The heading face the page loads (index.html's @font-face), as a canvas font family. */
const SHOULDERS = '"Big Shoulders Display", Inter, sans-serif';
/** The hidden coins, the water: the waterline runs along its top. */
const WATER = BANDS.indexOf("hidden");
/** The two exposed bands, each named inside itself where the name has the most room, its shorter names tried when the
 * whole one won't fit (the water is named by the bracket alone). Foot to top: the lower band has less room, so it picks
 * first. */
const GROUPS = [
  { names: ["Key shown by a spend", "Shown by a spend"], band: BANDS.indexOf("spent") },
  { names: ["Key in the output", "Key in output"], band: BANDS.indexOf("output") },
];

/** @param {Look} look */
const themeOf = (look) => ({ background: look.ground, text: look.soft, grid: "transparent", font: look.font, crosshair: look.soft, across: "transparent", badge: look.ink, separator: "transparent", active: look.p2pk });

/**
 * @param {HTMLElement} box
 * @param {History} h
 * @param {Look} look
 * @param {(day: number | null) => void} read told the day pointed at, null when none
 */
export function waterline(box, h, look, read) {
  const n = h.date.length, last = n - 1;
  const chart = createChart(box, { theme: themeOf(look), axis: 0, leftAxis: 0, timeHeight: 22, embedded: true, dateFormat: (t) => dated(new Date(t * 1000).toISOString()) });
  chart.setTimes(Float64Array.from(h.date, (iso) => Date.parse(iso) / 1000));
  chart.time.minDataShare = 1;
  const pane = chart.addPane({ scale: { mode: "linear", top: 0, bottom: 0 }, format: () => "" });
  pane.setRange(0, CAP);
  const { tops, feet } = stack(BANDS.map((b) => h.bands[b]));
  const ground = chart.theme.background;
  // Every 5 million, faint, so the stack reads in bitcoin; named at the left, where the first years leave room.
  // (Not 20M: the 21 million rule sits just above it.)
  const GRID = [5e6, 10e6, 15e6];
  pane.add(new Levels({ lines: GRID.map((value) => ({ value, color: look.rule, width: 1 })) }));
  BANDS.forEach((b, k) => pane.addBand({ lower: feet[k], upper: tops[k], color: look[b], ...(k === WATER && { fade: look.deep }) }));
  pane.addLine({ values: tops[BANDS.length - 1], color: look.soft, marker: 0 });
  pane.addLine({ values: tops[WATER], color: look.ink, marker: 4 });

  const inks = BANDS.map((b) => inkOn(look[b]));
  // The high-water mark: the most coins ever hidden, and how far the water has fallen from it since.
  const water = tops[WATER];
  let high = 0;
  for (let i = 1; i < n; i++) if (water[i] > water[high]) high = i;
  pane.add(new Custom({
    draw(g, { time, scale, x0, x1 }) {
      const left = Math.max(x0, time.x(0)), right = Math.min(x1, time.x(last));
      // Light just under the surface: the waterline stroked faint at ten widths, so it fades smoothly with depth, kept to
      // the water below it.
      const from = Math.max(0, Math.floor(time.index(x0))), to = Math.min(last, Math.ceil(time.index(x1)));
      const surface = new Path2D();
      for (let i = from; i <= to; i++) surface.lineTo(time.x(i), scale.y(water[i]));
      const below = new Path2D(surface);
      below.lineTo(time.x(to), scale.y(0)), below.lineTo(time.x(from), scale.y(0)), below.closePath();
      g.save(), g.clip(below), (g.strokeStyle = look.tide), (g.lineJoin = "round");
      g.globalAlpha = 0.035;
      for (let width = 4; width <= 40; width += 4) (g.lineWidth = width), g.stroke(surface);
      g.restore();
      g.textBaseline = "middle", g.textAlign = "left", g.font = look.font, g.fillStyle = look.soft;
      /** Boxes already written on, which no later words may cover. @type {{ x0: number, x1: number, y0: number, y1: number }[]} */
      const taken = [];
      const free = (/** @type {{ x0: number, x1: number, y0: number, y1: number }} */ b) => taken.every((t) => b.x1 < t.x0 || b.x0 > t.x1 || b.y1 < t.y0 || b.y0 > t.y1);
      for (const v of GRID) {
        const words = `${v / 1e6}M`, y = scale.y(v) - 7;
        g.fillText(words, x0 + 2, y);
        taken.push({ x0, x1: x0 + 4 + g.measureText(words).width, y0: y - 8, y1: y + 8 });
      }
      if (high < last && water[high] - water[last] > 0) {
        // The high-water mark, its words over the dash, on two lines where one won't fit.
        const hy = Math.round(scale.y(water[high])) + 0.5, hx = Math.max(x0, time.x(high)), ex = Math.min(x1, time.x(last));
        (g.strokeStyle = inks[WATER + 1]), (g.lineWidth = 1), g.setLineDash([3, 3]), g.beginPath(), g.moveTo(hx, hy), g.lineTo(ex, hy), g.stroke(), g.setLineDash([]);
        const when = new Date(`${h.date[high]}T00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
        const said = `${millions(water[high] - water[last])} BTC surfaced since`, size = 12;
        (g.font = `600 ${size}px Inter, sans-serif`), (g.textAlign = "right"), (g.textBaseline = "alphabetic"), (g.fillStyle = inks[WATER + 1]);
        const one = `High water, ${when}: ${said}`, lines = g.measureText(one).width < ex - x0 - 18 ? [one] : [`High water, ${when}`, said];
        lines.forEach((line, k) => g.fillText(line, ex - 14, hy - 7 - (lines.length - 1 - k) * (size + 3)));
        const wide = Math.max(...lines.map((line) => g.measureText(line).width));
        taken.push({ x0: ex - 18 - wide, x1: ex, y0: hy - 7 - size - (lines.length - 1) * (size + 3) - 2, y1: hy });
      }
      // Each band named where its name's box fits inside the band across the name's whole width, with the most room; on a
      // narrow chart, where the bands slope too steeply, the rest in a small key in the empty sky at the top left.
      g.textAlign = "center", g.textBaseline = "middle";
      const at = (/** @type {number} */ x) => Math.max(0, Math.min(last, Math.round(time.index(x))));
      const edges = (/** @type {number} */ x, /** @type {number} */ band) => {
        const i = at(x);
        return { lo: scale.y(band ? tops[band - 1][i] : 0), hi: scale.y(tops[band][i]) };
      };
      const unnamed = GROUPS.filter(({ names, band }) => !names.flatMap((name) => [13, 11].map((size) => ({ name, size }))).some(({ name, size }) => place(name, band, size)));
      g.textAlign = "left";
      unnamed.toSorted((a, b) => b.band - a.band).forEach(({ names, band }, k) => {
        g.font = "600 12px Inter, sans-serif";
        const y = scale.y(CAP) + 10 + k * 20, x = left + 2, w = 15 + g.measureText(names[0]).width;
        // (Only where the words clear the stack.)
        for (let px = x; px <= x + w; px += 4) if (scale.y(tops[BANDS.length - 1][at(px)]) < y + 10) return;
        (g.fillStyle = look[BANDS[band]]), g.fillRect(x, y - 4.5, 9, 9);
        (g.fillStyle = look.ink), g.fillText(names[0], x + 15, y);
      });
      /** Names a band at `size` px where it fits, if anywhere. @param {string} name @param {number} band @param {number} size */
      function place(name, band, size) {
        g.font = `600 ${size}px Inter, sans-serif`;
        const half = g.measureText(name).width / 2 + 4, h = size / 2 + 2;
        let best = 0, at = -1, atY = 0;
        for (let x = left + half; x <= right - half; x += 4) {
          // (The band's height common to every column under the name.)
          let lo = Infinity, hi = -Infinity;
          for (let dx = -half; dx <= half; dx += 4) {
            const e = edges(x + dx, band);
            (lo = Math.min(lo, e.lo)), (hi = Math.max(hi, e.hi));
          }
          const room = (lo - hi) / 2 - h, y = (lo + hi) / 2;
          if (room > best && free({ x0: x - half, x1: x + half, y0: y - h, y1: y + h })) (best = room), (at = x), (atY = y);
        }
        if (at < 0) return false;
        (g.fillStyle = inks[band]), g.fillText(name, at, atY);
        taken.push({ x0: at - half, x1: at + half, y0: atY - h, y1: atY + h });
        return true;
      }
      // Today's end of the waterline, ringed in the paper, and in the room after it what stands above and below it:
      // each side's word and share, the hero's number on the chart.
      const x = time.x(last), y = scale.y(tops[WATER][last]), top = scale.y(tops[BANDS.length - 1][last]), foot = scale.y(0);
      (g.fillStyle = look.ink), (g.strokeStyle = ground), (g.lineWidth = 2), g.beginPath(), g.arc(x, y, 3.5, 0, 6.2832), g.stroke(), g.fill();
      const bx = Math.round(x + 7) + 0.5;
      (g.strokeStyle = look.ink), (g.lineWidth = 1), g.beginPath();
      g.moveTo(bx - 4, top), g.lineTo(bx, top), g.lineTo(bx, y - 6), g.moveTo(bx, y + 6), g.lineTo(bx, foot), g.lineTo(bx - 4, foot), g.stroke();
      (g.font = `800 15px ${SHOULDERS}`), (g.textAlign = "left"), (g.fillStyle = look.ink);
      const exposed = (tops[BANDS.length - 1][last] - water[last]) / h.circulating[last];
      for (const [word, share, mid, ink] of [["EXPOSED", exposed, (top + y) / 2, look.ink], ["HIDDEN", 1 - exposed, (y + foot) / 2, look.tide]]) {
        (g.font = `800 15px ${SHOULDERS}`), (g.fillStyle = ink), g.fillText(word, bx + 6, mid - 8);
        (g.font = "600 13px Inter, sans-serif"), g.fillText(`${pct.format(share * 100)}%`, bx + 6, mid + 9);
      }
    },
  }));

  chart.onCrosshair((index, _pane, _y, input) => input && read(index === index ? Math.max(0, Math.min(last, Math.round(index))) : null));
  // (After today, room for the bracket and its words: 72 px with the chart's own blank.)
  chart.time.reserve = (width) => Math.max(0, 72 - rightBlank(width));
  const today = Date.parse(h.date[last]) / 1000;
  chart.timeAxis.format = (t) => (t > today ? "" : null);
  chart.show(n);
  return chart;
}

/**
 * @param {HTMLElement} box
 * @param {Movement} m
 * @param {Look} look
 * @param {(day: number | null) => void} read told the day pointed at, null when none
 */
export function wakes(box, m, look, read) {
  const { date, ages } = m.weeks, n = date.length, [y2009, y2010, epoch] = ages.map((a) => a.moved);
  const chart = createChart(box, { theme: themeOf(look), axis: 0, leftAxis: 0, timeHeight: 22, embedded: true, dateFormat: (t) => dated(new Date(t * 1000).toISOString()) });
  chart.setTimes(Float64Array.from(date, (iso) => Date.parse(iso) / 1000));
  chart.time.minDataShare = 1;
  const pane = chart.addPane({ scale: { mode: "linear", top: 0.12, bottom: 0 }, format: () => "" });
  // (Stacked by drawing each from the foot over the one before: the whole first epoch, then 2009 and 2010, then 2009;
  // both years are inside the epoch.)
  pane.addBars({ values: epoch, color: look.later, radius: 0 });
  pane.addBars({ values: Float64Array.from(y2009, (v, i) => v + y2010[i]), color: look.y2010, radius: 0 });
  pane.addBars({ values: y2009, color: look.y2009, radius: 0 });
  pane.add(new Custom({
    draw(g, { scale, x0, x1 }) {
      // Two or three faint lines at round amounts of the range in view, named at the left.
      const raw = scale.hi / 3, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((f) => f * power).find((v) => v >= raw) ?? raw;
      (g.font = look.font), (g.textAlign = "left"), (g.textBaseline = "alphabetic"), (g.fillStyle = look.soft), (g.strokeStyle = look.rule), (g.lineWidth = 1);
      for (let v = step; v < scale.hi; v += step) {
        const y = Math.round(scale.y(v)) + 0.5;
        g.beginPath(), g.moveTo(x0, y), g.lineTo(x1, y), g.stroke();
        g.fillText(`${btc.format(v)} BTC`, x0 + 2, y - 4);
      }
    },
  }));
  chart.onCrosshair((index, _pane, _y, input) => input && read(index === index ? Math.max(0, Math.min(n - 1, Math.round(index))) : null));
  chart.show(52);
  return chart;
}
