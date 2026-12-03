// @ts-check
// The page's sentences, each number written once from what data.js loads, and its three charts. The floor (Bottoms'
// #1) is the measured truth and the main line; its trend and tunnel, like every published power law, only give an
// idea of where it heads.
import { load, usd, usdShort, pct } from "./data.js";
import { dayOf, dateOf, dated, FROM } from "../assets/lines/lines.js";
import { edges, growth, measured, rate, LOW, HIGH, HALF_LIFE, FREEZE_FROM, FIT_FROM, YEAR, FOUR_YEARS, FREE } from "./law.js";
import { frame, years } from "./plot.js";
import { named, lineOf } from "./field.js";
import { LINE_WIDTH } from "/modules/bitview-charts/width.js";

/** @typedef {Awaited<ReturnType<typeof load>>} Growth */
/** @typedef {ReturnType<typeof frame>} Frame */

const END32 = dayOf("2032-12-31");
export const X1 = dayOf("2033-01-01");
const PAD = { t: 16, r: 14, b: 26, l: 0 }, GUTTER = 38;
/** The width from which the laws' chart names every law where it ends. */
const NAMED = 700;

/** A small table of the page's figures: the first column names the row, the rest are figures. */
const table = (/** @type {string[]} */ head, /** @type {string[][]} */ rows) =>
  `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join("")}</tr>`).join("")}</tbody></table>`;
const SHORT = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** A count as a sentence says it: in words to ten. */
const count = (/** @type {number} */ n) => (n <= 10 ? ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] : String(n));
const list = (/** @type {string[]} */ a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a.at(-1) : a[0]);
const above = (/** @type {number} */ ratio) => {
  const by = Math.round(Math.abs(ratio - 1) * 100);
  return by ? `${by}% ${ratio < 1 ? "below" : "above"}` : "level with";
};
const span = (/** @type {number} */ a, /** @type {number} */ b) => `${usdShort(a)}–${usdShort(b)}`;
const times = (/** @type {{ lo: number, hi: number }} */ l) => `×${Math.exp(l.lo).toFixed(2)}–${Math.exp(l.hi).toFixed(2)}`;

/** Every sentence and figure the page writes, by the name its place carries (`data-say`). */
function words(/** @type {Growth} */ g) {
  const { law, latest, done, close, floor, field, moved, first: since, record, paths } = g;
  const [lo32, hi32] = edges(law, END32), ratio = close[latest] / floor[latest], under = (/** @type {number} */ value) => close[latest] < value;
  // The lows as Bottoms dates them; "met the floor" only while each closed within 1% of it.
  const lows = g.lows.filter((l) => !l.open), met = lows.every(({ low }) => Math.abs(close[low] / floor[low] - 1) <= 0.01);
  const ends = field.map((l) => l.value(END32)).filter((v) => v > 0);
  const ranged = moved.map((m) => m.end);
  // Our band's own misses, year by year from its start, and the year before it, whose versions had a cycle less to fit on.
  const startYear = dateOf(FREEZE_FROM).getUTCFullYear(), thisYear = dateOf(done).getUTCFullYear();
  const ran = (/** @type {"over" | "below"} */ side, /** @type {string} */ edge) => {
    const ys = record.years.filter((t) => t.year >= startYear && t[side]);
    return ys.length ? [`${edge} on ${list(ys.map((t, i) => `${t[side]}${i ? "" : " days"} in ${t.year}${t.year === thisYear ? " so far" : ""}`))}`] : [];
  };
  const missed = [...ran("over", "over the band's top"), ...ran("below", "under its foot")];
  const before = record.years.find((t) => t.year === startYear - 1);
  // Every published floor (support) line, while it was its author's latest: the closes under it.
  const published = field.flatMap(({ law }) => (law.kind === "published" ? [law] : []));
  // (A line counts once it has met a completed close: one published today hasn't been out a day.)
  const windows = published.flatMap((l) =>
    l.versions.flatMap((v, i) => {
      const next = l.versions[i + 1], to = next ? Math.min(done, dayOf(next.published) - 1) : done;
      return v.line === "support" && to > dayOf(v.published) ? [{ l, v, next, to }] : [];
    }),
  );
  // (Lines out since the last completed close, by the day they came out.)
  const fresh = [...Map.groupBy(published.flatMap((l) => l.versions.filter((v, i) => v.line === "support" && !l.versions[i + 1] && dayOf(v.published) >= done).map((v) => ({ name: l.name, d: dayOf(v.published) }))), (f) => f.d)].map(
    ([d, fs]) => `${list(fs.map((f) => `${f.name}'s`))} ${fs.length > 1 ? "lines" : "line"} of ${dated(d)}`,
  );
  const tested = windows.map(({ l, v, next, to }) => {
    const line = lineOf(v);
    let first = -1, deep = -1;
    for (let d = dayOf(v.published) + 1; d <= to; d++) {
      if (close[d] >= line(d)) continue;
      if (first < 0) first = d;
      if (deep < 0 || close[d] / line(d) < close[deep] / line(deep)) deep = d;
    }
    const now = next ? `replaced ${dated(dayOf(next.published))}` : under(line(latest)) ? "under it" : "above it";
    return { l, v, first, deep, by: deep < 0 ? 0 : 1 - close[deep] / line(deep), now };
  });
  const crossed = tested.filter((t) => t.first >= 0), clean = tested.filter((t) => t.first < 0);
  // The lines no close went under, an author's versions together.
  const spared = [...Map.groupBy(clean, (t) => t.l.name)].map(([name, ts]) =>
    ts.length > 1 ? `${name}'s ${count(ts.length)} versions from ${SHORT.format(dateOf(dayOf(ts[0].v.published)))} to ${SHORT.format(dateOf(dayOf(ts[ts.length - 1].v.published)))}` : `${name}'s ${SHORT.format(dateOf(dayOf(ts[0].v.published)))} line`,
  );
  // How far each line moved between its versions by 2032, like for like (support with support, centre with centre), ours first.
  const refits = [
    { line: "The floor's trend (ours)", n: moved.length, ends: ranged },
    ...published.flatMap((l) => {
      const ends = l.versions.filter((v) => v.line === l.line).map((v) => lineOf(v)(END32));
      return ends.length > 1 ? [{ line: `${l.name}, ${l.line === "support" ? "floor line" : "centre line"}`, n: ends.length, ends }] : [];
    }),
  ];
  // The study's figures, and the posts' lines as drawn today.
  const { posts } = g.figures;
  const lowLaws = field.filter((l) => l.law.kind === "lows"), today = lowLaws.map((l) => l.value(latest)), ks = lowLaws.map((l) => /** @type {{ k: number }} */ (l.law).k);
  const beneath = today.filter(under).length;
  const every = count(lowLaws.length), where = !beneath ? `above all ${every}` : beneath === lowLaws.length ? `below all ${every}` : `below ${count(beneath)} of the ${every}`;
  const was = early(floor);
  return {
    rate: pct(measured(floor, latest)),
    was,
    will: pct(growth(law, END32)),
    slowing: `Down from ${was} a year over four-year runs ending around 2017. If it keeps to its trend, about ${pct(growth(law, END32))} a year by 2032.`,
    slowingCap: `The floor's growth a year over the four years to each day. Its trend's, in blue, is a rough guide: ${pct(growth(law, latest))} today, ${pct(g.likely[0])}–${pct(g.likely[1])} when the past years are resampled. Every published power law slows the same way.`,
    meets: met ? `Price has met the floor at every bear-market low, and is ${above(ratio)} it today.` : `Price is ${above(ratio)} the floor today; at the bear-market lows it closed ${list(lows.map(({ low }) => above(close[low] / floor[low])))} it.`,
    meetsCap: `The floor is the price under which about a fifth of Bitcoin's coins last moved, each coin counted by its age's estimated chance of ever being spent, so long-dormant coins count less. It is #1 on <a href="/bottoms/">Bottoms</a>, of every on-chain line the one that sat nearest under past bottoms. Price ÷ the floor by day; each ring is a bear-market low as Bottoms dates it. The floor was ranked for how near it sat under these same bottoms, so its meeting them is partly selection.`,
    spread: `The ${field.length} published power laws put 2032 anywhere from ${usdShort(Math.min(...ends))} to ${usdShort(Math.max(...ends))}.`,
    spreadCap: `${count(published.length).replace(/^./, (c) => c.toUpperCase())} are published formulas, each its author's latest, its support line where one was given, else its centre line; ${count(field.length - published.length)} are "lows" lines rebuilt by their posts' rules. Touch a line to name it. The floor's own trend, drawn as a band, runs ${span(lo32, hi32)} by then if the floor keeps to it.`,
    crossed: `Price has closed under the floor lines of ${count(new Set(crossed.map((c) => c.l.name)).size)} of ${count(new Set(windows.map((w) => w.l.name)).size)} authors.`,
    crossedLead: `Ours first: since its first version in ${MONTH.format(dateOf(FREEZE_FROM))}, the floor ran ${missed.length ? list(missed) : "inside it every day"}.${before ? ` The band starts there: the versions of ${before.year}, fitted on ${count(Math.round((dayOf(`${before.year}-01-01`) - FIT_FROM) / YEAR))} years of the floor, missed it on ${pct((before.over + before.below) / before.days)} of that year's days.` : ""}`,
    crossedTable: table(
      ["Floor line, while current", "First close under", "Deepest"],
      [
        [`Our band, monthly since ${SHORT.format(dateOf(FREEZE_FROM))}<small>price ${under(edges(g.inForce(latest), latest)[0]) ? "under" : "above"} it today</small>`, record.under ? `${count(record.under)} days` : "none", "–"],
        ...crossed.map((c) => [`${c.l.name}, ${SHORT.format(dateOf(dayOf(c.v.published)))}<small>${c.now === "under it" ? "price under it today" : c.now}</small>`, dated(c.first), `${pct(c.by)} under<small>${dated(c.deep)}</small>`]),
      ],
    ),
    crossedMore: `No close went under ${list(spared)} while they were current${fresh.length ? `; ${list(fresh)} came out too late to have met a close` : ""}. Where an author gave a floor line in words or on a chart but no formula, it is read from their chart.`,
    moves: `Refitted each month since 2016, the floor's own trend has put 2032 anywhere from ${usdShort(Math.min(...ranged))} to ${usdShort(Math.max(...ranged))}.`,
    movesTable: table(["Line", "Versions", "By 2032"], refits.map((r) => [r.line, String(r.n), `${usdShort(Math.min(...r.ends))}–${usdShort(Math.max(...r.ends))}`])),
    movesMore: `Every refit takes in the days since, so a power law's line, ours included, gives an idea of a trend, never a forecast.`,
    how: `The band is the floor's trend, as wide as the floor has strayed from it, the latest years counting most.`,
    howMore: `Its edges are the ${pct(LOW)} and ${pct(HIGH)} weighted percentiles of the floor's distance from its trend, each day counting half for every ${count(HALF_LIFE)} years back: ${times(since)} the trend in ${MONTH.format(dateOf(since.to))}, ${times(law)} now. Drawn each month since then from what was known at the time, it held the floor on ${pct(record.inside)} of the days since, each day against the band drawn before it, and price ${record.under ? `closed under it on ${count(record.under)} of them` : "never closed under it"}. It would widen again at the floor's next big swing, and its 2032 figures assume the calm since 2021 lasts.`,
    pathsMore: `In grey, ${count(paths.lines.length)} of the ways price could go from today, none a forecast. Each strings together year-long runs of price's own moves over its trend since ${MONTH.format(dateOf(paths.from))}, drawn at random (the same every visit) with no drift of its own; eases back toward where price has sat over its trend, half the gap in about ${count(Math.round(Math.LN2 / paths.pull / 30.44))} months; and turns back up off the band's lower edge, which price hasn't closed under since ${dateOf(FREEZE_FROM).getUTCFullYear()}, but for ${count(Math.max(1, Math.round(paths.lines.length * FREE)))}, left free to fall through, since the band is likely, not certain.`,
    posts: `Price is now ${where} lines the "power law of lows" posts' rules draw, from ${usdShort(Math.min(...today))} to ${usdShort(Math.max(...today))}.`,
    postsMore: `Lines through hand-picked lows slope ${Math.min(...ks).toFixed(1)}–${Math.max(...ks).toFixed(1)}; the floor's trend slopes ${law.k.toFixed(1)} (90%: ${g.k[0].toFixed(1)}–${g.k[1].toFixed(1)}). Their R² of ${Math.round(posts.r2 * 100)}% is what an S-curve also scores on the same points, and "${posts.claimed}" becomes about 1 in ${posts.odds[0]} to 1 in ${posts.odds[1]} when the odds are taken against a random walk around a slowing trend.`,
    check: `Check it: two served series by day, <code>price_close</code> and <code>${g.id}</code>, ${g.said}. The floor's growth a year: (floor ÷ floor four years before) to the power 1/4, less 1, to the latest day served, open or not (counts of days and closes take completed days only). The trend: ln(floor) = a + k·ln(t), t in years since 3 Jan 2009, least squares on every day from 1 Jan 2013 to the end of last month: today a = ${law.a.toFixed(3)}, k = ${law.k.toFixed(3)} (90%: ${g.k[0].toFixed(2)} to ${g.k[1].toFixed(2)}, one-year block bootstrap). The band's edges: the ${pct(LOW)} and ${pct(HIGH)} weighted percentiles of ln(floor ÷ trend) on those days, each day weighted by half for every ${count(HALF_LIFE)} years before the month, ${times(law)} the trend today.`,
  };
}

/** Loads the page's data and faces and writes every `data-say` place. */
export async function start() {
  // (Chart text is set in the page's faces: drawn before they load, the canvases would keep the fallback.)
  const [g] = await Promise.all([load(), document.fonts.load("11px Inter"), document.fonts.load(`700 100px ${display()}`)]);
  const say = /** @type {Record<string, string>} */ (words(g));
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-say]"))) el.innerHTML = say[/** @type {string} */ (el.dataset.say)];
  return { g, say };
}
const scheme = matchMedia("(prefers-color-scheme: dark)");
/** A chart drawn as its box takes its size, and again when the scheme flips (a canvas resolves its colours once a draw). */
const keep = (/** @type {HTMLElement} */ box, /** @type {() => void} */ draw) => (new ResizeObserver(draw).observe(box), scheme.addEventListener("change", draw));
/** A chart's picture named for readers that can't see it (its touch layer, if any, hidden from them). */
export const describe = (/** @type {HTMLElement} */ box, /** @type {string} */ words) => {
  const [picture, ...layers] = box.querySelectorAll("canvas");
  picture.setAttribute("role", "img"), picture.setAttribute("aria-label", words);
  for (const layer of layers) layer.setAttribute("aria-hidden", "true");
};
export const drawn = () => (requestAnimationFrame(() => document.documentElement.removeAttribute("data-drawing")), /** @type {any} */ (window).bitviewLaunch?.ready());
/** The page's display face, as canvas fonts take it. */
const display = () => getComputedStyle(document.documentElement).getPropertyValue("--face").trim();
const sans = () => getComputedStyle(document.documentElement).getPropertyValue("--sans").trim();

/** A chart's text writer: kept inside the canvas (a label near an edge slides in), over a halo of the paper. */
const writer = (/** @type {CanvasRenderingContext2D} */ ctx, /** @type {number} */ w, /** @type {string} */ halo) => {
  return (/** @type {string} */ text, /** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ color, align = /** @type {CanvasTextAlign} */ ("left")) => {
    const tw = ctx.measureText(text).width, left = align === "left" ? x : align === "right" ? x - tw : x - tw / 2;
    x += Math.max(0, 4 - left) - Math.max(0, left + tw - (w - 4));
    ctx.textAlign = align, (ctx.lineJoin = "round"), (ctx.lineWidth = 5), (ctx.strokeStyle = halo), ctx.strokeText(text, x, y);
    ctx.fillStyle = color, ctx.fillText(text, x, y);
  };
};

/** Words in lines no wider than `max`, balanced as CSS's text-wrap: balance does: as many lines as a greedy fill
 * needs, at the narrowest width that still needs no more, so no line is left with a lone word. */
function wrap(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {string} */ text, /** @type {number} */ max) {
  const fill = (/** @type {number} */ width) =>
    text.split(" ").reduce((lines, word) => {
      const last = lines.at(-1);
      last && ctx.measureText(`${last} ${word}`).width <= width ? (lines[lines.length - 1] = `${last} ${word}`) : lines.push(word);
      return lines;
    }, /** @type {string[]} */ ([]));
  const lines = fill(max).length;
  let lo = 0, hi = max;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    fill(mid).length > lines ? (lo = mid) : (hi = mid);
  }
  return fill(hi);
}

/** The years along a chart's foot, every fourth (every second on a wide one) labelled from the right, so the last keeps its label. */
function yearsAlong(/** @type {Frame} */ f, /** @type {number} */ x0, /** @type {number} */ x1) {
  const { ctx, X, w, h, pad, c } = f;
  ctx.font = `11px ${sans()}`, (ctx.fillStyle = c.soft), (ctx.textAlign = "left");
  let last = Infinity;
  for (const { d, y } of years(x0 - 1, x1, w < 600 ? 4 : 2).reverse()) {
    const x = X(d);
    if (x < 0 || last - x < 34) continue;
    ctx.fillRect(Math.round(x), h - pad.b, 1, 6), ctx.fillText(String(y), x + 3, h - pad.b + 17), (last = x);
  }
}

/** The tunnel from x0 to x1: a wash between its edges, and from today each edge a dashed hairline (the past is the wash
 * alone, so its monthly versions' steps show softly, never as a sawtooth line). */
function tunnelBand(/** @type {Frame} */ f, /** @type {(d: number) => [number, number]} */ band, /** @type {number} */ x0, /** @type {number} */ latest, /** @type {number} */ x1, width = 1) {
  const { ctx, X, Y, path, stroke, c } = f, guide = c.guide;
  ctx.beginPath();
  for (let d = x0; d <= x1; d += 3) ctx.lineTo(X(d), Y(band(d)[1]));
  for (let d = x1; d >= x0; d -= 3) ctx.lineTo(X(d), Y(band(d)[0]));
  (ctx.fillStyle = c.band), ctx.fill();
  for (const i of [0, 1]) path((d) => band(d)[i], latest, x1, 3), stroke(guide, width, [5, 4]);
}

/**
 * Price and the floor, with the floor's tunnel (each day the version in force then, today's on to 2032), and some of
 * the paths price could take from today or every published power law, as asked, on log dollars, drawn to the canvas's edges: every series named once, on the chart or in the page's key
 * (`keyed`), where price is today and where the tunnel ends.
 * @param {HTMLElement} box holds two canvases (the picture, the touch layer) and a .tip
 * @param {Growth} g
 * @param {{ x0: number, x1: number, y0: number, y1: number, price?: boolean, rules?: boolean, laws?: boolean,
 *   paths?: boolean, keyed?: boolean, clear?: () => { right: number, bottom: number } }} o
 */
export function lawChart(box, g, o) {
  const [base, over] = box.querySelectorAll("canvas"), tip = /** @type {HTMLElement} */ (box.querySelector(".tip"));
  const { close, floor, latest, field } = g, { x0, x1, y0 } = o, from = Math.max(x0, FREEZE_FROM);
  const band = (/** @type {number} */ d) => edges(g.inForce(d), d), low = (/** @type {number} */ d) => band(d)[0], high = (/** @type {number} */ d) => band(d)[1];
  /** @type {Frame} */ let layer;
  function draw() {
    // (`clear`: the box the page's headline takes on the chart. The plot goes under it, the scale's top rising until
    // every line passes under the box, while that leaves it 360px; on a screen too short for that, beside it at the
    // full height where that gives it more room.)
    // (On a wide screen the chart keeps the page's gutter at its top and right, as the text does at its left.)
    // (The laws' names take a right gutter where the chart is wide enough to name them.)
    const W = base.clientWidth;
    let y1 = o.y1, under = 0, pad = o.laws ? { ...PAD, r: W >= NAMED ? 250 : 14 } : W >= 900 ? { ...PAD, t: 40, r: 40 } : PAD;
    if (o.clear) {
      const { right, bottom } = o.clear(), H = base.clientHeight;
      if (H - bottom < 360 && (W - right) * H > W * (H - bottom)) pad = { ...pad, l: right + 24 };
      else {
        const h = H - pad.t - pad.b, at = Math.round(x0 + ((right + 12) / (W - pad.r)) * (x1 - x0));
        // (Up to the published laws' height there too, drawn or not: on a phone that keeps the paths' room under the top.)
        let top = Math.max(high(at), ...field.map((l) => l.value(at)));
        if (o.price) for (let d = x0; d <= Math.min(at, latest); d++) top = Math.max(top, close[d]);
        if (bottom + 14 - pad.t < h) y1 = Math.max(y1, y0 * Math.exp(Math.log(top / y0) / (1 - (bottom + 14 - pad.t) / h)));
        under = bottom + 14;
      }
    }
    // (Without full rules the dollar decades get a gutter of their own left of the plot, clear of every line.)
    if (!o.rules) pad = { ...pad, l: pad.l + GUTTER };
    const f = frame(base, { ...o, y1, pad });
    layer = frame(over, { ...o, y1, pad });
    const { ctx, X, Y, path, stroke, w, c } = f;
    const ink = c.ink, soft = c.soft, main = c.floor, guide = c.guide, grey = c.field, price = c.price;
    const put = writer(ctx, w, c.paper);
    if (o.rules) for (let v = 10; v < y1; v *= 10) if (v > y0) (ctx.fillStyle = c.rule), ctx.fillRect(pad.l, Math.round(Y(v)), w, 1);
    // (Lines a third heavier on a wide screen, where the same widths read as hairs.)
    const wide = w >= 900 ? 1.3 : 1;
    if (o.laws) for (const l of field) path(l.value, x0, x1, 3), stroke(grey, 0.8 * wide);
    tunnelBand(f, band, from, latest, END32, wide);
    if (o.paths) {
      // (Each path its own faint stroke over the band, none favoured, day by day as price is drawn before today.)
      // (Clipped to the plot: a path past the scale's top runs off it, never into the page's margin.)
      // (Each path fades as it runs from today: the further off, the less any of it is known.)
      ctx.save(), ctx.beginPath(), ctx.rect(0, pad.t, w, f.h - pad.t), ctx.clip();
      for (let i = 0, spans = 6; i < spans; i++) {
        const start = Math.round(latest + ((END32 - latest) * i) / spans), end = Math.round(latest + ((END32 - latest) * (i + 1)) / spans);
        ctx.globalAlpha = 0.45 - (0.33 * i) / (spans - 1);
        for (const line of g.paths.lines) path((d) => g.paths.at(line, d), start, end, 7), stroke(soft, 0.8);
      }
      ctx.restore();
    }
    if (o.price) path((d) => close[d], x0, latest, 1), stroke(price, LINE_WIDTH);
    path((d) => floor[d], x0, latest, 2), stroke(main, 2.75 * wide);
    // Every series named once, in one style (the page's sans, in the series' colour), in clear space, or in the page's
    // key: the floor under itself near the chart's start; the band and the laws where they end.
    const name = (/** @type {number} */ size = 12) => `600 ${size}px ${sans()}`;
    ctx.font = name();
    if (!o.keyed) {
      const d = Math.round(f.D(pad.l + 0.03 * (w - pad.l - pad.r)));
      put("the floor", X(d) + 5, Y(floor[d]) + 18, main);
    }
    // Where the band ends, under its lower edge's end: its figures, then what they are. Its top sits just under the
    // edge where the wider line starts, so the edge's last stretch never runs through it.
    const ex = X(END32), [end0, end1] = band(END32), ends = field.map((l) => l.value(END32)).filter((v) => v > 0).sort((a, b) => a - b);
    const size = w < 600 ? 20 : 26, text = span(end0, end1), note = "the floor by 2032, if it keeps to its trend";
    ctx.font = name();
    const noted = ctx.measureText(note).width;
    ctx.font = `700 ${size}px ${display()}`;
    const reach = Math.max(ctx.measureText(text).width, noted);
    // Today's name sits under the lower edge just past today; the end's figures go under it where the two would meet.
    // (The paths run under the band too: a label under it goes under the lowest path across its width.)
    const pathsFoot = (/** @type {number} */ left, /** @type {number} */ right) => {
      let y = 0;
      if (o.paths) for (const line of g.paths.lines) for (let d = Math.max(latest, Math.round(f.D(left))); d <= Math.min(END32, f.D(right)); d += 3) y = Math.max(y, Y(g.paths.at(line, d)));
      return y;
    };
    const tx = X(latest);
    ctx.font = name();
    const todayEnd = tx + 4 + ctx.measureText("today").width, todayY = Math.max(Y(low(latest)) + 17, pathsFoot(tx, todayEnd) + 14);
    let foot32 = Math.max(Y(end0) + 12, Y(low(f.D(ex + 4 - reach))) + 8, pathsFoot(ex + 4 - reach, ex + 4) + 8) + size * 0.8;
    if (todayEnd + 8 > ex + 4 - reach && foot32 - size * 0.8 < todayY + 6) foot32 = todayY + 8 + size * 0.8;
    ctx.font = `700 ${size}px ${display()}`;
    put(text, ex + 4, foot32, guide, "right");
    ctx.font = name(), put(note, ex + 4, foot32 + 17, guide, "right");
    // Now: on the price where it is drawn, else on the floor; named beside it.
    const ty = Y(o.price ? close[latest] : floor[latest]);
    ctx.beginPath(), ctx.arc(tx, ty, 4, 0, 7), (ctx.fillStyle = o.price ? price : main), ctx.fill();
    put("today", tx + 4, todayY, ink);
    if (o.laws && w >= NAMED) {
      // Every other law named where it ends, in the right gutter: the names spread to a line each, a hair to each end.
      const rows = field.map((l) => ({ l, y: Y(l.value(END32)) })).sort((a, b) => a.y - b.y);
      // (Spread down a line each, then up from over the band's figures, so only crowded names move off their line's end.)
      rows.forEach((r, i) => i && (r.y = Math.max(r.y, rows[i - 1].y + 14)));
      for (let i = rows.length - 1, limit = Y(end1) - 16; i >= 0; limit = rows[i--].y - 14) rows[i].y = Math.min(rows[i].y, limit);
      ctx.font = `11px ${sans()}`;
      for (const { l, y } of rows) {
        ctx.strokeStyle = grey, (ctx.lineWidth = 1), ctx.beginPath(), ctx.moveTo(ex, Y(l.value(END32))), ctx.lineTo(ex + 14, y), ctx.stroke();
        ctx.textAlign = "left", (ctx.fillStyle = soft), ctx.fillText(`${l.law.name}${l.law.kind === "published" ? ` ${l.law.year}` : ""}  ${usdShort(l.value(END32))}`, ex + 18, y + 4);
      }
    } else if (o.paths) {
      // Under the band's figures, in grey, the page's one word on everything past today (the trend, the band, 2032, the
      // paths): never a peak or odds. Wrapped to the width between today's name and the edge while beside it, to the
      // figures' own column once under it.
      ctx.font = name();
      const said = "One reading of past data for an idea, not a forecast: any of it can change at any time.";
      wrap(ctx, said, foot32 + 25 > todayY + 4 ? reach : ex - todayEnd - 4).forEach((line, i) => put(line, ex + 4, foot32 + 37 + 16 * i, soft, "right"));
    } else if (o.laws && ends.length) {
      // The laws' spread by 2032 under the band's, the same two lines in their grey: the 2032 figures together.
      const top = foot32 + 17 + size;
      ctx.font = `700 ${Math.round(size * 0.8)}px ${display()}`, put(span(ends[0], ends.at(-1) ?? 0), ex + 4, top, soft, "right");
      ctx.font = name(), put(`${ends.length} published power laws`, ex + 4, top + 17, soft, "right");
    }
    // The dollar decades: over their rules where the chart has them, else in the gutter beside the plot.
    ctx.font = `11px ${sans()}`, (ctx.textBaseline = "alphabetic");
    for (let v = 10; v < y1; v *= 10) {
      if (v <= y0 || Y(v) < Math.max(under, pad.t + 8)) continue;
      if (o.rules) put(usdShort(v), pad.l + 6, Y(v) - 5, soft);
      else put(usdShort(v), pad.l - 6, Y(v) + 4, soft, "right");
    }
    yearsAlong(f, x0, x1);
  }
  draw();
  keep(box, draw);

  const hide = () => ((tip.style.display = "none"), layer.ctx.clearRect(0, 0, layer.w, layer.h));
  const point = (/** @type {PointerEvent} */ e) => {
    const { ctx, c, X, Y, D, w, h, pad, path, stroke } = layer;
    const r = over.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, d = Math.round(D(px));
    if (d < x0 || d > END32) return hide();
    ctx.clearRect(0, 0, w, h);
    const near = field.map((l) => ({ l, gap: Math.abs(Y(l.value(d)) - py) })).sort((a, b) => a.gap - b.gap)[0];
    let html;
    if (near && near.gap < 12 && Math.abs(Y(d <= latest ? floor[d] : low(d)) - py) > near.gap + 6) {
      path(near.l.value, x0, x1, 3), stroke(c.ink, 1.5);
      html = `<b>${named(near.l.law)}</b><br>${dated(d)}: ${usd(near.l.value(d))}`;
    } else {
      ctx.fillStyle = c.soft, ctx.fillRect(X(d), pad.t, 1, h - pad.t - pad.b);
      if (d <= latest) ctx.beginPath(), ctx.arc(X(d), Y(floor[d]), 4.5, 0, 7), (ctx.fillStyle = c.floor), ctx.fill();
      const guide = d >= from ? `Its trend's band ${span(...band(d))}` : "";
      html = `<b>${dated(d)}</b><br>${d <= latest ? `Floor ${usd(floor[d])} · price ${usd(close[d])}${guide ? "<br>" : ""}` : ""}${guide}`;
    }
    tip.innerHTML = html, (tip.style.display = "block");
    const left = px > w / 2;
    tip.style.left = left ? "" : `${px + 12}px`, (tip.style.right = left ? `${w - px + 12}px` : "");
  };
  // (A finger's lift fires pointerleave, so a touched name stays until the next touch lands off the chart.)
  over.addEventListener("pointermove", point), over.addEventListener("pointerdown", point);
  over.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
  document.addEventListener("pointerdown", (e) => e.target !== over && hide());
}

/** The floor's growth a year over four-year runs ending around 2017, as a span: the four years to 2017 start the day
 * before its 30% jump of 2 January 2013, so a day's shift moves that one rate from 200% to 181%. */
const early = (/** @type {Float64Array} */ floor) => {
  const near = Array.from({ length: 91 }, (_, i) => measured(floor, FROM - 45 + i)), tens = (/** @type {number} */ g) => Math.round(g * 10) * 10;
  return `${tens(Math.min(...near))}–${tens(Math.max(...near))}%`;
};

/**
 * The floor's growth a year over four years, with its trend's as a guide and every other law's, 2017 to 2032, drawn to
 * the canvas's edges: where it started and today written on the floor's line, where the trend ends on its own.
 * @param {HTMLElement} box @param {Growth} g @param {{ x0: number, x1: number }} o
 */
export function rateChart(box, g, o) {
  const canvas = /** @type {HTMLCanvasElement} */ (box.querySelector("canvas"));
  const draw = () => {
    const { floor, latest, law } = g, pad = PAD;
    const real = (/** @type {number} */ d) => measured(floor, d), trend = (/** @type {number} */ d) => growth(law, d);
    // (Tall enough for the floor's own first years, so its line is never cut at the top.)
    let top = 2.15;
    for (let d = FROM; d <= latest; d += 7) top = Math.max(top, real(d) * 1.08 || 0);
    const f = frame(canvas, { x0: o.x0, x1: o.x1, y0: 0, y1: top, log: false, pad }), { ctx, X, Y, path, stroke, w, c } = f;
    const ink = c.ink, soft = c.soft, main = c.floor, guide = c.guide, put = writer(ctx, w, c.paper);
    ctx.font = `11px ${sans()}`, (ctx.textBaseline = "alphabetic");
    // (A level the start's dot sits on keeps its tick, not its figure.)
    for (let v = 0.5; v < top; v += 0.5) {
      (ctx.fillStyle = c.rule), ctx.fillRect(0, Math.round(Y(v)), 10, 1);
      if (Math.abs(Y(v) - Y(real(FROM))) > 14 || X(FROM) > 70) put(pct(v), 14, Y(v) + 4, soft);
    }
    const laws = g.field.map((l) => (/** @type {number} */ d) => rate(l.value, d));
    for (const l of laws) path(l, FROM, END32, 7), stroke(c.field, 1);
    path(trend, FROM, latest, 3), stroke(guide, 1.5);
    path(trend, latest, END32, 3), stroke(guide, 1.5, [5, 4]);
    path(real, FROM, latest, 2), stroke(main, 2.75);
    for (const d of [FROM, latest]) ctx.beginPath(), ctx.arc(X(d), Y(real(d)), 4.5, 0, 7), (ctx.fillStyle = main), ctx.fill();
    ctx.beginPath(), ctx.arc(X(END32), Y(trend(END32)), 4, 0, 7), (ctx.fillStyle = guide), ctx.fill();
    const big = `700 ${w < 600 ? 22 : 30}px ${display()}`, small = `${w < 600 ? 11 : 12}px ${sans()}`, gap = w < 600 ? 15 : 18;
    ctx.font = big, put(early(floor), X(FROM) + 14, Y(real(FROM)) + 4, main);
    ctx.font = small, put("a year, to around 2017", X(FROM) + 14, Y(real(FROM)) + 4 + gap, soft);
    put("today", X(latest), Y(Math.min(real(latest), trend(latest))) + 22, ink, "center");
    ctx.font = big, put(pct(trend(END32)), X(END32) + 4, Y(trend(END32)) + (w < 600 ? 32 : 40), guide, "right");
    ctx.font = small, put("a year by 2032, if it keeps to its trend", X(END32) + 4, Y(trend(END32)) + (w < 600 ? 32 : 40) + gap, soft, "right");
    // The floor named over its line where it rides highest above every law's.
    const roof = (/** @type {number} */ d) => Math.max(trend(d), ...laws.map((l) => l(d)));
    let m = FROM + FOUR_YEARS;
    for (let d = m; d < latest - 400; d += 7) if (real(d) - roof(d) > real(m) - roof(m)) m = d;
    put("the floor", X(m) - 12, Y(real(m)) - 12, main);
    // The other laws, named over every line that runs under the name.
    const text = `${laws.length} published power laws`, left = Math.round(f.D(X(END32) + 4 - ctx.measureText(text).width));
    let y = Y(roof(left));
    for (let d = left; d <= latest; d += 7) y = Math.min(y, Y(real(d)));
    put(text, X(END32) + 4, y - 9, soft, "right");
    yearsAlong(f, o.x0, o.x1);
  };
  draw();
  keep(box, draw);
}

/**
 * Price over the floor by day, on a log scale where the floor is the level line at 1×: each settled bear-market low
 * ringed with its year, and today.
 * @param {HTMLElement} box @param {Growth} g @param {{ x0: number }} o
 */
export function meetChart(box, g, o) {
  const canvas = /** @type {HTMLCanvasElement} */ (box.querySelector("canvas"));
  const draw = () => {
    const { close, floor, latest } = g, pad = { ...PAD, l: PAD.l + GUTTER }, price = (/** @type {number} */ d) => close[d] / floor[d];
    let y0 = 1, y1 = 1;
    for (let d = o.x0; d <= latest; d++) (y0 = Math.min(y0, price(d))), (y1 = Math.max(y1, price(d)));
    // (Room past today for its label, under the floor for the lows' years and over the highest close for the price's name.)
    const x1 = latest + Math.round((latest - o.x0) * 0.04);
    const { ctx, X, Y, path, stroke, w, c } = frame(canvas, { x0: o.x0, x1, y0: Math.min(y0, 1) * 0.94, y1: y1 * 1.12, pad });
    const ink = c.ink, soft = c.soft, main = c.floor, put = writer(ctx, w, c.paper);
    ctx.font = `11px ${sans()}`, (ctx.textBaseline = "alphabetic");
    // (The multiples in a gutter of their own, as the hero's dollars, so price never runs through one; 1× is the floor.)
    for (const v of [1, 2, 4, 8, 16].filter((v) => v < y1)) {
      if (v > 1) (ctx.fillStyle = c.rule), ctx.fillRect(pad.l, Math.round(Y(v)), w - pad.l, 1);
      put(`${v}×`, pad.l - 6, Y(v) + 4, soft, "right");
    }
    path(price, o.x0, latest, 1), stroke(c.price, LINE_WIDTH);
    ctx.fillStyle = main, ctx.fillRect(pad.l, Math.round(Y(1)) - 1.5, X(latest) - pad.l, 3);
    ctx.font = `12px ${sans()}`;
    let peak = o.x0;
    for (let d = o.x0; d <= latest; d++) if (price(d) > price(peak)) peak = d;
    put("price", X(peak), Y(price(peak)) - 9, ink, "center");
    const lows = g.lows.filter((l) => !l.open && l.low >= o.x0);
    // (Named between the first two lows where there are two, clear of each low's year.)
    const mid = lows.length > 1 ? Math.round((lows[0].low + lows[1].low) / 2) : Math.round((o.x0 + latest) / 2);
    put("the floor", X(mid), Y(1) + 19, main, "center");
    // (Every ring before any year: the writer's halo leaves its own stroke set.)
    ctx.strokeStyle = ink, (ctx.lineWidth = 1.5);
    for (const { low } of lows) ctx.beginPath(), ctx.arc(X(low), Y(price(low)), 5, 0, 7), ctx.stroke();
    ctx.font = `11px ${sans()}`;
    for (const { low } of lows) put(String(dateOf(low).getUTCFullYear()), X(low), Y(Math.min(1, price(low))) + 19, soft, "center");
    ctx.beginPath(), ctx.arc(X(latest), Y(price(latest)), 4, 0, 7), (ctx.fillStyle = ink), ctx.fill();
    ctx.font = `11px ${sans()}`, put("today", X(latest), Y(Math.min(1, price(latest))) + 19, soft, "right");
  };
  draw();
  keep(box, draw);
}

/**
 * The floor's trend's end-of-2032 value as each monthly refit since 2016 put it, on log dollars: where it started, its
 * lowest and today's version marked and written.
 * @param {HTMLElement} box @param {Growth} g
 */
export function refitChart(box, g) {
  const canvas = /** @type {HTMLCanvasElement} */ (box.querySelector("canvas")), { moved } = g;
  const draw = () => {
    const ends = moved.map((m) => m.end), lo = Math.min(...ends), hi = Math.max(...ends), x0 = moved[0].cut, last = moved[moved.length - 1];
    // (Room past today for its figure, over the highest for its own and under the lowest for its.)
    const f = frame(canvas, { x0, x1: last.cut + Math.round((last.cut - x0) * 0.03), y0: lo / 2.4, y1: hi * 1.6, pad: { ...PAD, l: 6 } }), { ctx, X, Y, w, c } = f;
    const guide = c.guide, soft = c.soft, put = writer(ctx, w, c.paper);
    ctx.font = `11px ${sans()}`, (ctx.textBaseline = "alphabetic");
    // (The dollar decades written at the right edge, where the line has settled and runs clear of them.)
    for (let v = 1e5; v < hi * 1.6; v *= 10) (ctx.fillStyle = c.rule), ctx.fillRect(0, Math.round(Y(v)), w, 1), put(usdShort(v), w - 6, Y(v) - 5, soft, "right");
    ctx.beginPath();
    for (const m of moved) ctx.lineTo(X(m.cut), Y(m.end));
    (ctx.strokeStyle = guide), (ctx.lineWidth = 2), (ctx.lineJoin = "round"), ctx.stroke();
    const low = moved.reduce((a, b) => (b.end < a.end ? b : a));
    const big = `700 ${w < 600 ? 18 : 22}px ${display()}`, small = `600 12px ${sans()}`;
    /** @param {(typeof moved)[number]} m @param {string} said @param {CanvasTextAlign} align @param {number} dy */
    const mark = (m, said, align, dy) => {
      ctx.beginPath(), ctx.arc(X(m.cut), Y(m.end), 4, 0, 7), (ctx.fillStyle = guide), ctx.fill();
      const x = X(m.cut) + (align === "left" ? 8 : align === "right" ? -8 : 0), y = Y(m.end) + dy;
      ctx.font = big, put(usdShort(m.end), x, y, guide, align);
      ctx.font = small, put(said, x, y + 16, soft, align);
    };
    mark(moved[0], `fitted to ${SHORT.format(dateOf(moved[0].cut - 1))}`, "left", 6);
    mark(low, `its lowest, to ${SHORT.format(dateOf(low.cut - 1))}`, "left", 10);
    mark(last, "today's", "right", -30);
    yearsAlong(f, x0, last.cut);
  };
  draw();
  keep(box, draw);
}
