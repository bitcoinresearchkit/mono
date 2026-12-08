// @ts-check
// The page of one pool: the same figure with that pool's ribbon in white, then what is published of the
// pool, fact by fact, and what isn't.
import * as data from "./data.js";
import { flow } from "./flow.js";
import { apartOf, blocksOf, evidence, kinds, listed, mates, partOf, placesOf, read, reading, templatesOf, under, whose } from "./groups.js";
import { audit, faces, matchText, part, signed } from "./parts.js";
import { lineChart, share } from "./chart.js";
import { blockFacts, brand, btc, el, frameSwitch, fullDate, grouped, hashrate, live, monthYear, pct, plural, poolFacts, svg, when } from "./kit.js";

/** @typedef {import("./groups.js").Frame} Frame */

/**
 * A pool's last blocks, oldest first, each a bar hanging from the expected block: how far its fees stood from what
 * Bitview's node expected, yellow where the block held under 90% of it. One block is read out under the bars: the
 * newest, or the one pointed at. For now read from the pool's last hundred blocks.
 */
function skyline(/** @type {any[]} */ found) {
  const UP = 0.04, DOWN = 0.25, LINE = (UP / (UP + DOWN)) * 100, y = (/** @type {number} */ gap) => Math.max(0, Math.min(100, LINE - (gap / (UP + DOWN)) * 100));
  const plot = svg("svg", { viewBox: `0 0 ${Math.max(found.length, 1)} 100`, preserveAspectRatio: "none", "aria-hidden": "true" }), readout = el("p", { className: "readout" });
  const blocks = [...found].reverse().map((raw) => ({ ...blockFacts(raw), gap: raw.extras?.expectedFees > 0 && raw.extras.matchRate != null ? raw.extras.totalFees / raw.extras.expectedFees - 1 : null }));
  const bars = blocks.map((b, i) => {
    const to = b.gap == null ? LINE : y(b.gap), top = Math.min(LINE, to), tall = Math.max(1.5, Math.abs(to - LINE));
    return svg("rect", { class: b.gap == null ? "none" : b.match != null && b.match < 90 ? "low" : "", x: i + 0.12, width: 0.76, y: b.gap != null && b.gap > 0 ? LINE - tall : top, height: tall });
  });
  plot.append(...bars);
  let at = -1;
  const pick = (/** @type {number} */ i) => {
    const next = Math.max(0, Math.min(blocks.length - 1, i)), b = blocks[next];
    if (!b || next === at) return;
    bars[at]?.classList.remove("on"), bars[next].classList.add("on"), (at = next);
    readout.replaceChildren(el("a", { href: `/explorer/block/${b.height}` }, `Block ${grouped(b.height)}`), el("span", {}, when(b.time)), el("span", {}, b.gap == null ? "found before the audit began" : `${matchText(/** @type {number} */ (b.match))} match · fees ${signed(b.gap)}`), el("span", {}, `${grouped(b.txs)} txs`));
    host.setAttribute("aria-valuenow", String(next + 1)), host.setAttribute("aria-valuetext", `Block ${grouped(b.height)}${b.gap == null ? "" : `, fees ${signed(b.gap)} against the expected block`}`);
  };
  const host = el("div", { className: "bars", tabIndex: 0, role: "slider", ariaLabel: "Its latest blocks, oldest first", ariaValueMin: "1", ariaValueMax: String(blocks.length),
    onpointermove: (/** @type {PointerEvent} */ event) => pick(Math.floor(((event.clientX - plot.getBoundingClientRect().left) / plot.clientWidth) * blocks.length)),
    onpointerdown: (/** @type {PointerEvent} */ event) => pick(Math.floor(((event.clientX - plot.getBoundingClientRect().left) / plot.clientWidth) * blocks.length)),
    onkeydown: (/** @type {KeyboardEvent} */ event) => (event.key === "ArrowLeft" || event.key === "ArrowRight") && (event.preventDefault(), pick(at + (event.key === "ArrowLeft" ? -1 : 1))) },
    el("span", { className: "scale", style: { top: `${LINE}%` } }, "expected fees"), el("span", { className: "scale end" }, `−${DOWN * 100}% or more`), plot);
  pick(blocks.length - 1);
  return el("div", { className: "card skyline" }, host, readout, el("p", { className: "key" }, el("span", {}, el("i", {}), "a block"), el("span", {}, el("i", { className: "low" }), "held under 90% of the expected block"), el("span", {}, el("i", { className: "none" }), "found before the audit began")));
}

/** What each pool says of itself and what is reported of it, each fact with its source, kept beside the page until the server holds it. */
const profile = (/** @type {string} */ slug) => data.get("/miners/pools.json").then((all) => all[slug] ?? {});
/** @typedef {{ value: string, source?: string, date?: string } | null | undefined} Told a fact someone published, or nothing */

export async function pool(/** @type {HTMLElement} */ app, /** @type {string} */ slug) {
  let [p, frames, r, tip, told] = await Promise.all([data.pool(slug), read(), data.runs(slug), data.get("/api/blocks/tip/height"), profile(slug), faces()]);
  let key = "1w", newest = p.found[0]?.height ?? 0;
  const f = poolFacts(p), current = () => /** @type {Frame} */ (frames.find((x) => x.key === key)), say = el("h1", { className: "finding" }), flowHost = el("div", {}), shareHost = el("div", {}), paidHost = el("div", {}), against = el("div", {});
  const figure = flow(flowHost, current, slug), a = audit(p.found);
  const rank = (/** @type {Frame} */ fr) => fr.pools.filter((x) => x.slug !== "unknown").findIndex((x) => x.slug === slug) + 1;
  const [place, ...earlier] = placesOf(slug), apart = partOf(slug), week = under(frames[1], slug), builder = place?.group.builder, names = new Map(frames[4].pools.map((x) => [x.slug, x.name]));
  // (A template no pool is shown to write is said by who shares it.)
  const on = (/** @type {import("./groups.js").Group} */ group) => (group.builder ? templatesOf(group) : `a template shared with ${listed([...Object.keys(group.members).filter((x) => x !== slug).map((x) => ({ name: names.get(x) ?? x })), ...(group.also ?? []).map((name) => ({ name }))])}`);
  const mines = (/** @type {typeof place} */ { group, span: [start, end] }) => (end ? `It mined on ${on(group)} until block ${grouped(end - 1)}.` : `It mines on ${on(group)}${start ? `, counted from block ${grouped(start)}` : ""}.`);
  const builds = !place || (builder === slug && !(week && mates(week).length)) ? "It writes its own templates, as far as is seen."
    : builder === slug && week ? `It writes the templates ${plural(mates(week).length, "more pool")} mine on.`
    : mines(place);
  function draw(morph = false) {
    const frame = current(), share = frame.pools.find((x) => x.slug === slug)?.share ?? 0, b = under(frame, slug), others = b ? mates(b) : [];
    // (A pool that joined or left a group within the time frame has no one template to name for all its blocks.)
    const changed = frame.builders.flatMap((x) => x.members ?? [x]).some((x) => x.slug === slug && x.past);
    const me = el("b", { className: kinds(frame).get(slug) ?? "rest" }, f.name), of = blocksOf(frame);
    say.replaceChildren(...(!share ? [me, ` found none of ${of}.${f.lastBlock ? ` Its last was in ${monthYear(new Date(f.lastBlock.time * 1000))}.` : ""}`]
      : frame.key === "all" || changed ? [me, ` found ${pct(share, 1)} of ${of}.`]
      : b?.group && b.slug !== slug ? [me, ` found ${pct(share, 1)} of ${of}, on `, ...whose(b), "."]
      : b?.group?.builder && others.length ? [me, ` writes the templates ${plural(others.length, "more pool")} mine on: ${pct(b.share)} of ${of}.`]
      : place && !builder ? [me, ` found ${pct(share, 1)} of ${of}, on ${on(place.group)}.`]
      : [me, ` found ${pct(share, 1)} of ${of}, on its own templates.`]));
    figure(morph);
  }
  const fact = (/** @type {string} */ label, /** @type {string | Node | (string | Node | null)[]} */ value) => el("div", {}, el("dt", {}, label), el("dd", {}, value));
  /** A published fact with where it was read, or, when it isn't published, what it would have said (`what`). */
  const said = (/** @type {string} */ label, /** @type {string} */ what, /** @type {Told} */ t) => (t?.value ? el("div", {}, el("dt", {}, label), el("dd", { className: "told" }, t.value, t.source ? el("a", { className: "src", href: t.source, rel: "noopener" }, new URL(t.source).hostname.replace(/^www\./, ""), t.date ? `, ${monthYear(new Date(t.date))}` : "") : null)) : what);
  /** A sheet of facts, and in one line under them what isn't published: that is information too. */
  const sheet = (/** @type {(Node | string | null)[]} */ ...rows) => {
    const missing = rows.filter((row) => typeof row === "string");
    return el("div", { className: "card sheet" }, el("dl", {}, rows.filter((row) => typeof row !== "string")), missing.length ? el("p", { className: "none" }, el("b", {}, "Not published"), `: ${missing.join(", ")}.`) : null);
  };
  const h2 = (/** @type {(string | Node)[]} */ ...kids) => el("h2", {}, ...kids), lower = (/** @type {string} */ text) => text.replace(/\.$/, "");
  /** @type {{ date: string, text: string, source?: string }[]} */
  const story = told.history ?? [];
  app.replaceChildren(
    el("header", { className: "bar" }, brand(true)),
    el("main", { className: "pool" },
      el("section", { className: "first" }, el("div", { className: "shelf-head" }, say, frameSwitch(frames, current(), (x) => ((key = x.key), draw()))),
        el("div", { className: "machine" }, flowHost), el("p", { className: "note" }, ...reading())),
      part("Who runs it", h2(told.operator?.value ? `Run by ${lower(told.operator.value)}.` : `${grouped(f.blocks)} blocks since ${monthYear(f.first)}.`), null,
        sheet(said("Run by", "who runs it", told.operator), said("Based in", "where it is based", told.based), said("Identity check to mine", "whether it checks its miners' identity", told.kyc), said("Started", "when it started", told.started), fact("First block", monthYear(f.first)), fact("Blocks found", grouped(f.blocks)), f.link ? fact("Website", el("a", { href: f.link, rel: "noopener" }, f.site)) : null)),
      part("How it pays", h2(told.payout?.value ? `It pays its miners by ${lower(told.payout.value)}.` : `It has been paid ${btc(f.earned)}, ${pct(f.fees / f.earned, 1)} of that in fees.`), "The chain shows what a pool was paid, not what it passed on to its miners.",
        el("div", { className: "bento two" }, sheet(said("Payout scheme", "its payout scheme", told.payout), said("Pool fee", "its fee", told.fee), fact("Paid so far", btc(f.earned)), fact("Of which fees", `${btc(f.fees)}, ${pct(f.fees / f.earned, 1)}`), fact("Paid, last 30 days", btc(f.month))),
          el("div", { className: "card chart-card" }, el("span", { className: "label" }, "Paid per 30 days"), paidHost))),
      part("How it builds blocks", h2(builds),
        [...(place ? [`${evidence(place.group)} `] : []), ...earlier.map((was) => `${mines(was)} `), ...apart.map(({ group, seen }) => `${apartOf(group, seen)} `), ...reading((place ?? apart[0])?.group.sources)],
        sheet(said("Who builds its templates", "who builds its templates", told.templates), said("Stratum V2", "whether it offers Stratum V2", told.stratumV2), said("Filtering policy", "its filtering policy", told.filtering), fact("Stratum V2 tag, last 100 blocks", grouped(f.sv2)), fact("BIP-54 locktime, last month", f.bip54 === null ? "no blocks" : pct(f.bip54)), fact("BIP-110 signal, last 100 blocks", grouped(f.bip110)), fact("Empty blocks", `${grouped(f.empty)}, ${pct(f.empty / f.blocks, 2)}`), fact("Its coinbase says", f.writes.length ? f.writes.map((w) => el("q", {}, w)) : "nothing readable"))),
      part("Where its miners are", h2(told.miners?.value ? lower(told.miners.value) + "." : `Where ${f.name}'s miners are isn't published.`), told.miners?.value ? null : "Most pools don't say.", told.miners?.value ? sheet(said("Where its miners are", "", told.miners)) : null),
      part("Its blocks, against the expected ones", h2(a.n < 10 ? `Too few of its blocks were audited to say: ${a.n}.` : `Its blocks held ${matchText(Math.round(a.match * 10) / 10)} of the expected ones, with fees ${signed(a.gap)}.`),
        `Its last ${plural(p.found.length, "block")}, oldest first, each against the block Bitview's node expected when it was found${a.n ? `, audited since ${fullDate(new Date(a.since * 1000))}` : ""}. Every pool runs a little under on fees, most likely because its template is a few seconds older than ours: read the gap against other pools', not against zero.`, against),
      part("History", h2(`It peaked at ${pct(f.peak.share)} of the blocks, in ${monthYear(data.dayDate(f.peak.day))}.`), null,
        el("div", { className: "card chart-card" }, el("span", { className: "label" }, "Share of each 30 days' blocks"), shareHost),
        story.length ? el("div", { className: "calls" }, el("ol", { className: "moments" }, story.map((m) => el("li", {}, el("time", {}, m.date), el("p", {}, m.text, m.source ? [" ", el("a", { className: "src", href: m.source, rel: "noopener" }, new URL(m.source).hostname.replace(/^www\./, ""))] : null))))) : el("p", { className: "note none" }, "Its history beyond the chain: not published."),
        el("div", { className: "bento two" },
          sheet(...frames.map((fr) => fact(fr.label === "All" ? "All time" : `Last ${fr.label.toLowerCase()}`, [el("b", {}, pct(fr.pools.find((x) => x.slug === slug)?.share ?? 0, 1)), rank(fr) ? ` no. ${rank(fr)}` : ""])), fact("Hashrate, estimated", hashrate(f.hashrate))),
          sheet(fact("Longest run, last year", [`${grouped(r.streak)} in a row, to `, el("a", { href: `/explorer/block/${r.streakEnd}` }, grouped(r.streakEnd))]), fact("Longest wait, last year", `${grouped(r.wait)} blocks`), fact("Best day, last year", `${f.best.n} blocks, ${fullDate(data.dayDate(f.best.day))}`), fact("Average day", `${f.perDay.toFixed(1)} blocks`))),
        el("div", { className: "card marks" },
          el("p", {}, `A block is counted as ${f.name}'s when its coinbase carries one of its tags, or pays one of these ${plural(f.addresses.length, "address", "addresses")}.`),
          el("div", {}, f.tags.map((t) => el("code", {}, t))),
          el("div", {}, f.addresses.map((x) => el("a", { className: "address", href: `/explorer/address/${x}` }, x))))),
    ),
  );
  against.replaceChildren(skyline(p.found));
  lineChart(shareHost, { start: p.start, series: [{ name: "Share of blocks", tone: "shared", values: p.share }], max: Math.max(0.1, Math.ceil(f.peak.share * 10) / 10), format: share, area: true, height: 200 });
  lineChart(paidHost, { start: p.start, series: [{ name: "Paid per 30 days", tone: "ink", values: p.coinbaseMonth }], max: Math.max(...p.coinbaseMonth) * 1.05, format: (v, step) => btc(v, step === undefined ? undefined : 0), height: 200 });
  draw();
  live(async () => {
    const [fresh, found] = await Promise.all([read(), data.get(`/api/v1/mining/pool/${slug}/blocks`)]), mine = found.some((/** @type {any} */ b) => b.height > newest);
    if (mine) await figure.drop(slug);
    (frames = fresh), draw(true);
    if (mine) figure.land(slug), against.replaceChildren(skyline(found)), (newest = found[0].height);
  }, tip);
}