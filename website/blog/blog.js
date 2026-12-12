// @ts-check
// The blog's pages, as scripts/blog.mjs writes them: the post is in the HTML; this draws its charts and keeps its
// "since written" lines true. A figure.chart is a live chart of served series; a <data value-of> after it is a served
// value as written (checked by blog.mjs), tied to that chart when it draws its series: a dot there at rest, its value
// there when pressed.
import { BitviewClientBase } from "/modules/bitview-client/core.js";
import { createChart, Marks } from "/modules/bitview-charts/index.js";
import { format, parseValueOf, written } from "/blog/format.js";

// (Chart text in the body face, Literata at its text size.)
const FONT = `500 12px Literata, Georgia, serif`;
const client = new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false });
const cache = new Map();
/** A served series by day from its first day. @param {string} id @returns {Promise<{ start: number, data: any[] }>} */
const day = (id) => cache.get(id) ?? cache.set(id, client.getJson(`/api/series/${id}/day1?start=0`)).get(id);

/** Series by day on the date series' timeline, NaN where a series has none. @param {string[]} ids */
async function days(ids) {
  const [date, ...got] = await Promise.all(["date", ...ids].map(day));
  const n = date.data.length, cols = /** @type {Record<string, Float64Array>} */ ({});
  ids.forEach((id, k) => (cols[id] = Float64Array.from({ length: n }, (_, i) => got[k].data[i + date.start - got[k].start] ?? NaN)));
  return { dates: /** @type {string[]} */ (date.data), times: Float64Array.from(date.data, (d) => Date.parse(d) / 1000), cols };
}

/** A page colour as a canvas needs it. @param {string} name @param {Element} [el] */
function color(name, el = document.body) {
  const probe = el.appendChild(document.createElement("i"));
  probe.style.color = `var(${name})`;
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** "Dec 12" from "2026-12-12". @param {string} date */
const day1 = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** An axis label: 3M, 2.5M, 400k, 35%. @param {number} v @param {string} fmt */
const axis = (v, fmt) => fmt === "pct" ? `${+v.toFixed(1)}%` : Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : `${v}`;
/** A change's size in words: 0.5 points, 12,000 BTC. @param {number} d @param {string} fmt */
const by = (d, fmt) => fmt === "pct" ? `${Math.abs(d).toFixed(1)} points` : format(fmt)(Math.abs(d));
const SERIES_COLORS = ["--c1", "--c2"];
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
 * Every figure.chart in `root` drawn, every <data> after it (up to the next) of its series tied to it.
 * @param {Element} root @param {Look} look
 */
async function charts(root, look) {
  await document.fonts.load(FONT);
  const figures = /** @type {HTMLElement[]} */ ([...root.querySelectorAll("figure.chart")]);
  // (A number belongs to the chart before it in the text, when that chart draws its series.)
  const numbers = /** @type {Map<HTMLElement, HTMLElement[]>} */ (new Map(figures.map((f) => [f, []])));
  let current = /** @type {HTMLElement | null} */ (null);
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("figure.chart, data[value-of]"))) {
    if (el.matches("figure.chart")) current = el;
    else if (current && !current.contains(el)) {
      // (A median isn't a point on its line.)
      const { id, span } = parseValueOf(el.getAttribute("value-of") ?? "");
      if (!span && current.dataset.series?.split(" ").includes(id)) numbers.get(current)?.push(el);
    }
  }
  await Promise.all(figures.map((f) => draw(f, numbers.get(f) ?? [], look)));
  document.documentElement.dataset.drawn = "";
  return figures;
}

/** @param {HTMLElement} figure @param {HTMLElement[]} numbers @param {Look} look */
async function draw(figure, numbers, look) {
  const ids = (figure.dataset.series ?? "").split(" "), box = /** @type {HTMLElement} */ (figure.querySelector(".plot"));
  const { dates, times, cols } = await days(ids);
  const first = Math.max(0, dates.indexOf(figure.dataset.from ?? "")), fmtName = figure.dataset.format ?? "btc", fmt = format(fmtName);
  const end = look.until ? dates.indexOf(look.until) + 1 : times.length, n = end - first;
  if (!end) throw new Error(`${figure.dataset.series}: no day ${look.until} to end on`);
  const series = ids.map((id) => {
    const v = cols[id].slice(first, end), as = look.until && [...figure.querySelectorAll("data[value-of]"), ...numbers].find((el) => el.getAttribute("value-of") === `${id}@${look.until}`);
    if (as) v[n - 1] = written(as.textContent ?? "");
    return v;
  });
  // (Each number: its series' line and its day, or both days of a change.)
  const points = numbers.map((el) => {
    const { id, from, to } = parseValueOf(el.getAttribute("value-of") ?? "");
    return { el, k: ids.indexOf(id), at: [from, to].filter((d) => d !== null).map((d) => dates.indexOf(/** @type {string} */ (d)) - first) };
  });
  let pressed = -1;
  /** @type {ReturnType<typeof createChart> | undefined} */
  let c;
  /** @type {Marks[]} */
  let marks = [];
  /** @type {any[]} */
  let lines = [];
  const noted = figure.dataset.note ? dates.indexOf(figure.dataset.noteDay ?? "") - first : -1;
  // (Each line's last value is its tag on the axis, off the line, unit dropped as the axis drops it; a pressed number gets a bigger dot with its value.)
  const place = () => marks.forEach((m, k) => m.set(points.flatMap((p, j) => p.k !== k ? [] : p.at.map((at) => ({ at, position: /** @type {const} */ ("on"), color: color(SERIES_COLORS[k], box), size: j === pressed ? 1.3 : 0.85, text: j === pressed ? p.el.textContent ?? "" : undefined, priority: j === pressed ? 2 : 0 })))));
  const redraw = () => {
    c?.destroy(), box.replaceChildren();
    const text = color("--soft", box), ink = color("--ink", box);
    c = createChart(box, {
      theme: { background: color("--ground", box), text, grid: color("--rule", box), font: FONT, crosshair: text, across: text, cased: true, badge: ink, separator: "transparent", active: ink },
      embedded: true, ahead: false,
    });
    c.setTimes(times.subarray(first, end));
    const pane = c.addPane({ scale: { mode: "linear", top: 0.16, bottom: 0.08, inside: true, ...look.scale }, format: (v) => axis(v, fmtName) });
    lines = [];
    marks = ids.map((id, k) => {
      const line = pane.addLine({ values: series[k], color: color(SERIES_COLORS[k], box), width: 2, tag: true, format: (v) => fmt(v).replace(/\s?BTC$/, "") });
      lines.push(line);
      const m = new Marks({ series: line, room: true });
      pane.add(m);
      return m;
    });
    place();
    c.setRange(0, n - 1);
    if (noted >= 0) {
      const words = box.appendChild(document.createElement("p"));
      words.className = "note", words.textContent = figure.dataset.note ?? "", (words.style.visibility = "hidden");
      // (Placed once drawn, where the scale has fitted, and at each drawn move (hidden till then, so it never jumps from the corner): ending at its day, clear above the line
      // wherever the line runs under its words.)
      const chart = c, values = series[0], at = () => {
        const right = chart.time.x(noted), left = right - words.offsetWidth;
        let top = Infinity;
        for (let i = noted; i >= 0 && chart.time.x(i) >= left; i--) if (Number.isFinite(values[i])) top = Math.min(top, chart.y(lines[0], values[i]));
        (words.style.left = `${right}px`), (words.style.top = `${top - words.offsetHeight - 6}px`), (words.style.visibility = "");
      };
      chart.onRange(at), chart.onLayout(at);
    }
    // (A press on a dot, within a fingertip of it, shows its number as pressing the number does; elsewhere it lets go.)
    c.onClick((_i, _pane, _series, y, x) => {
      let near = -1, best = 22;
      points.forEach((p, j) => p.at.forEach((at) => {
        const d = Math.hypot(/** @type {any} */ (c).time.x(at) - x, c?.y(lines[p.k], series[p.k][at]) - y);
        if (d < best) (best = d), (near = j);
      }));
      if (near >= 0) points[near].el.click();
      else if (pressed >= 0) points[pressed].el.click();
    });
  };
  redraws.push(redraw), redraw();
  points.forEach((p, j) => {
    const el = p.el, show = () => { pressed = j; place(); c?.setCrosshair(p.at.at(-1) ?? 0); figure.classList.add("pointed"); el.classList.add("on"); };
    const hide = () => { if (pressed !== j) return; pressed = -1; place(); c?.setCrosshair(NaN); figure.classList.remove("pointed"); el.classList.remove("on"); };
    el.classList.add("n"), el.style.setProperty("--c", `var(${SERIES_COLORS[p.k]})`);
    el.tabIndex = 0, el.setAttribute("role", "button"), el.setAttribute("aria-label", `${el.textContent}: show on the chart`);
    // (A mouse shows it while over the number; a tap or a click holds it till the next; the keyboard while focused.)
    el.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
    el.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
    el.addEventListener("focus", () => el.matches(":focus-visible") && show()), el.addEventListener("blur", hide);
    el.addEventListener("click", (e) => (pressed === j && e.pointerType !== "mouse" ? hide() : show()));
  });
}

/**
 * Since the post was written, for an element whose data-id, data-format and data-date name its series, format and day,
 * and data-then its value then as the post wrote it (a day still running when written has moved on since): that value,
 * now, the change, and whether it's the day it was written.
 * @param {HTMLElement} el
 */
async function since(el) {
  const { id = "", format: fmt = "", date = "", then = "" } = el.dataset;
  const { dates, cols } = await days([id]), v = cols[id], now = v[v.length - 1], f = format(fmt), d = now - Number(then);
  const same = f(Number(then)) === f(now);
  return { then: f(Number(then)), now: f(now), d, same, word: same ? "unchanged" : d > 0 ? "up" : "down", today: day1(dates.at(-1) ?? ""), fresh: date === dates.at(-1), fmt };
}

/** A word-sized line of a series from a day to now, in an inline SVG. @param {string} id @param {string} from */
async function spark(id, from) {
  const { dates, cols } = await days([id]), at = Math.max(0, dates.indexOf(from)), v = [...cols[id].subarray(at)].filter(Number.isFinite);
  const lo = Math.min(...v), hi = Math.max(...v), w = 64, h = 18;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 2 - ((x - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join(" ");
  const [lx, ly] = pts.split(" ").at(-1)?.split(",") ?? ["0", "0"];
  return `<svg class="spark" viewBox="-2 0 ${w + 4} ${h}" width="${w + 4}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${lx}" cy="${ly}" r="2.2" fill="currentColor"/></svg>`;
}

/** An article: its charts, and its "since written" line (p.since, its sentence as written) told to today. */
export async function article() {
  const line = /** @type {HTMLElement} */ (document.querySelector("p.since"));
  const [, s] = await Promise.all([charts(/** @type {Element} */ (document.getElementById("post")), {}), since(line)]);
  if (s.fresh) line.innerHTML = `Published today, with ${line.dataset.called} at <b>${s.then}</b>. From tomorrow, this line says how far it has moved.`;
  else line.insertAdjacentHTML("beforeend", ` On ${s.today} it is <b>${s.now}</b>, ${s.word}${s.same ? "" : ` by ${by(s.d, s.fmt)}`}.`);
}

/** The index: its lead chart, each other post's spark, and each post's "since written" line (p.then). */
export async function index() {
  const rows = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".stream li")]);
  await Promise.all([
    charts(/** @type {Element} */ (document.querySelector(".stream")), {}),
    ...rows.map(async (li) => {
      const then = /** @type {HTMLElement} */ (li.querySelector("p.then")), slot = li.querySelector(".spark");
      const [s, svg] = await Promise.all([since(then), slot && spark(then.dataset.id ?? "", li.dataset.from ?? "")]);
      if (slot && svg) slot.outerHTML = svg;
      then.innerHTML = s.fresh ? `Written today, at <b>${s.then}</b>.` : `Written at <b>${s.then}</b>; now <b>${s.now}</b>, ${s.same ? "no change" : format(s.fmt === "pct" ? "dpct" : "dbtc")(s.d)}.`;
    }),
  ]);
}

/** An X panel: the post's lead chart as written on its day, ending there at the written values. */
export async function panel() {
  const x = /** @type {HTMLElement} */ (document.querySelector(".x"));
  await charts(x, { scale: { every: 80 }, until: x.dataset.date });
}
