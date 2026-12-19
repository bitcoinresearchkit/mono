// @ts-check
// The Miners page. One idea to a section, each said in a sentence over one figure: the pools that found a time frame's
// blocks falling into the builders that wrote them, under a belt of the latest blocks; the same count over every time
// frame; and so on down. A new block's dot falls from its pool into its builder and the shares move.
import * as data from "./data.js";
import { belt } from "./belt.js";
import { flow } from "./flow.js";
import { ANTPOOL_TEMPLATES, apart, blocksOf, groupAt, mates, read, reading, templates, wholes } from "./groups.js";
import { auditLine, auditOf, faces, fold, later, near, part } from "./parts.js";
import { lineChart, share } from "./chart.js";
import { blockFacts, brand, el, frameSwitch, fullDate, grouped, live, logo, monthYear, NUMBER_WORDS, pct, plural, poolHref, short, svg } from "./kit.js";

/** @typedef {import("./groups.js").Builder} Builder */
/** @typedef {import("./groups.js").Frame} Frame */

const day = (/** @type {number} */ year, /** @type {number} */ month, /** @type {number} */ date) => Math.round((Date.UTC(year, month, date) - Date.UTC(2009, 0, 1)) / 864e5);

/** The builders ranked, each with what its latest blocks did against the expected ones. */
function board(/** @type {HTMLElement} */ host, /** @type {() => Frame} */ current) {
  return () => {
    const frame = current(), named = frame.builders.filter((b) => b.slug !== "unknown"), shown = leading(frame), said = wholes(frame), rows = [], last = named.findLast((b) => b.top);
    shown.forEach((b, i) => {
      const others = mates(b).length, sub = el("small", {}, `${grouped(b.blocks)} blocks`);
      auditOf(b).then((a) => a.n && sub.replaceChildren(auditLine(a)), console.error);
      rows.push(el("li", { className: `rank ${b.kind}` }, el("a", { className: "portrait", href: poolHref(b.slug), ariaLabel: `${i + 1}: ${b.name}${others ? ` and ${plural(others, "pool")} on its templates` : ""}, ${pct(b.share, 1)}` },
        el("span", { className: "n", ariaHidden: "true" }, String(i + 1)), logo(b.slug, b.name, "dark"), el("b", {}, b.name, others ? el("i", {}, ` + ${others}`) : null), el("strong", {}, said.get(b.slug) ?? pct(b.share)), sub)));
      if (b === last) rows.push(el("li", { className: "halfway" }, el("span", {}, "the top 2"), el("b", {}, pct(frame.topShare))));
    });
    const rest = 1 - shown.reduce((s, b) => s + b.share, 0), unknown = frame.pools.find((p) => p.slug === "unknown"), others = named.length - shown.length;
    if (rest > 0.0005) rows.push(el("li", { className: "rank rest" }, el("span", { className: "portrait plain" }, el("b", {}, others ? plural(others, "other") : "No known pool"), el("strong", {}, pct(rest, 1)), unknown && others ? el("small", {}, `and ${pct(unknown.share)} with no known pool`) : null)));
    host.replaceChildren(...rows);
  };
}

/** The closest calls: each of the three pools that came nearest to half in a calendar month, and the builders' peak. */
function moments(/** @type {Awaited<ReturnType<typeof data.lifespans>>} */ life, /** @type {Awaited<ReturnType<typeof data.history>>} */ history, /** @type {Map<string, string>} */ names, /** @type {number} */ from) {
  /** @type {Map<string, { share: number, month: number }>} */
  const best = new Map();
  // (From 2011: before, most blocks carry no pool's mark, so a month's largest pool says little.)
  life.leaders.forEach((m, month) => month >= 24 && m.slug !== "unknown" && m.share > (best.get(m.slug)?.share ?? 0) && best.set(m.slug, { share: m.share, month }));
  const pools = [...best].sort((a, b) => b[1].share - a[1].share).slice(0, 3).map(([slug, m]) => ({ at: Date.UTC(2009, m.month, 1), who: names.get(slug) ?? slug, text: `alone found ${pct(m.share)} of the month's blocks.`, href: poolHref(slug) }));
  const peak = Math.max(...history.builders2.slice(from)), peakDay = history.builders2.indexOf(peak, from);
  const all = [...pools, { at: +data.dayDate(history.start + peakDay), who: "Two builders", text: `wrote up to ${pct(peak)} of 30 days' blocks, the most since pools began sharing AntPool's templates.`, href: "" }].sort((a, b) => a.at - b.at);
  return el("ol", { className: "moments" }, all.map((m) => el("li", {}, el("time", {}, monthYear(new Date(m.at))), el("p", {}, m.href ? el("a", { href: m.href }, m.who) : el("b", {}, m.who), ` ${m.text}`))));
}

/** What a block's template decides, each read block by block. `steps`: the series is a running count. */
const THINGS = [
  { name: "P2A spent", short: "P2A in", id: "p2a_input_count", count: "p2a_input_count_cumulative", steps: false, did: "spend a pay-to-anchor output" },
  { name: "P2A created", short: "P2A out", id: "p2a_output_count", count: "p2a_output_count_cumulative", steps: false, did: "create a pay-to-anchor output" },
  { name: "Ephemeral dust", short: "Dust", id: "ephemeral_dust_spending_tx_count_cumulative", count: "ephemeral_dust_spending_tx_count_cumulative", steps: true, did: "mine a spend of ephemeral dust" },
  { name: "BIP-54 locktime", short: "BIP 54", id: "bip54_coinbase_locktime_block_count_cumulative", count: "bip54_coinbase_locktime_block_count_cumulative", steps: true, did: "follow BIP-54's coinbase locktime rule" },
  { name: "BIP-110 signal", short: "BIP 110", id: "version_bit_4_block_count_cumulative", count: "version_bit_4_block_count_cumulative", steps: true, did: "signal BIP-110 on version bit 4" },
];
/** Version bit 4 meant nothing before BIP-110 was given it. */
const BIP110_FROM = day(2025, 11, 3);
const RECENT = 2016;
/** About a screen ahead. */
const SCREEN = "100% 0px";

/**
 * What each builder's recent blocks let in: of its blocks among the last 2,016, the share that did each thing, with
 * the pools always on a builder's templates under it. For now counted here: the server would serve these counts per pool.
 */
async function habits(/** @type {Map<string, string>} */ names) {
  const [pool, ...columns] = await data.bulk(["block_pool", ...THINGS.map((t) => t.id)], "height", `&start=-${RECENT + 1}`);
  const slugs = /** @type {string[]} */ (pool.data.slice(1)), did = columns.map((c, t) => c.data.slice(1).map((v, i) => (THINGS[t].steps ? v - c.data[i] : v) > 0));
  /** @typedef {{ slug: string, name: string, blocks: number, counts: number[], members?: Map<string, Tally> }} Tally */
  const tally = (/** @type {string} */ slug, /** @type {string} */ name) => /** @type {Tally} */ ({ slug, name, blocks: 0, counts: THINGS.map(() => 0) });
  const nameOf = (/** @type {string} */ slug) => (slug === "unknown" ? "No known pool" : (names.get(slug) ?? slug));
  /** @type {Map<unknown, Tally>} a row to a pool, or to a group's pools together */
  const rows = new Map(), all = tally("", "Every block");
  const rowOf = (/** @type {Map<unknown, Tally>} */ map, /** @type {unknown} */ key, /** @type {string} */ slug) => map.get(key) ?? /** @type {Tally} */ (map.set(key, tally(slug, nameOf(slug))).get(key));
  slugs.forEach((slug, i) => {
    const group = groupAt(slug, pool.start + 1 + i), row = rowOf(rows, group ?? slug, group?.builder ?? slug);
    for (const line of [all, row, ...(group ? [rowOf((row.members ??= new Map()), slug, slug)] : [])]) line.blocks++, did.forEach((column, t) => column[i] && line.counts[t]++);
  });
  // (Named as the chart names it: a builder and the other pools found on its templates. One pool is no group.)
  for (const row of rows.values()) if (row.members) row.members.size > 1 ? (row.name += ` + ${row.members.size - 1}`) : delete row.members;
  const sorted = [...rows.values()].sort((a, b) => b.blocks - a.blocks), shown = sorted.filter((r) => r.blocks >= RECENT / 100), others = sorted.filter((r) => !shown.includes(r));
  const rest = others.reduce((sum, r) => ((sum.blocks += r.blocks), r.counts.forEach((n, t) => (sum.counts[t] += n)), sum), tally("", plural(others.length, "other")));
  const line = (/** @type {Tally} */ r, cls = "") => el("tr", { className: cls }, el("th", { scope: "row" }, r.slug && r.slug !== "unknown" ? el("a", { href: poolHref(r.slug) }, r.name) : r.name, el("small", {}, grouped(r.blocks))),
    r.counts.map((n) => el("td", { style: { "--part": String(n / r.blocks) } }, n ? pct(n / r.blocks) : "–")));
  return el("div", { className: "card table habits" }, el("table", {},
    el("thead", {}, el("tr", {}, el("th", {}, "Builder", el("small", {}, "blocks")), THINGS.map((t) => el("th", {}, el("span", { className: "wide" }, t.name), el("span", { className: "narrow" }, t.short))))),
    el("tbody", {}, line(all, "all"), shown.flatMap((r) => [line(r), ...[...(r.members?.values() ?? [])].filter((m) => m.blocks >= 10).sort((a, b) => b.blocks - a.blocks).map((m) => line(m, "member"))]), others.length ? line(rest) : null)));
}

/** The first block to do each thing, and the pool that found it. */
async function firsts(/** @type {Awaited<ReturnType<typeof data.history>>} */ history, /** @type {Map<string, string>} */ names) {
  // (One ask each: the bulk route's cap per ask is about three series over the whole chain.)
  const found = await Promise.all(THINGS.map(async (t) => {
    const count = await data.get(`/api/series/${t.count}/day1`), days = /** @type {number[]} */ (count.data);
    const from = t.id.startsWith("version_bit_4") ? BIP110_FROM - count.start : 0, before = from > 0 ? days[from - 1] : 0, at = days.findIndex((v, i) => i >= from && v > before);
    if (at < 0) return null;
    // (The day's blocks, and the one before them for a running count's first step.)
    const dayAt = count.start + at - history.start, start = Math.max(0, (dayAt > 0 ? history.heights[dayAt - 1] : 0) - 1), [pool, series] = await data.bulk(["block_pool", t.id], "height", `&start=${start}&end=${history.heights[dayAt]}`);
    const i = /** @type {number[]} */ (series.data).findIndex((v, j) => j > 0 && (t.steps ? v - series.data[j - 1] : v) > 0);
    return i < 0 ? null : { t, height: start + i, slug: /** @type {string} */ (pool.data[i]), date: data.dayDate(count.start + at) };
  }));
  return el("ol", { className: "moments" }, found.filter((x) => x !== null).sort((a, b) => a.height - b.height).map((x) => el("li", {}, el("time", {}, monthYear(x.date)),
    el("p", {}, x.slug === "unknown" ? el("b", {}, "A miner with no known pool") : el("a", { href: poolHref(x.slug) }, names.get(x.slug) ?? x.slug), ` was the first to ${x.t.did}, in block `, el("a", { href: `/explorer/block/${x.height}` }, grouped(x.height)), "."))));
}

/** Every block whose miner claimed less than it was owed: a dot by its day and its sum, and the list of them. */
async function unclaimed(/** @type {Awaited<ReturnType<typeof data.history>>} */ history, /** @type {Map<string, string>} */ names, /** @type {() => Promise<string[]>} */ blockPools) {
  const [lostOn, lost] = await Promise.all([data.get("/api/series/unclaimed_rewards/day1"), data.get("/api/series/unclaimed_rewards_cumulative/height/latest")]), tip = /** @type {number} */ (history.heights.at(-1));
  const dayStart = (/** @type {number} */ d) => (d <= history.start ? 0 : (history.heights[d - 1 - history.start] ?? tip));
  // (Only the days with a reward left unclaimed are read block by block; days less than a difficulty period apart are read together.)
  /** @type {[number, number][]} */
  const ranges = [];
  // (Only the days before genesis have no total: a gap after the first total is an error, not a zero.)
  let begun = false;
  /** @type {(number | null)[]} */ (lostOn.data).forEach((dayLost, i) => {
    if (dayLost == null && begun) throw new Error(`miners: unclaimed_rewards/day1 has no total at day ${lostOn.start + i}`);
    begun ||= dayLost != null;
    if (!dayLost) return;
    const from = dayStart(lostOn.start + i), to = dayStart(lostOn.start + i + 1), last = ranges.at(-1);
    if (last && from - last[1] <= 2016) last[1] = to;
    else ranges.push([from, to]);
  });
  /** @type {{ height: number, btc: number, slug: string }[]} */
  const blocks = [];
  const [slugs, ...lefts] = await Promise.all([blockPools(), ...ranges.map(([from, to]) => data.byHeight("unclaimed_rewards", from, to))]);
  lefts.forEach((left, r) => /** @type {number[]} */ (left).forEach((btc, i) => btc && blocks.push({ height: ranges[r][0] + i, btc, slug: slugs[ranges[r][0] + i] })));
  const dayOf = (/** @type {number} */ height) => {
    let low = 0, high = history.heights.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (history.heights[middle] > height) high = middle;
      else low = middle + 1;
    }
    return history.start + low;
  };
  const days = history.start + history.heights.length, across = (/** @type {number} */ d) => `${((d / days) * 100).toFixed(2)}%`, up = (/** @type {number} */ sats) => `${(100 - (Math.log10(sats) / 9.5) * 100).toFixed(2)}%`;
  const years = [];
  for (let year = 2010; day(year, 0, 1) < days; year += 2) years.push(svg("text", { x: across(day(year, 0, 1)), y: "100%", dy: 16, "text-anchor": "middle" }, String(year)));
  const figure = el("figure", { className: "dots" }, svg("svg", { role: "img", "aria-label": `${grouped(blocks.length)} blocks that left coins unclaimed, each by its day and its sum` },
    .../** @type {[number, string][]} */ ([[1, "1 sat"], [1e3, "1,000 sats"], [1e6, "0.01 ₿"], [1e9, "10 ₿"]]).flatMap(([sats, label]) => [svg("line", { x1: 0, x2: "100%", y1: up(sats), y2: up(sats) }), svg("text", { x: 0, y: up(sats), dy: -5 }, label)]),
    ...blocks.map((b) => svg("circle", { cx: across(dayOf(b.height)), cy: up(Math.max(1, Math.round(b.btc * 1e8))), r: 2.5 })), ...years));
  const orders = { Largest: [...blocks].sort((a, b) => b.btc - a.btc || b.height - a.height), Latest: [...blocks].sort((a, b) => b.height - a.height) }, list = el("div", { className: "card table" });
  let order = /** @type {keyof typeof orders} */ ("Largest"), every = false;
  const render = () => list.replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, ["Block", "Pool", "Left unclaimed"].map((h) => el("th", {}, h)))),
    el("tbody", {}, (every ? orders[order] : orders[order].slice(0, 10)).map((b) => el("tr", {}, el("td", {}, el("a", { href: `/explorer/block/${b.height}` }, grouped(b.height)), el("small", {}, fullDate(data.dayDate(dayOf(b.height))))),
      el("td", {}, b.slug === "unknown" ? "No known pool" : el("a", { href: poolHref(b.slug) }, names.get(b.slug) ?? b.slug)), el("td", {}, `${b.btc.toFixed(8)} ₿`))))),
    every || blocks.length <= 10 ? "" : el("button", { type: "button", className: "more", onclick: () => ((every = true), render()) }, `Show all ${grouped(blocks.length)}`));
  render();
  return [el("h2", {}, `${lost.toFixed(8)} ₿ was left unclaimed, by ${plural(blocks.length, "block")}.`), el("p", { className: "sub" }, "A miner may claim less than it's owed, and what's left is gone for good. Each dot is a block: across by the day it was found, up by how much it left."), figure,
    el("details", { className: "fold" }, el("summary", {}, `The ${grouped(blocks.length)} blocks`), el("div", { className: "tools" }, el("div", { className: "frames", role: "radiogroup", ariaLabel: "Order" }, /** @type {const} */ (["Largest", "Latest"]).map((name, n, all) => el("button", { type: "button", role: "radio", ariaChecked: String(!n), onclick: (/** @type {Event} */ event) => {
      for (const b of /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (event.currentTarget).parentElement).children) b.setAttribute("aria-checked", String(b === event.currentTarget));
      (order = all[n]), render();
    } }, name)))), list)];
}

/** The builders the ranking lists. */
const leading = (/** @type {Frame} */ frame) => frame.builders.filter((b) => b.slug !== "unknown").slice(0, 7);

/** Every time frame as one bar, split as the chart's blocks are, with what its two largest builders wrote. */
function everyFrame(/** @type {Frame[]} */ frames) {
  return el("div", { className: "frames-all" }, el("div", { className: "row scale", ariaHidden: "true" }, el("span"), el("span", { className: "half" }, "half"), el("span")), frames.map((f) => {
    // (Builders under 2% are one segment: each segment is parted by a line, and a run of hairlines reads as a gap.)
    const named = f.builders.filter((b) => b.slug !== "unknown"), wide = named.filter((b) => b.share >= 0.02), tail = named.slice(wide.length).reduce((sum, b) => sum + b.blocks, 0), unknown = f.builders.find((b) => b.slug === "unknown");
    // (The two largest in one colour, whoever they are: the bar is about how much two wrote, not which two.)
    const segment = (/** @type {Builder} */ b, /** @type {string} */ cls) => el("i", { className: cls, style: { "flex-grow": b.blocks }, title: `${b.group ? templates(b) : b.name}: ${pct(b.share, 1)}` });
    return el("div", { className: "row" }, el("span", { className: "when" }, f.label === "All" ? "All time" : f.label),
      el("div", { className: "split", role: "img", ariaLabel: `${f.said}: 2 ${f.key === "all" ? "pools found" : "builders wrote"} ${pct(f.topShare)}` }, wide.map((b, i) => segment(b, i < 2 ? "lead" : "rest")), tail > 0 && el("i", { className: "rest", style: { "flex-grow": tail } }), unknown && segment(unknown, "unknown")),
      el("b", { className: "count" }, pct(f.topShare)));
  }));
}

/** All pools, each a line from its first block to its last, once `life` has read them. */
function directory(/** @type {data.Pool[]} */ pools, /** @type {() => Promise<ReturnType<typeof data.lifespans>>} */ life) {
  const list = el("ol", { className: "pools" }), find = el("input", { type: "search", placeholder: `Find one of ${pools.length} pools`, ariaLabel: "Find a pool", autocomplete: "off" });
  /** @type {Awaited<ReturnType<typeof data.lifespans>> | undefined} */
  let spans, order = "blocks";
  const sorts = /** @type {const} */ ([["blocks", "Most blocks"], ["first", "First block"], ["name", "A to Z"]]);
  const buttons = sorts.map(([key, label]) => el("button", { type: "button", role: "radio", ariaChecked: String(key === order), onclick: () => ((order = key), buttons.forEach((b, i) => b.setAttribute("aria-checked", String(sorts[i][0] === key))), draw()) }, label));
  function draw() {
    const q = find.value.trim().toLowerCase(), days = spans?.days ?? 1;
    const rows = pools.filter((p) => p.name.toLowerCase().includes(q)).sort((a, b) => (order === "name" ? a.name.localeCompare(b.name) : order === "first" && spans ? (spans.spans.get(a.slug)?.first ?? 0) - (spans.spans.get(b.slug)?.first ?? 0) : b.blocks - a.blocks));
    list.replaceChildren(...rows.map((p) => {
      const span = spans?.spans.get(p.slug), alive = span && span.last > days - 30;
      return el("li", {}, el("a", { href: poolHref(p.slug) }, logo(p.slug, p.name), el("span", { className: "name" }, p.name),
        el("span", { className: `life${alive ? " alive" : ""}`, title: span ? `${monthYear(data.dayDate(span.first))} to ${alive ? "today" : monthYear(data.dayDate(span.last))}` : null }, span && el("i", { style: { left: `${(span.first / days) * 100}%`, width: `max(2px, ${((span.last - span.first) / days) * 100}%)` } })),
        el("b", {}, short(p.blocks))));
    }));
    list.dataset.empty = rows.length ? "" : "No pool by that name.";
  }
  find.addEventListener("input", draw);
  draw();
  near(list, SCREEN).then(life).then((l) => ((spans = l), draw()));
  return el("div", { className: "directory" }, el("div", { className: "tools" }, find, el("div", { className: "frames", role: "radiogroup", ariaLabel: "Order" }, buttons)),
    el("div", { className: "scale", ariaHidden: "true" }, el("span", {}), el("span", { className: "years" }, [2009, 2013, 2017, 2021, 2025].map((y) => el("i", { style: { left: `${((Date.UTC(y, 0, 1) - Date.UTC(2009, 0, 1)) / (Date.now() - Date.UTC(2009, 0, 1))) * 100}%` } }, String(y)))), el("span", {}, "blocks")), list);
}

export async function main(/** @type {HTMLElement} */ app) {
  // OCEAN is named here because the server doesn't yet say which pools let a miner write its own template.
  let [frames, latest, history, sv2, ocean, profiles] = await Promise.all([read(), data.blocks(), data.history(), data.get("/api/series/stratum_v2_tagged_block_count_cumulative/height/latest"), data.get("/api/series/pool_ocean_block_share_1m/day1?start=-730"), data.get("/miners/pools.json"), faces()]);
  let key = "1w";
  const current = () => /** @type {Frame} */ (frames.find((f) => f.key === key));
  const names = new Map(frames[4].pools.map((p) => [p.slug, p.name])), from = 730, pools = frames[4].pools.filter((p) => p.slug !== "unknown");
  const say = el("h1", { className: "finding" }), flowHost = el("div", {}), behind = el("div", { className: "behind" }), boardSays = el("h2", {}), luckySays = el("h2", {}), ranks = el("ol", { className: "ranks" }), lucky = el("div", { className: "card lucky" }), audited = el("p", { className: "note" }), historyHost = el("div", {}), calls = el("div", { className: "calls" }), oceanHost = el("div", {});
  const figure = flow(flowHost, current), ranked = board(ranks, current), opening = belt(latest, data.blocks, profiles);
  /** @type {Promise<string[]> | undefined} */
  let poolsRead;
  /** @type {Promise<ReturnType<typeof data.lifespans>> | undefined} */
  let lifespans;
  // Every block's pool, the whole chain's: half a megabyte, read once, when the first part drawn from it nears the
  // screen. (The server would answer each pool's span in a few hundred bytes.)
  // (A failed read is tried again by the next part that needs it, not kept failed.)
  const blockPools = () => (poolsRead ??= data.byHeight("block_pool", 0, /** @type {number} */ (history.heights.at(-1))).catch((error) => ((poolsRead = undefined), Promise.reject(error))));
  const life = () => (lifespans ??= blockPools().then((slugs) => data.lifespans(slugs, history.heights)).catch((error) => ((lifespans = undefined), Promise.reject(error))));
  function draw(morph = false) {
    const frame = current();
    const noun = frame.key === "all" ? "pool" : "builder", verb = frame.key === "all" ? "found" : "wrote", of = blocksOf(frame);
    say.textContent = `Two ${noun}s ${verb} ${pct(frame.topShare)} of ${of}.`;
    behind.replaceChildren(el("p", { className: "note" }, ...(frame.key === "all"
      ? ["All time counts every pool alone: who mines on whose templates is only counted from July 2022."]
      : ["A builder writes a block's template, and so decides what goes in it. ", ...reading()])));
    figure(morph), ranked();
    // (The latest blocks stand by the last week's builders, whatever time frame the chart shows.)
    opening.paint(frames[1]);
    const shown = leading(frame);
    const held = shown.reduce((sum, b) => sum + b.share, 0);
    // (Never "100%" while another builder wrote a block.)
    boardSays.textContent = `${NUMBER_WORDS[shown.length] ?? shown.length} ${noun}s ${verb} ${pct(held, held > 0.995 && held < 1 ? 1 : 0)} of ${of}.`;
  }
  function always() {
    const shares = frames.slice(0, 4).map((f) => f.topShare), low = Math.min(...shares), high = Math.max(...shares);
    luckySays.textContent = `Over a day, a week, a month or a year, the two largest builders wrote ${pct(low) === pct(high) ? pct(low) : `${pct(low)} to ${pct(high)}`}.`;
    lucky.replaceChildren(everyFrame(frames));
  }
  near(calls, SCREEN).then(life).then((l) => calls.replaceChildren(el("p", { className: "label" }, "The closest calls"), moments(l, history, names, from)));
  Promise.all(leading(frames[1]).map(auditOf)).then((list) => audited.replaceChildren(`Each builder's latest hundred blocks, since ${fullDate(new Date(Math.min(...list.filter((a) => a.n).map((a) => a.since)) * 1000))}. Every builder runs a little under on fees, most likely because its template is a few seconds older than ours: read a gap against the others', not against zero.`), console.error);
  // (A day with no share is a gap in the line, not a 0; the words and the scale read the days that have one.)
  const oceanShare = /** @type {(number | null)[]} */ (ocean.data).map((v) => (v === null ? null : v / 100)), oceanKnown = /** @type {number[]} */ (oceanShare.filter((v) => v !== null)), oceanLast = oceanShare.findLastIndex((v) => v !== null), noPool = frames[2].pools.find((p) => p.slug === "unknown")?.share ?? 0, list = directory(pools, life);
  list.classList.add("capped");
  app.replaceChildren(
    el("header", { className: "bar" }, brand(false)),
    el("main", {},
      opening.node,
      el("section", { className: "first" }, el("div", { className: "shelf-head" }, say, frameSwitch(frames, current(), (f) => ((key = f.key), draw()))), el("div", { className: "machine" }, flowHost), behind),
      part("Every time frame", luckySays, "Each time frame as one bar: the two largest in white, all under 2% as one, blocks no pool tagged hatched. All time counts every pool alone: who mines on whose templates is only counted from July 2022.", lucky),
      part("The builders, ranked", boardSays, "Match and fees: their blocks against the ones Bitview's node expected at the time.", el("div", { className: "board" }, ranks, audited)),
      part("What a template decides", el("h2", {}, "A template is a set of choices."), `Of each builder's blocks among the last ${grouped(RECENT)}, about two weeks, the share that did each thing. The pools on a builder's templates stand under it. ${apart().join(" ")}`,
        later(() => habits(names)), fold("The first to do each", () => firsts(history, names))),
      part("Since 2011", el("h2", {}, `It was as much as ${pct(Math.max(...history.builders2.slice(from)))} in early 2023.`), `The share of each 30 days' blocks from the two largest pools of each day, and from the two largest builders once pools began mining on AntPool's templates. ${ANTPOOL_TEMPLATES}`, historyHost, calls),
      part("The way out", el("h2", {}, `${pct(/** @type {number} */ (oceanShare[oceanLast]), 1)} of ${oceanLast === oceanShare.length - 1 ? "the month's" : `the 30 days' to ${fullDate(data.dayDate(history.start + history.heights.length - oceanShare.length + oceanLast))}`} blocks came from OCEAN, the pool whose miners can write their own templates.`), "Blocks don't say yet whose template they were built on, so this is only a sign: how many of OCEAN's miners did isn't on-chain.",
        el("div", { className: "card chart-card" }, el("span", { className: "label" }, "OCEAN's share of each 30 days' blocks"), oceanHost,
          el("p", { className: "note" }, `${grouped(sv2)} blocks have ever tagged themselves as mined over Stratum V2, which lets a miner declare its own block. ${pct(noPool, 1)} of the month's blocks carry no pool's mark: solo miners, and pools Bitview can't name.`))),
      part("All pools", el("h2", {}, `${grouped(pools.length)} pools have found a block. ${grouped(frames[1].pools.filter((p) => p.slug !== "unknown").length)} found one in the last week.`), "Each from its first block to its last.", list,
        el("button", { type: "button", className: "more", onclick: (/** @type {Event} */ event) => (list.classList.remove("capped"), /** @type {HTMLElement} */ (event.currentTarget).remove()) }, `Show all ${grouped(pools.length)}`)),
      el("section", { id: "unclaimed" }, el("p", { className: "kicker" }, "Left unclaimed"), later(() => unclaimed(history, names, blockPools))),
    ),
  );
  opening.start();
  // (The builders' line drawn from the day before it leaves the pools': the same till then, it would only hide theirs.)
  const topPools = history.top2.slice(from), topBuilders = history.builders2.slice(from), parted = topBuilders.findIndex((v, i) => v !== topPools[i]);
  lineChart(historyHost, { start: history.start + from, series: [{ name: "2 largest pools", tone: "ink", values: topPools }, { name: "2 largest builders", tone: "shared", values: topBuilders.map((v, i) => (i < parted - 1 ? NaN : v)) }], max: 0.8, format: share, rule: 0.5, height: 260,
    notes: [{ day: day(2013, 11, 15), text: "GHash.IO and BTC Guild" }, { day: day(2022, 6, 1), text: "AntPool's templates, shared" }] });
  lineChart(oceanHost, { start: history.start + history.heights.length - oceanShare.length, series: [{ name: "OCEAN's share of blocks", tone: "shared", values: oceanShare }], max: Math.max(0.05, Math.ceil(Math.max(...oceanKnown) * 50) / 50), format: share, area: true, height: 200 });
  draw(), always();
  live(async () => {
    const fresh = await data.blocks(), block = blockFacts(fresh[0]);
    // The block takes its place at the belt's start, then falls from its pool to its builder while the new shares are
    // read; as it lands the shares move and the builder lights.
    [frames] = await Promise.all([read(), opening.add(fresh).then(() => figure.drop(block.slug))]);
    draw(true), figure.land(block.slug), always();
  }, latest[0].height);
}
