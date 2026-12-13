// @ts-check
// The blog's pages, as scripts/blog.mjs writes them: the post is in the HTML; this draws its charts and keeps its
// "since written" lines true. A figure.chart is a live chart of served series; a <data value-of> after it (or before
// every chart, as a lead's figure over its chart: the first) is a served value as written (checked by blog.mjs), tied to
// that chart when it draws its series: a dot there at rest, its value there while pointed at or held.
import { BitviewClientBase } from "/modules/bitview-client/core.js";
import { createChart, Marks } from "/modules/bitview-charts/index.js";
import { LINES, dated, format, parseValueOf, sinceNow, written } from "/blog/format.js";

// (Chart text in the body face, Literata at its text size.)
const FONT = `500 12px Literata, Georgia, serif`;
const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const cache = new Map();
/**
 * A served series by an index from a start (a position or a day), once each.
 * @param {string} id @param {string} index @param {number | string} start @returns {Promise<{ start: number, data: any[] }>}
 */
const served = (id, index, start) => {
  const path = `/api/series/${id}/${index}?start=${start}`;
  return cache.get(path) ?? cache.set(path, client.getJson(path).catch((/** @type {Error} */ error) => Promise.reject(new Error(`${path}: ${error.message}`)))).get(path);
};

/**
 * Series on the timestamp series' timeline at an index (by day unless said: then from the first day, else from a day),
 * NaN where a series has none, each point's day beside it. A series starts on its first point not zero: the days before
 * it held nothing because what it counts didn't exist yet (SegWit before activation), and a line at 0 there would draw
 * a fact that isn't one.
 * @param {string[]} ids @param {string} [index] @param {string} [from]
 */
async function days(ids, index = "day1", from = "") {
  const start = index === "day1" || !from ? 0 : from;
  const [time, ...got] = await Promise.all(["timestamp", ...ids].map((id) => served(id, index, start)));
  const n = time.data.length, cols = /** @type {Record<string, Float64Array>} */ ({});
  ids.forEach((id, k) => {
    const col = (cols[id] = Float64Array.from({ length: n }, (_, i) => got[k].data[i + time.start - got[k].start] ?? NaN));
    for (let i = 0; i < n && !col[i]; i++) col[i] = NaN;
  });
  const times = Float64Array.from(time.data);
  return { dates: Array.from(times, (t) => new Date(t * 1000).toISOString().slice(0, 10)), times, cols };
}

/** A page colour as a canvas needs it. @param {string} name @param {Element} [el] */
function color(name, el = document.body) {
  const probe = el.appendChild(document.createElement("i"));
  probe.style.color = `var(${name})`;
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** "Dec 12" from "2026-12-12", kept on one line. @param {string} date */
const day1 = (date) => dated(Date.parse(`${date}T00:00:00Z`)).replace(" ", "\u00a0");

/** @type {Map<number, string>} */
const axisDays = new Map();
/**
 * A chart's time axis: days in the prose's words, "Nov 19"; months and years the library's, "Dec", "2025". Each day
 * written once (the axis asks again each frame). @param {number} t @param {string} kind @param {string} unit
 */
function axisDay(t, kind, unit) {
  if (unit !== "day") return null;
  let words = axisDays.get(t);
  if (words === undefined) axisDays.set(t, (words = dated(t * 1000, kind === "year")));
  return words;
}

/** An axis label: 3B, 3M, 2.5M, 400k, 35%, 1.25. @param {number} v @param {string} fmt */
const axis = (v, fmt) => fmt === "pct" ? `${+v.toFixed(1)}%` : fmt === "ratio" ? `${+v.toFixed(2)}` : Math.abs(v) >= 1e9 ? `${+(v / 1e9).toFixed(2)}B` : Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : `${v}`;
/** How far a chart's note sits above the line, its leader's length at least. */
const LEAD = 16;
/** The air over a chart's highest point, so its caption sits on its plot. */
const HEAD = 12;
const redraws = /** @type {(() => void)[]} */ ([]);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => redraws.forEach((d) => d()));
let wide = innerWidth;
addEventListener("resize", () => innerWidth !== wide && ((wide = innerWidth), redraws.forEach((d) => d())));

/**
 * A chart's look. `scale`: the value scale's own look. `until`: the last day drawn, its values as the post writes them
 * where it writes one (a dated panel shows the post as written, its end tag the same as its title).
 * @typedef {{ until?: string, scale?: import("/modules/bitview-charts/scale.js").Look }} Look
 */

/**
 * Every figure.chart in `root` drawn, every <data> after it (up to the next) of its series tied to it; those before
 * every chart, to the first.
 * @param {Element} root @param {Look} look
 */
async function charts(root, look) {
  await document.fonts.load(FONT);
  const figures = /** @type {HTMLElement[]} */ ([...root.querySelectorAll("figure.chart")]);
  // (A number belongs to the chart before it in the text, when that chart draws its series; a lead's figure, over its
  // chart, to the first.)
  const numbers = new Map(figures.map((f) => [f, /** @type {HTMLElement[]} */ ([])]));
  let current = figures[0] ?? null;
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("figure.chart, data[value-of]"))) {
    if (el.matches("figure.chart")) current = el;
    else if (current && !current.contains(el)) {
      // (A median isn't a point on its line.)
      const { id, span } = parseValueOf(el.getAttribute("value-of") ?? "");
      if (!span && current.dataset.series?.split(" ").includes(id)) numbers.get(current)?.push(el);
    }
  }
  await Promise.all(figures.map((f) => draw(f, numbers.get(f) ?? [], look)));
  return figures;
}

/**
 * A page's drawing, said on its root (data-drawing, from its markup): cleared once all of it is drawn, else the reason
 * it failed, which each chart left empty says too, and thrown on.
 * @param {Promise<unknown>} work
 */
async function drawing(work) {
  const root = document.documentElement;
  try {
    await work;
    delete root.dataset.drawing;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    root.dataset.drawing = `failed: ${reason}`;
    for (const plot of document.querySelectorAll(".plot:empty")) (plot.textContent = `This chart didn't load (${reason}).`), plot.classList.add("failed");
    throw error;
  }
}

/** @param {HTMLElement} figure @param {HTMLElement[]} numbers @param {Look} look */
async function draw(figure, numbers, look) {
  const ids = (figure.dataset.series ?? "").split(" "), box = /** @type {HTMLElement} */ (figure.querySelector(".plot"));
  const { dates, times, cols } = await days(ids, figure.dataset.index, figure.dataset.from);
  const from = Date.parse(figure.dataset.from ?? "") / 1000, first = Math.max(0, times.findIndex((t) => t >= from)), fmtName = figure.dataset.format ?? "", fmt = format(fmtName);
  const end = look.until ? dates.indexOf(look.until) + 1 : times.length, n = end - first;
  if (!end) throw new Error(`${figure.dataset.series}: no day ${look.until} to end on`);
  const series = ids.map((id) => {
    const v = cols[id].slice(first, end), as = look.until && [...figure.querySelectorAll("data[value-of]"), ...numbers].find((el) => el.getAttribute("value-of") === `${id}@${look.until}`);
    if (as) v[n - 1] = written(as.textContent ?? "");
    return v;
  });
  // (Each number: its series' line and its day, or both days of a change, of the days this chart draws.)
  const points = numbers.map((el) => {
    const { id, from, to } = parseValueOf(el.getAttribute("value-of") ?? "");
    return { el, k: ids.indexOf(id), at: [from, to].flatMap((d) => (d === null || !dates.includes(d) ? [] : [dates.indexOf(d) - first])).filter((at) => at >= 0 && at < n) };
  }).filter((p) => p.at.length);
  const names = (figure.dataset.names ?? "").split("|").filter(Boolean);
  // (The number on the chart: the one a mouse is over or the keyboard is on, else the one a click or tap holds.)
  let aimed = -1, held = -1, shown = -1;
  /** @type {ReturnType<typeof createChart> | undefined} */
  let c;
  /** @type {Marks[]} */
  let marks = [];
  /** @type {any[]} */
  let lines = [];
  const noted = figure.dataset.note ? dates.indexOf(figure.dataset.noteDay ?? "") - first : -1;
  // (A note's dot, at the post's point on the line blog.mjs found it on: where its figure reads, else its first.)
  const posted = figure.dataset.posted ? times.indexOf(Date.parse(figure.dataset.posted) / 1000) - first : -1, postedLine = Number(figure.dataset.postedLine);
  if (figure.dataset.posted && !Number.isInteger(postedLine)) throw new Error(`a note's chart has data-posted but no data-posted-line: run bun scripts/blog.mjs`);
  const postedDot = (/** @type {number} */ k) => (k !== postedLine || posted < 0 || posted >= n ? [] : [{ at: posted, position: /** @type {const} */ ("on"), color: color(LINES[k].line, box), size: 0.85, priority: 0 }]);
  // (Each line's last value is its tag on the axis, off the line, unit dropped as the axis drops it; the shown number gets a bigger dot with its value.)
  const place = () => marks.forEach((m, k) => m.set([...postedDot(k), ...points.flatMap((p, j) => p.k !== k ? [] : p.at.map((at) => ({ at, position: /** @type {const} */ ("on"), color: color(LINES[k].line, box), size: j === shown ? 1.3 : 0.85, text: j === shown ? p.el.textContent ?? "" : undefined, priority: j === shown ? 2 : 0 })))]));
  const show = () => {
    shown = aimed >= 0 ? aimed : held;
    place(), c?.setCrosshair(shown >= 0 ? points[shown].at.at(-1) ?? 0 : NaN), figure.classList.toggle("pointed", shown >= 0);
    points.forEach((p, j) => (p.el.classList.toggle("on", j === shown), (p.el.ariaPressed = String(j === held))));
  };
  /** A click, tap, Enter or Space on a number, or a press on its dot: holds it, or lets it go when it is the one held. The
   * press ends the aim, so letting go shows at once, not only when the mouse leaves. @param {number} j */
  const press = (j) => ((aimed = -1), (held = held === j ? -1 : j), show());
  const release = () => ((held = -1), show());
  const redraw = () => {
    c?.destroy(), box.replaceChildren();
    const text = color("--soft", box), ink = color("--ink", box);
    c = createChart(box, {
      theme: { background: color("--ground", box), text, grid: color("--rule", box), font: FONT, crosshair: text, across: text, cased: true, badge: ink, separator: "transparent", active: ink },
      embedded: true, ahead: false, dateFormat: (t) => dated(t * 1000, true),
    });
    c.timeAxis.format = axisDay;
    c.setTimes(times.subarray(first, end));
    // (About four gridlines whatever the plot's height: the chart desks' light grid.)
    const height = box.clientHeight - c.timeHeight, pane = c.addPane({ scale: { mode: "linear", top: HEAD / height, bottom: 0.08, inside: true, every: Math.max(28, box.clientHeight / 7), ...look.scale }, format: (v) => axis(v, fmtName) });
    lines = [];
    marks = ids.map((id, k) => {
      const line = pane.addLine({ values: series[k], color: color(LINES[k].line, box), width: 2, tag: true, format: (v) => fmt(v).replace(/\s?BTC$/, "") });
      lines.push(line);
      const m = new Marks({ series: line, room: true });
      pane.add(m);
      return m;
    });
    c.setRange(0, n - 1);
    show();
    if (noted >= 0) {
      const from = dates.indexOf(figure.dataset.noteFrom ?? "") - first;
      const words = box.appendChild(document.createElement("p"));
      words.className = "note", words.textContent = figure.dataset.note ?? "", (words.style.visibility = "hidden");
      // (Placed once drawn, where the scale has fitted, and at each drawn move (hidden till then, so it never jumps from the corner): ending at its day, clear above the line
      // wherever the line runs under its words, its leader down to the line where the change starts.)
      const chart = c, values = series[0], at = () => {
        const right = chart.time.x(noted), left = right - words.offsetWidth;
        let top = Infinity;
        for (let i = noted; i >= 0 && chart.time.x(i) >= left; i--) if (Number.isFinite(values[i])) top = Math.min(top, chart.y(lines[0], values[i]));
        // (Before the scale has fitted the line is far off the plot: wait for the draw that follows.)
        if (!(top >= 0 && top <= height)) return;
        const bottom = top - LEAD;
        // (A line that runs up under the words raises the plot's head by what the words lack, once drawn again; it settles in a pass or two.)
        const lack = words.offsetHeight - bottom;
        if (lack > 0) return void (pane.setScale("right", { top: (pane.scale.top * height + lack + 2) / height }), chart.invalidate(true));
        const start = from >= 0 && Number.isFinite(values[from]) ? chart.y(lines[0], values[from]) : top;
        (words.style.left = `${right}px`), (words.style.top = `${bottom - words.offsetHeight}px`), (words.style.visibility = "");
        words.style.setProperty("--leader", `${Math.max(0, start - bottom - 4)}px`), words.style.setProperty("--leader-x", `${right - (from >= 0 ? chart.time.x(from) : right)}px`);
      };
      chart.onRange(at), chart.onLayout(at);
    }
    if (names.length) named(c, pane, box, lines, series, n, names);
    // (A press on a dot, within a fingertip of it, holds or lets go of its number as pressing the number does; elsewhere it lets go.)
    c.onClick((_i, _pane, _series, y, x) => {
      let near = -1, best = 22;
      points.forEach((p, j) => p.at.forEach((at) => {
        const d = Math.hypot(/** @type {any} */ (c).time.x(at) - x, c?.y(lines[p.k], series[p.k][at]) - y);
        if (d < best) (best = d), (near = j);
      }));
      if (near >= 0) press(near);
      else release();
    });
  };
  redraws.push(redraw), redraw();
  points.forEach((p, j) => {
    const el = p.el;
    el.classList.add("n"), el.style.setProperty("--c", `var(${LINES[p.k].line})`);
    el.tabIndex = 0, el.setAttribute("role", "button"), el.setAttribute("aria-label", `${el.textContent}: show on the chart`);
    // (A mouse shows it while over the number, the keyboard while focused; a click or tap holds it till the same number, another or the chart away from a dot is pressed.)
    el.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && ((aimed = j), show()));
    el.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && aimed === j && ((aimed = -1), show()));
    el.addEventListener("focus", () => el.matches(":focus-visible") && ((aimed = j), show()));
    el.addEventListener("blur", () => aimed === j && ((aimed = -1), show()));
    el.addEventListener("click", () => press(j));
    el.addEventListener("keydown", (e) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(), press(j);
    });
  });
}

/**
 * Each line named at the right end of its line in view, in its colour, above or under it (a step or three further out
 * first), moved left till it crosses no line, no gridline, no other name and not the chart's note (the FT's and the
 * Economist's direct labels), so no colour needs a key.
 * Found again at each drawn move; a name keeps its place while that's still clear. With no clear spot, in a move it
 * keeps its place riding with its line (so a drag never blinks it); on a new layout, or with no room left there, it
 * takes the first spot that crosses only gridlines, else goes over its line's last point in view. A place that's no clear spot is held inside the
 * plot and moved up or down the least it takes to keep APART pixels from every other name and the note: the plot is
 * 190px tall at least, room for two names and the note one over another. A name not beside its line has a leader from
 * it to its line's last point in view. A name is hidden while its line has no point in view, or while no height in the
 * plot keeps it APART from the names placed before it and the note.
 * @param {ReturnType<typeof createChart>} chart @param {any} pane @param {HTMLElement} box @param {any[]} lines @param {Float64Array[]} series
 * @param {number} n @param {string[]} names one a line, in the lines' order
 */
function named(chart, pane, box, lines, series, n, names) {
  const GAP = 5, STEP = 4, CLEAR = 2, OUT = 3, REACH = GAP + OUT * STEP + 1, APART = 4, ticks = new Float64Array(64);
  // (A name's leader, drawn while it isn't beside its line; first, so it passes under the names and the note.)
  const svg = box.insertBefore(document.createElementNS("http://www.w3.org/2000/svg", "svg"), box.querySelector(".note"));
  svg.classList.add("leaders"), svg.setAttribute("aria-hidden", "true");
  const leaders = names.map((_, k) => {
    const line = svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "line"));
    line.style.setProperty("--c", `var(${LINES[k].name})`);
    return line;
  });
  const words = names.map((text, k) => {
    const p = box.appendChild(document.createElement("p"));
    (p.className = "name"), (p.textContent = text), (p.style.visibility = "hidden");
    p.style.setProperty("--c", `var(${LINES[k].name})`);
    return p;
  });
  /** Each name's place as last found, as a point on its line (one with a value) and its offset from it; null, none. */
  const anchors = /** @type {({ i: number, dx: number, dy: number } | null)[]} */ (words.map(() => null));
  /** Each name's size, measured at each layout (a move doesn't change it). */
  let sizes = /** @type {[number, number][]} */ ([]);
  /** Each line's highest and lowest point in each pixel column, kept while the plot's width holds. */
  let cols = /** @type {{ lo: Float64Array, hi: Float64Array }[]} */ ([]);
  /** @param {boolean} laid whether the chart was laid out anew (a resize), not moved */
  const place = (laid) => {
    const time = chart.time, foot = box.clientHeight - chart.timeHeight;
    // (To the line's end or the plot's, whichever is nearer, from the points in view.)
    const width = Math.max(0, Math.floor(Math.min(time.width, time.x(n - 1) + 1))), from = Math.max(0, Math.floor(time.from)), to = Math.min(n - 1, Math.ceil(time.to));
    if (cols[0]?.lo.length !== width) cols = lines.map(() => ({ lo: new Float64Array(width), hi: new Float64Array(width) }));
    if (laid || !sizes.length) sizes = words.map((p) => [p.offsetWidth, p.offsetHeight]);
    /** Each line's last point in view; -1, none. */
    const last = lines.map((line, k) => {
      const { lo, hi } = cols[k], v = series[k];
      let end = -1, at0 = NaN;
      lo.fill(Infinity), hi.fill(-Infinity);
      // (Each column's least and greatest value: each column the line passes through from the point before (a chart
      // zoomed in spreads one segment over many), the two at its ends too, takes the line where it enters and leaves it.
      // Then only those two as heights: the scale puts a greater value higher.)
      for (let i = from; i <= to; i++) {
        if (!Number.isFinite(v[i])) { at0 = NaN; continue; }
        const at = time.x(i), start = Number.isNaN(at0) ? at : at0, v0 = Number.isNaN(at0) ? v[i] : v[i - 1], slope = at > start ? (v[i] - v0) / (at - start) : 0;
        for (let c = Math.max(0, Math.floor(start)); c <= Math.min(Math.floor(at), width - 1); c++) {
          const a = v0 + slope * (Math.max(c, start) - start), b = v0 + slope * (Math.min(c + 1, at) - start);
          (lo[c] = Math.min(lo[c], a, b)), (hi[c] = Math.max(hi[c], a, b));
        }
        if (at >= 0 && Math.floor(at) < width) end = i;
        at0 = at;
      }
      for (let x = 0; x < width; x++) if (hi[x] >= lo[x]) { const top = chart.y(line, hi[x]); (hi[x] = chart.y(line, lo[x])), (lo[x] = top); }
      return end;
    });
    // (The gridlines' heights, from the scale the lines are drawn on.)
    const grid = Array.from(ticks.subarray(0, pane.scale.ticks(ticks)), (v) => chart.y(lines[0], v));
    /** @type {number[][]} */
    const placed = [];
    const note = box.querySelector(".note"), own = box.getBoundingClientRect();
    if (note instanceof HTMLElement && note.style.visibility !== "hidden") {
      const r = note.getBoundingClientRect();
      placed.push([r.left - own.left, r.top - own.top, r.right - own.left, r.bottom - own.top]);
    }
    /** Line `k`'s highest and lowest heights over columns `l` to `r`, as pixels (Infinity, -Infinity: none). @param {number} k @param {number} l @param {number} r */
    const range = (k, l, r) => {
      let lo = Infinity, hi = -Infinity;
      for (let x = Math.max(0, Math.floor(l)); x <= Math.min(r, width - 1); x++) (lo = Math.min(lo, cols[k].lo[x])), (hi = Math.max(hi, cols[k].hi[x]));
      return [lo, hi];
    };
    /** Whether a box is APART from every placed box. @param {number} l @param {number} t @param {number} w @param {number} h */
    const apart = (l, t, w, h) => placed.every(([l2, t2, r2, b2]) => l >= r2 + APART || l + w <= l2 - APART || t >= b2 + APART || t + h <= t2 - APART);
    /**
     * Whether a box in the plot is clear of every line (by `m` pixels), every placed box and, with `gridded`, every gridline.
     * @param {number[]} spot @param {number} w @param {number} h @param {number} m @param {boolean} gridded
     */
    const clear = ([l, t], w, h, m, gridded) => l >= 0 && l + w < width && t >= 0 && t + h <= foot
      && cols.every((c) => { for (let x = Math.floor(l); x <= l + w; x++) if (c.hi[x] > t - m && c.lo[x] < t + h + m) return false; return true; })
      && (!gridded || grid.every((y) => y < t - m || y > t + h + m))
      && apart(l, t, w, h);
    /** The first clear spot for line `k`'s name, nearest its end first; null, none. @param {number} k @param {number} w @param {number} h @param {boolean} gridded */
    const first = (k, w, h, gridded) => {
      for (let right = width - 1; right - w >= 0; right -= STEP) {
        const [lo, hi] = range(k, right - w, right);
        if (!Number.isFinite(lo)) continue;
        for (let out = 0; out <= OUT; out++)
          for (const spot of [[right - w, lo - GAP - out * STEP - h], [right - w, hi + GAP + out * STEP]]) if (clear(spot, w, h, CLEAR, gridded)) return spot;
      }
      return null;
    };
    /**
     * A place held inside the plot, then moved up or down the least it takes to be apart from every placed box: the
     * nearest of its own height and each height just over or under a placed box; null, none.
     * @param {number[]} spot @param {number} w @param {number} h
     */
    const held = ([l, t], w, h) => {
      const left = Math.max(0, Math.min(l, time.width - 1 - w)), top = Math.max(0, Math.min(t, foot - h));
      const tops = [top, ...placed.flatMap(([, t2, , b2]) => [b2 + APART, t2 - APART - h])].filter((y) => y >= 0 && y + h <= foot && apart(left, y, w, h));
      return tops.length ? [left, tops.reduce((a, b) => (Math.abs(b - top) < Math.abs(a - top) ? b : a))] : null;
    };
    words.forEach((p, k) => {
      const [w, h] = sizes[k], a = anchors[k], end = last[k], leader = leaders[k];
      leader.style.visibility = "hidden";
      if (end < 0) return (anchors[k] = null), (p.style.visibility = "hidden");
      const here = a && [time.x(a.i) + a.dx, chart.y(lines[k], series[k][a.i]) + a.dy];
      const spot = here && clear(here, w, h, 0, true) ? here
        : first(k, w, h, true) ?? (here && !laid ? held(here, w, h) : null)
          ?? first(k, w, h, false) ?? held([time.x(end) - w, chart.y(lines[k], series[k][end]) - GAP - h], w, h);
      if (!spot) return (anchors[k] = null), (p.style.visibility = "hidden");
      placed.push([spot[0], spot[1], spot[0] + w, spot[1] + h]);
      Object.assign(p.style, { left: `${spot[0]}px`, top: `${spot[1]}px`, visibility: "" });
      // (Its point: its line's first with a value from under its left end, at most its last in view.)
      let i = n - 1;
      for (let lo = 0, hi = n - 1; lo <= hi;) { const mid = (lo + hi) >> 1; time.x(mid) < spot[0] ? (lo = mid + 1) : ((i = mid), (hi = mid - 1)); }
      for (i = Math.min(i, end); !Number.isFinite(series[k][i]); i++);
      anchors[k] = { i, dx: spot[0] - time.x(i), dy: spot[1] - chart.y(lines[k], series[k][i]) };
      const [lo, hi] = range(k, spot[0], spot[0] + w);
      if (lo - (spot[1] + h) <= REACH && spot[1] - hi <= REACH) return;
      // (From the name's edge nearest its line's last point in view, to that point.)
      const x = time.x(end), y = chart.y(lines[k], series[k][end]);
      const x1 = Math.max(spot[0], Math.min(x, spot[0] + w)), y1 = Math.max(spot[1], Math.min(y, spot[1] + h));
      if (Math.hypot(x - x1, y - y1) < GAP) return;
      leader.setAttribute("x1", `${x1}`), leader.setAttribute("y1", `${y1}`), leader.setAttribute("x2", `${x}`), leader.setAttribute("y2", `${y}`);
      leader.style.visibility = "";
    });
  };
  chart.onRange(() => place(false)), chart.onLayout(() => place(true));
}

/**
 * Since the post was written, for an element whose data-id and data-format name its series and format, and data-then
 * its value as the post wrote it: its live words (format.js's sinceNow), from its last value, however old (the running
 * day's, or an earlier one's while the series has none since: at a day's turn, or stalled), said with its day.
 * @param {HTMLElement} el
 */
async function since(el) {
  const { id = "", format: fmt = "", then = "" } = el.dataset;
  const { dates, cols } = await days([id]), v = cols[id], last = v.findLastIndex(Number.isFinite);
  if (last < 0) throw new Error(`${id}: no value to say since written`);
  return sinceNow(fmt, Number(then), v[last], day1(dates[last]), last === dates.length - 1);
}

/** A word-sized line of a series from a day to now, in an inline SVG. @param {string} id @param {string} from */
async function spark(id, from) {
  const { dates, cols } = await days([id]), at = Math.max(0, dates.indexOf(from)), v = [...cols[id].subarray(at)].filter(Number.isFinite);
  const lo = Math.min(...v), hi = Math.max(...v), w = 64, h = 18;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 2 - ((x - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join(" ");
  const [lx, ly] = pts.split(" ").at(-1)?.split(",") ?? ["0", "0"];
  return `<svg class="spark" viewBox="-2 0 ${w + 4} ${h}" width="${w + 4}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${lx}" cy="${ly}" r="2.2" fill="currentColor"/></svg>`;
}

/** A "since written" line's live words, in the room its markup holds for them (span.now). @param {HTMLElement} line @param {string} html */
function shown(line, html) {
  const now = /** @type {HTMLElement} */ (line.querySelector(".now"));
  now.innerHTML = html;
}

/** An article: its charts, and its "since written" line (p.since, the figure's day as written) told to today. */
export async function article() {
  const line = /** @type {HTMLElement} */ (document.querySelector("p.since"));
  await drawing(Promise.all([
    charts(/** @type {Element} */ (document.getElementById("post")), {}),
    // (Its live words from the line's last value, the number its tag shows.)
    since(line).then((s) => shown(line, s)),
  ]));
}

/** A note: its chart, if its numbers are a served series. */
export async function note() {
  await drawing(charts(/** @type {Element} */ (document.getElementById("post")), {}));
}

/** The index: its lead chart, each other article's spark, and each article's "since written" line (p.then). */
export async function index() {
  // (A note's row is as posted: nothing live in it.)
  const rows = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".stream li:has(p.then)")]);
  await drawing(Promise.all([
    charts(/** @type {Element} */ (document.querySelector(".stream")), {}),
    ...rows.map(async (li) => {
      const then = /** @type {HTMLElement} */ (li.querySelector("p.then")), slot = li.querySelector(".spark");
      const [s, svg] = await Promise.all([since(then), slot && spark(then.dataset.id ?? "", li.dataset.from ?? "")]);
      if (slot && svg) slot.outerHTML = svg;
      shown(then, s);
    }),
  ]));
}

/** An X panel: the post's lead chart as written on its day, ending there at the written values. */
export async function panel() {
  const x = /** @type {HTMLElement} */ (document.querySelector(".x"));
  await drawing(charts(x, { scale: { every: 80 }, until: x.dataset.date }));
}
