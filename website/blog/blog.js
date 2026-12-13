// @ts-check
// The blog's pages, as scripts/blog.mjs writes them: the post is in the HTML; this draws its charts and keeps its
// "since written" lines true. A figure.chart is a live chart of served series; a <data value-of> after it (or before
// every chart, as a lead's figure over its chart: the first) is a served value as written (checked by blog.mjs), tied to
// that chart when it draws its series: its dot and its value there only while it is pointed at or held (a chart at rest
// shows no dot but its headline's).
import { BitviewClientBase } from "/modules/bitview-client/core.js";
import { createChart, Marks, Note } from "/modules/bitview-charts/index.js";
import { Annotations } from "/modules/bitview-charts/annotations.js";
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
  // (Each line's last value is its tag on the axis, off the line, unit dropped as the axis drops it. The chart rests on
  // one dot at most, its headline's (a note's); a number in the text lights its dot with its value only while it is shown.)
  const place = () => marks.forEach((m, k) => m.set([...postedDot(k), ...(shown < 0 || points[shown].k !== k ? [] : points[shown].at.map((at) => ({ at, position: /** @type {const} */ ("on"), color: color(LINES[k].line, box), size: 1.3, text: points[shown].el.textContent ?? "", priority: 2 })))]));
  const show = () => {
    shown = aimed >= 0 ? aimed : held;
    place(), c?.setCrosshair(shown >= 0 ? points[shown].at.at(-1) ?? 0 : NaN), figure.classList.toggle("pointed", shown >= 0);
    points.forEach((p, j) => (p.el.classList.toggle("on", j === shown), (p.el.ariaPressed = String(j === held))));
  };
  /** A click, tap, Enter or Space on a number: holds it, or lets it go when it is the one held. The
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
    const pane = c.addPane({ scale: { mode: "linear", top: 0, head: HEAD, bottom: 0.08, inside: true, every: Math.max(28, box.clientHeight / 7), ...look.scale }, format: (v) => axis(v, fmtName) });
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
      const words = box.appendChild(document.createElement("p"));
      words.className = "note", words.textContent = figure.dataset.note ?? "", (words.style.visibility = "hidden");
      // (Ending at its day, clear above the line wherever the line runs under its words, its leader down to the line where
      // the change starts; hidden while it can't be placed.)
      pane.add(new Note({
        series: lines[0], element: words, at: noted, from: dates.indexOf(figure.dataset.noteFrom ?? "") - first, gap: LEAD,
        place: (spot) => {
          if (!spot) return void (words.style.visibility = "hidden");
          (words.style.left = `${spot.right}px`), (words.style.top = `${spot.bottom - words.offsetHeight}px`), (words.style.visibility = "");
          words.style.setProperty("--leader", `${Math.max(0, spot.fromY - spot.bottom - 4)}px`), words.style.setProperty("--leader-x", `${spot.right - spot.fromX}px`);
        },
      }));
    }
    // (Each line named at its end in its colour, so no colour needs a key.)
    if (names.length) new Annotations(pane).set(names.map((text, k) => ({ series: lines[k], text, color: `var(${LINES[k].name})` })));
    // (A pointer over the chart moves its crosshair and clears it on leaving, as its own input: the crosshair goes back to
    // the number shown, else a zoom or a pass over the chart loses it.)
    c.onCrosshair((index, _pane, _y, input) => input && index !== index && shown >= 0 && c?.setCrosshair(points[shown].at.at(-1) ?? 0));
    // (A press on the chart lets go of the number held.)
    c.onClick(release);
  };
  redraws.push(redraw), redraw();
  points.forEach((p, j) => {
    const el = p.el;
    el.classList.add("n"), el.style.setProperty("--c", `var(${LINES[p.k].line})`);
    el.tabIndex = 0, el.setAttribute("role", "button"), el.setAttribute("aria-label", `${el.textContent}: show on the chart`);
    // (A mouse shows it while over the number, the keyboard while focused; a click or tap holds it till the same number, another or the chart is pressed.)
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
