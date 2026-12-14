// @ts-check
import { createChart, Levels } from "/modules/bitview-charts/index.js";
import { Ends } from "/modules/bitview-charts/ends.js";
import { BrokenBars } from "/modules/bitview-charts/broken.js";

// The address breakdown (GET /api/address/breakdown) read once, held as one dense table, and summed along any of its
// cuts: kind x exposed or hidden x the year last active x balance row, in BTC and in addresses; and the Exposed page's
// section that asks it (show). One sentence gives the whole's answer, and a second says what any slice holds, exposed
// and hidden, once one is asked; a kind and two rulers (the year last active, the balance) narrow it, and the second
// sentence rewrites as a hand drags. Each ruler draws what's left along its own cut, so a drag on one reshapes the
// other; a bar towering over the rest is drawn broken, its value written over it.
//
// "Last active" is the Exposed page's own word for the route's last_signed_year: the year an address last spent, or
// was first paid if it never has (one emptied and paid again counts from that payment). No hidden address ever signed,
// so the pages never say "last signed"; and "no spend since 2010" is true of every never-spent address of any year, so
// it never names a set of them.

/** In the order the kinds came to the chain, as the route lists them. */
const KINDS = /** @type {const} */ (["p2pk", "p2pkh", "p2sh", "p2wpkh", "p2wsh", "p2tr"]);
/** A kind's name in words and its code, as the Exposed page says them. */
const NAMES = /** @type {const} */ ({
  p2pk: ["Pay to key", "P2PK"], p2pkh: ["Key hash", "P2PKH"], p2sh: ["Script hash", "P2SH"],
  p2wpkh: ["SegWit key hash", "P2WPKH"], p2wsh: ["SegWit script hash", "P2WSH"], p2tr: ["Taproot", "P2TR"],
});
/**
 * The balance axis's rows a decade. A row is a quarter of a decade: each holds balances up to 1.78 times its floor, and
 * the route's bins (sixteen a decade; fewer among the first sats, where a bin is a whole number of them) fall four to a
 * row or fewer. A bin alone is a comb of single spikes.
 */
const PER_DECADE = 4;
/** One satoshi, in BTC. */
const SAT = 1e-8;
/** The genesis block's reward, which nothing can spend, in BTC. */
const GENESIS = 50;

/**
 * @typedef {{ btc: number, count: number }} Amount
 * @typedef {{ x: Amount, h: Amount }} Sides exposed and hidden
 * @typedef {Awaited<ReturnType<typeof read>>} Breakdown
 */

export async function read() {
  const res = await fetch("/api/address/breakdown");
  if (!res.ok) throw new Error(`/api/address/breakdown answered ${res.status}`);
  /** @type {{ height: number, date: string, count: number, supply: number, edges: number[], groups: { type: string, exposed: boolean, last_signed_year: number, count: number, supply: number, bins: { bin: number[], count: number[], supply: number[] } }[] }} */
  const d = await res.json();
  const first = Math.min(...d.groups.map((g) => g.last_signed_year)), last = Math.max(...d.groups.map((g) => g.last_signed_year));
  const Y = last - first + 1, highest = Math.max(...d.groups.map((g) => g.bins.bin.at(-1) ?? 0));
  // The balance axis: a bin is placed by the floor the route publishes for it, never by its number (how many bins a
  // decade has is the route's to change). The route rounds its edges, 10^(k/16) sat, so a twentieth of a row forgives
  // the rounding at a row's start. Bin 0, addresses holding only zero-value outputs, is counted with the first row:
  // under 1 sat has no place on the axis. It ends on the decade over the largest balance held.
  /** A bin's row. @param {number} bin */
  const rowOf = (bin) => Math.floor(PER_DECADE * Math.log10(d.edges[Math.max(1, bin)] / SAT) + 0.05);
  const R = Math.ceil((rowOf(highest) + 1) / PER_DECADE) * PER_DECADE, K = KINDS.length;
  /** Each row's floor, as published: its first bin's (the axis's end: the first edge past it, or the route's last). */
  const floors = Float64Array.from({ length: R + 1 }, (_, r) => d.edges.find((_, bin) => bin > 0 && rowOf(bin) >= r) ?? /** @type {number} */ (d.edges.at(-1)));
  const btc = new Float64Array(K * 2 * Y * R), count = new Float64Array(K * 2 * Y * R);
  /** The addresses of bin 0. */
  let zero = 0;
  for (const g of d.groups) {
    const k = KINDS.indexOf(/** @type {(typeof KINDS)[number]} */ (g.type));
    if (k < 0) throw new Error(`/api/address/breakdown: a kind this page doesn't know, ${g.type}`);
    const at = ((k * 2 + (g.exposed ? 0 : 1)) * Y + g.last_signed_year - first) * R;
    g.bins.bin.forEach((bin, i) => ((btc[at + rowOf(bin)] += g.bins.supply[i]), (count[at + rowOf(bin)] += g.bins.count[i]), (zero += bin ? 0 : g.bins.count[i])));
  }
  /** Every kind. */
  const all = KINDS.map(() => true);
  /**
   * What the addresses of some kinds hold, last active in year index `y0` to `y1` and in rows `r0` to `r1`
   * (all inclusive).
   * @param {boolean[]} [kinds] @returns {Sides}
   */
  const sum = (kinds = all, y0 = 0, y1 = Y - 1, r0 = 0, r1 = R - 1) => {
    const out = { x: { btc: 0, count: 0 }, h: { btc: 0, count: 0 } };
    for (let k = 0; k < K; k++) if (kinds[k]) for (let s = 0; s < 2; s++) {
      const side = s ? out.h : out.x;
      for (let y = y0; y <= y1; y++) for (let at = ((k * 2 + s) * Y + y) * R, r = r0; r <= r1; r++) (side.btc += btc[at + r]), (side.count += count[at + r]);
    }
    return out;
  };
  /**
   * The same along one cut: a column a year, or a column a balance row, each side's in `unit`.
   * @param {"year" | "bin"} along @param {"btc" | "count"} unit @param {boolean[]} [kinds]
   */
  const columns = (along, unit, kinds = all, y0 = 0, y1 = Y - 1, r0 = 0, r1 = R - 1) => {
    const n = along === "year" ? Y : R, x = new Float64Array(n), h = new Float64Array(n), of = unit === "btc" ? btc : count;
    for (let k = 0; k < K; k++) if (kinds[k]) for (let s = 0; s < 2; s++) {
      const side = s ? h : x;
      for (let y = y0; y <= y1; y++) for (let at = ((k * 2 + s) * Y + y) * R, r = r0; r <= r1; r++) side[along === "year" ? y : r] += of[at + r];
    }
    return { x, h };
  };
  return {
    height: d.height, date: d.date, supply: d.supply, count: d.count, first, last, Y, R, all, sum, columns, zero,
    years: Array.from({ length: Y }, (_, y) => first + y),
    /** A row's floor in BTC, as the route publishes it; row `R`'s is the axis's end. @param {number} r */
    floor: (r) => floors[r],
  };
}

/**
 * The section's notes: what each cut measures on each side, what the block leaves out, and the counting
 * rule as the API words it. Their figures are the API's to keep: the rule is the exposed supply's own description,
 * and bare multisig's bitcoin is its series at the breakdown's block.
 * @param {Breakdown} b
 */
async function notes(b) {
  /** A served answer, read whole. @param {string} path */
  const get = async (path) => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path} answered ${res.status}`);
    return res.json();
  };
  /** A note's served part; one that didn't load says so in its place. @param {string} what @param {Promise<string>} part */
  const served = (what, part) => part.catch((/** @type {Error} */ error) => (console.error(error), `${what} didn't load: ${error.message}.`));
  const [rule, multisig] = await Promise.all([
    served("The counting rule", get("/api/series/exposed_address_supply").then((/** @type {{ description: string }} */ series) => {
      const said = /Counted per address:.*?at block [\d,]+\./.exec(series.description);
      if (!said) throw new Error("the description of exposed_address_supply no longer states it");
      return said[0];
    })),
    served("Bare multisig's bitcoin", get(`/api/series/bulk?series=p2ms_supply&index=height&start=${b.height}&end=${b.height + 1}`).then((/** @type {{ data: number[] }[]} */ [{ data: [held] }]) => {
      if (!(held > GENESIS)) throw new Error(`p2ms_supply at block ${b.height} is ${held}`);
      return `The page's opening number adds its ${coins(held)} and leaves out the genesis block's ${coins(GENESIS)}, which can't be spent: it is ${coins(held - GENESIS)} over this block's exposed total.`;
    })),
  ]);
  return [
    `<b>Last active</b>: the year an address last spent, or was first paid if it never has. An address emptied and later paid counts from that payment. Being paid more doesn't move the year, so an address still being paid can show an old one.`,
    `<b class="x">Exposed</b>: the chain already shows the address's public key. Pay to key and Taproot show it from the first payment, so they can be exposed with no spend at all; the four other kinds show it once they spend.`,
    `<b class="h">Hidden</b>: one of the four other kinds that has never spent. So a hidden address has no last spend: its year is always the year it was first paid.`,
    `<b>Holding</b>: what the address holds today.${b.zero ? ` The ${number(b.zero)} addresses holding only zero-value outputs count with the smallest balances.` : ""}`,
    `<b>Not here</b>: bare multisig. It has no address, so nothing to count, and no balance or year to place it by. ${multisig}`,
    rule,
  ].map((said) => `<p class="note">${said}</p>`).join("");
}

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const some = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });
/** A count, every digit. @param {number} v */
const number = (v) => whole.format(v);
/** An amount of bitcoin: whole from 100 up, three digits under. @param {number} v */
const coins = (v) => `${v >= 100 ? whole.format(v) : some.format(v)} BTC`;
/** A part of a whole, to a tenth of a percent, never rounded onto none or all. @param {number} part @param {number} of */
const percent = (part, of) => {
  if (!of || !part) return "0%";
  if (part === of) return "100%";
  const p = (100 * part) / of;
  return p < 0.1 ? "under 0.1%" : p > 99.9 ? "over 99.9%" : `${p.toFixed(1)}%`;
};
/** A balance, as an edge of the axis: sats under a thousandth of a bitcoin, BTC from there. @param {number} v in BTC */
const balance = (v) => (v < 1e-3 ? ((s) => `${some.format(s)} ${s === 1 ? "sat" : "sats"}`)(Math.round(v * 1e8)) : `${some.format(v)} BTC`);
/** The same on an axis, short. @param {number} v in BTC */
const balanceTick = (v) => (v < 1e-3 ? `${short(Math.round(v * 1e8))} sat` : `${short(v)} BTC`);
/** @param {number} v */
const short = (v) => (v >= 1e6 ? `${some.format(v / 1e6)}M` : v >= 1e3 ? `${some.format(v / 1e3)}K` : some.format(v));
/** A count or an amount on an axis, short. @param {number} v */
const shortly = (v) => (v >= 1e3 ? short(v) : some.format(v));

/** Any CSS colour as the browser resolves it here, for a canvas. @param {string} css */
const resolved = (css) => {
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.color = css;
  const value = getComputedStyle(probe).color;
  return probe.remove(), value;
};

/**
 * A chart's theme in the page's look (the Exposed page's own). Canvases hold resolved colours: made again when the
 * colour scheme flips.
 * @param {number} size its words' size
 */
const theme = (size) => {
  const soft = resolved("var(--soft)"), ink = resolved("var(--ink)");
  return { background: "var(--paper)", text: soft, grid: "transparent", font: `500 ${size}px Inter, sans-serif`, label: `500 ${size - 1}px Inter, sans-serif`, crosshair: soft, across: soft, cased: true, badge: ink, separator: "transparent", active: ink };
};

/** A year's point on a chart's timeline (1 January, UTC, in seconds). @param {number} year */
const yearTime = (year) => Date.UTC(year, 0, 1) / 1000;
/**
 * The balance axis on a chart's timeline: the chart engine's across axis is time, so a row is dressed as a date, a
 * decade a year long, and the axis's year labels fall on the decades: a stand-in till the engine has an axis of values.
 * @param {number} row
 */
const rowTime = (row) => Date.UTC(2000 + Math.floor(row / PER_DECADE), 0, 1) / 1000 + ((row % PER_DECADE) / PER_DECADE) * 365 * 86400;
/** The decade a dressed date stands for, in BTC. @param {number} t */
const timeDecade = (t) => 10 ** (new Date(t * 1000).getUTCFullYear() - 2000 - 8);

/**
 * The section drawn from its breakdown, in the page's #balsec: the sentences, the kinds, the two rulers, the switch
 * between bitcoin and addresses, and the notes, which it reads before it's done.
 * @param {Breakdown} b
 */
export async function show(b) {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  $("kinds").innerHTML = `<button type="button" data-kind="-1" aria-pressed="true">All</button>${KINDS.map((k, i) => `<button type="button" data-kind="${i}" aria-pressed="false" title="${NAMES[k][0]}">${NAMES[k][1]}</button>`).join("")}`;
  /** The desk's layout: larger words on the charts too. */
  const desk = matchMedia("(min-width: 900px)");
  /** The decades of the balance axis: a range's ends sit on them, the only round balances the rows' floors land on. */
  const DECADES = b.R / PER_DECADE;
  /** Every address: one kind or all (-1); last active in years from index `y0` up to, not including, `y1`; decades `d0` to `d1` alike. */
  const EVERY = { kind: -1, y0: 0, y1: b.Y, d0: 0, d1: DECADES };
  /** What's asked: it opens on every address, whose answer the first sentence gives. */
  const asked = { ...EVERY };
  /** @type {"btc" | "count"} */
  let unit = "btc";
  const kinds = () => (asked.kind < 0 ? b.all : KINDS.map((_, k) => k === asked.kind));
  /** A bar this many times the next tallest is broken, so the rest are drawn on a scale they can be read on. */
  const TOWER = 3;

  /**
   * A ruler on the chart engine: a column a point, exposed up and hidden down, those in the range solid and the rest
   * hollow, and the engine's two ends to drag between stops `every` points apart. Zero stays at mid height whatever
   * is asked (both sides keep their room, on one scale), and a bar more than TOWER times the next is drawn broken.
   * @param {string} id @param {{ times: Float64Array, every: number, range: () => [number, number], set: (from: number, to: number) => void, columns: () => { x: Float64Array, h: Float64Array }, label: (stop: number) => string, axis: ((t: number, kind: string) => string) | null }} options
   */
  function ruler(id, { times, every, range, set, columns, label, axis }) {
    const section = $(id), plot = /** @type {HTMLElement} */ (section.querySelector(".cols")), name = section.querySelector("span")?.textContent ?? id;
    const n = times.length;
    /** @type {ReturnType<typeof createChart> | undefined} */
    let chart;
    /** @type {Ends | undefined} */
    let ends;
    /** Exposed and hidden in the range, then exposed and hidden left out of it. @type {BrokenBars[]} */
    let bars = [];
    return {
      /** Made again: a new look (the colour scheme or the desk's size). */
      make() {
        chart?.destroy(), plot.replaceChildren();
        chart = createChart(plot, { theme: theme(desk.matches ? 13 : 11), embedded: true, ahead: false, axis: 0, timeHeight: desk.matches ? 26 : 22, maxSpacing: 400 });
        if (axis) chart.timeAxis.format = axis;
        chart.setTimes(times);
        const pane = chart.addPane({ scale: { mode: "linear", top: 0.04, bottom: 0.04, mirror: true, cap: TOWER } });
        const format = (/** @type {number} */ v) => (unit === "btc" ? `${shortly(Math.abs(v))} BTC` : shortly(Math.abs(v)));
        bars = [["exposed"], ["hidden"], ["x-out", "x-edge"], ["h-out", "h-edge"]].map(([fill, edge]) => pane.add(new BrokenBars({ color: resolved(`var(--${fill})`), edge: edge ? resolved(`var(--${edge})`) : null, radius: 0, format })));
        // (Over the bars, which would cover it wherever both sides have one.)
        pane.add(Object.assign(new Levels({ lines: [{ value: 0, color: resolved("var(--ink)"), width: 1 }] }), { behind: false }));
        ends = new Ends(chart, pane, { stops: n / every, every, range, set, name, label, color: resolved("var(--ink)"), focus: resolved("var(--exposed)") });
        this.fill();
      },
      /** Its columns as asked now: the range's solid, the rest hollow. */
      fill() {
        if (!ends) return;
        const { x: up, h: down } = columns(), [from, to] = range(), asked = (/** @type {number} */ i) => i >= from * every && i < to * every;
        [up, down.map((v) => -v)].forEach((values, side) => {
          bars[side].setValues(values.map((v, i) => (asked(i) ? v : NaN)));
          bars[side + 2].setValues(values.map((v, i) => (asked(i) ? NaN : v)));
        });
        ends.update();
      },
    };
  }

  const years = ruler("signedsec", {
    times: Float64Array.from(b.years, yearTime), every: 1, axis: null,
    range: () => [asked.y0, asked.y1], set: (from, to) => ((asked.y0 = from), (asked.y1 = to), tell()),
    columns: () => b.columns("year", unit, kinds(), 0, b.Y - 1, asked.d0 * PER_DECADE, asked.d1 * PER_DECADE - 1),
    label: (stop) => String(b.first + stop),
  });
  const bins = ruler("bins", {
    times: Float64Array.from({ length: b.R }, (_, r) => rowTime(r)), every: PER_DECADE,
    axis: (t, kind) => (kind === "year" ? balanceTick(timeDecade(t)) : ""),
    range: () => [asked.d0, asked.d1], set: (from, to) => ((asked.d0 = from), (asked.d1 = to), tell()),
    columns: () => b.columns("bin", unit, kinds(), asked.y0, asked.y1 - 1),
    label: (stop) => balance(b.floor(stop * PER_DECADE)),
  });

  /** The whole's answer, said once: it never changes. */
  const whole = b.sum();
  $("answer").innerHTML = `<b>${percent(whole.x.btc, whole.x.btc + whole.h.btc)}</b> of the bitcoin in addresses is exposed.`;

  /** The slice's sentence and what it holds, as asked now; the rulers after it. */
  function tell() {
    const { kind, y0, y1, d0, d1 } = asked, every = kind < 0 && !y0 && y1 === b.Y && !d0 && d1 === DECADES;
    const who = kind < 0 ? "" : ` ${NAMES[KINDS[kind]][0].toLowerCase().replace("segwit", "SegWit").replace("taproot", "Taproot")}`;
    // (A cut is said only when it's narrowed, each the same way: one end open, or both set.)
    const when = !y0 && y1 === b.Y ? "" : ` last active in ${y1 - y0 === 1 ? `${b.first + y0}` : !y0 ? `${b.first + y1 - 1} or before` : y1 === b.Y ? `${b.first + y0} or later` : `${b.first + y0}–${b.first + y1 - 1}`}`;
    const low = balance(b.floor(d0 * PER_DECADE)), high = balance(b.floor(d1 * PER_DECADE));
    const size = !d0 && d1 === DECADES ? "" : `${when ? " and" : ""} holding ${!d0 ? `under ${high}` : d1 === DECADES ? `${low} or more` : `${low} to ${high}`}`;
    const of = b.sum(kinds(), y0, y1 - 1, d0 * PER_DECADE, d1 * PER_DECADE - 1), all = of.x.btc + of.h.btc;
    // (Till a slice is asked, the line says how to ask one; a slice with no address at all is said, not counted.)
    const said = $("asked");
    said.classList.toggle("ask", every);
    said.innerHTML = every
      ? "Pick a kind, or drag a ruler's ends, to ask about a slice: by the year last active or by balance."
      : of.x.count + of.h.count
        ? `<b>${percent(of.x.btc, all)}</b> of the bitcoin in${who} addresses${when}${size} is exposed.`
        : `There is no${who || ""} address${when}${size}.`;
    for (const [key, name, write] of /** @type {const} */ ([["btc", "b", coins], ["count", "n", (/** @type {number} */ v) => `${number(v)} addresses`]])) {
      const sum = of.x[key] + of.h[key];
      $(`x${name}`).textContent = `${write(of.x[key])} exposed`, $(`h${name}`).textContent = `${write(of.h[key]).replace(/ \D+$/, "")} hidden`;
      const [bx, bh] = /** @type {HTMLElement[]} */ ([...$(`bar${name}`).children]);
      (bx.style.width = `${sum ? (100 * of.x[key]) / sum : 0}%`), (bh.style.width = `${sum ? (100 * of.h[key]) / sum : 0}%`);
    }
    /** @type {HTMLElement} */ (document.querySelector("#signedsec h3 b")).textContent = y1 - y0 === 1 ? String(b.first + y0) : `${b.first + y0} to ${b.first + y1 - 1}`;
    /** @type {HTMLElement} */ (document.querySelector("#bins h3 b")).textContent = `${low} to ${high}`;
    $("again").hidden = every;
    years.fill(), bins.fill();
  }

  $("kinds").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest("button"));
    if (!button) return;
    asked.kind = Number(button.dataset.kind);
    for (const each of $("kinds").querySelectorAll("button")) each.setAttribute("aria-pressed", String(each === button));
    tell();
  });
  $("unit").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest("button"));
    if (!button) return;
    unit = /** @type {typeof unit} */ (button.dataset.unit);
    for (const each of $("unit").querySelectorAll("button")) each.setAttribute("aria-pressed", String(each === button));
    tell();
  });
  $("again").onclick = () => {
    Object.assign(asked, EVERY);
    for (const each of $("kinds").querySelectorAll("button")) each.setAttribute("aria-pressed", String(each.dataset.kind === "-1"));
    tell();
  };
  const make = () => (years.make(), bins.make(), tell());
  make();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", make);
  desk.addEventListener("change", make);
  $("notes").innerHTML = `<p class="note">Each ruler draws what the rest of the slice leaves: exposed above its line, hidden below. Drag its ends, or move them with the arrow keys.</p>${await notes(b)}`;
}
