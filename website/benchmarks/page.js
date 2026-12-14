import { Failure, index, indexedAt, isFull, open, order, poolOf, sampleFiles, thin } from "./runs.js";
const REPO = "https://github.com/bitcoinresearchkit/mono/commit/";
const bytes = (v) => {
  if (v == null) return "–";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let k = 0;
  while (v >= 1024 && k < units.length - 1) (v /= 1024), k++;
  return `${v >= 100 || k === 0 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2)} ${units[k]}`;
};
const duration = (s, exact = false) => {
  if (s == null) return "–";
  if (s < 59.5) return `${s.toFixed(s < 10 ? 1 : 0)}s`;
  if (exact) {
    const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), two = (n) => String(n).padStart(2, "0");
    return `${h ? `${h}h ${two(m)}m` : `${m}m`} ${two(t % 60)}s`;
  }
  const m = Math.round(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
const grouped = (n) => (n == null ? "–" : Math.round(n).toLocaleString("en-US"));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dated = (unix) => {
  if (!unix) return "–";
  const d = new Date(unix * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const rev = (run) => (run.revision ? run.revision.slice(0, 9) + (run.dirty ? "*" : "") : run.label.split("/")[0]);
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const machineWords = (name) => name.replace(/^apple-/, "Apple ").replace(/ m(\d)/, " M$1").replace(/-pro-/, " Pro-").replace(/-(\d+)gb-/, " · $1 GB · ").replace(/-tb$/, " (Thunderbolt)").replace(/-/g, " ");
/** Each kind's glyph, our own drawing, chosen by the model the OS names (the recording's `model=`); a recording that
 * names none gets the chip, which it always names. One row per kind the benches have run on. */
const GLYPHS = [
  [/^Mac mini/, `<rect x="3" y="7" width="22" height="9" rx="2.4"/><path d="M7 10.6v1.8M9 10.6v1.8"/><circle cx="21" cy="11.5" r=".6"/><path d="M7 18.5h14" opacity=".4"/>`],
  [/^MacBook/, `<rect x="5" y="3.5" width="18" height="12" rx="1.6"/><path d="M2 17.5h24l-1 1.5H3z"/>`],
];
const CHIP = `<rect x="9" y="5" width="10" height="11" rx="1.8"/><path d="M11 3v2M14 3v2M17 3v2M11 16v2M14 16v2M17 16v2M7 8h2M7 13h2M19 8h2M19 13h2"/>`;
const glyph = (model) => `<svg class="glyph" viewBox="0 0 28 22" aria-hidden="true">${(model && GLYPHS.find(([kind]) => kind.test(model))?.[1]) || CHIP}</svg>`;
/** The folder's machine as its newest recording that names a model says it. */
const modelOf = (m) => m.runs.findLast((r) => r.host?.model)?.host.model ?? null;
const phase = (r, name) => r.cycles.filter((c) => c.name === name).reduce((t, c) => t + c.end - c.start, 0);
const split = (r) => r.cycles.reduce((s, c) => {
  const indexed = Math.min(c.indexing, c.end - c.start);
  return { indexing: s.indexing + indexed, compute: s.compute + c.end - c.start - indexed };
}, { indexing: 0, compute: 0 });

function rate(points, scale = 1) {
  const out = [];
  let j = 0;
  for (let i = 1; i < points.length; i++) {
    while (j < i - 1 && points[i][0] - points[j + 1][0] >= 60) j++;
    const dt = points[i][0] - points[j][0];
    if (dt > 0) out.push([points[i][0], ((points[i][1] - points[j][1]) / dt) * scale]);
  }
  return out;
}
const comparisons = new WeakMap();
function comparisonRun(run, height) {
  if (height == null) return run;
  let cache = comparisons.get(run);
  if (!cache) comparisons.set(run, cache = new Map());
  if (cache.has(height)) return cache.get(height);
  const end = indexedAt(run, height);
  if (end == null) return null;
  const curves = Object.fromEntries(Object.entries(run.samples).map(([key, series]) => [key, thin(series, end)]));
  const view = { ...run, duration_s: end, curves,
    cycles: run.cycles.filter((c) => c.start < end).map((c) => ({ ...c, end: Math.min(c.end, end), indexing: Math.min(c.indexing, end - c.start) })) };
  cache.set(height, view);
  return view;
}
const noCounts = (run) => (run.from_zero.legacy ? "it is from before the instruction counters" : run.resumed ? "a resumed run has no recompute" : run.recompute ? `its recompute ${run.recompute.status}` : "this run has no recompute");
const TIME = { fmt: (s) => duration(s, true), floor: 10, worse: 0.1, gap: 10, wall: true };
const MEMORY = { fmt: bytes, floor: 0, worse: 0.1, gap: 0, wall: false };
const INSTRUCTIONS = { fmt: (n) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)} T` : `${(n / 1e9).toFixed(1)} G`), floor: 1e10, worse: 0.05, gap: 0, wall: false };
/** One run is no judge: a cell is held to the best only when enough runs (`runs`) measured it. */
const CAPACITY = { fmt: grouped, worse: 0.1, gap: 0, higher: true, runs: 2 };
const worse = (value, best, unit) => (unit.higher ? value < best * (1 - unit.worse) : value > best * (1 + unit.worse)) && Math.abs(value - best) >= unit.gap;
/** The one writer of every percent beside a flag, so figure and flag agree (a −10.4% was flagged and read −10%). */
const percentOver = (value, best) => Math.round((value / best - 1) * 1000) / 10;
const percentText = (percent) => (Math.abs(percent) < 100 ? Math.abs(percent).toFixed(1) : grouped(Math.abs(percent)));
/** A plugin's own rows (`own`) are comparable with every run; the rest add several plugins' work up, or share memory.
 * @param {object} run
 * @param {number | null} height
 * @returns {Map<string, {unit: object, value: number, own: boolean}>} */
function categories(run, height) {
  const rows = new Map();
  const add = (name, unit, value, own, cycles = null) => value != null && rows.set(name, { unit, value, own, cycles });
  add("Whole run", TIME, run.duration_s, false);
  add(`Indexing to block ${grouped(height)}`, TIME, height == null ? null : run.indexed?.[1], false);
  add("Compute stage", TIME, split(run).compute, false);
  add("Compute instructions from zero", INSTRUCTIONS, run.from_zero.total?.[0], false, run.from_zero.total?.[1]);
  for (const [plugin, count, cycles] of run.from_zero.plugins) add(plugin, INSTRUCTIONS, count, true, cycles);
  add("Peak memory", MEMORY, run.peak_memory?.bytes, false);
  add("Memory when synced", MEMORY, run.memory_end, false);
  return rows;
}
/** @param {object} run
 * @param {object[]} pool
 * @returns {{height: number | null, apart: number | null, rows: object[]}} */
function judge(run, pool) {
  // The pool's shared height, the lowest its full syncs indexed to, as the index gives it.
  const height = run.indexed?.[0] ?? null;
  const chain = pool.map((r) => r.chain_height).filter(Number.isFinite), apart = chain.length ? Math.max(...chain) - Math.min(...chain) : null;
  const all = new Map(pool.map((r) => [r, categories(r, height)]));
  const rows = [...all.get(run)].map(([name, { unit, value, own, cycles }]) => {
    const small = value < unit.floor;
    let best = { run, value }, seen = false;
    for (const r of small ? [] : pool) {
      const found = all.get(r).get(name)?.value;
      if (r === run || found == null || (!own && r.silent_payments !== run.silent_payments) || (unit.wall && !r.locked)) continue;
      seen = true;
      const other = Math.max(found, unit.floor);
      if (other < best.value) best = { run: r, value: other, floored: found < unit.floor };
    }
    const percent = percentOver(value, best.value);
    return { name, unit, own, value, cycles, best, seen, small, percent, worse: seen && worse(value, best.value, unit) };
  });
  return { height, apart, rows: rows.sort((a, b) => Number(a.small) - Number(b.small) || Number(a.own) - Number(b.own) || b.percent - a.percent) };
}
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const signed = (percent) => `${percent < 0 ? "−" : percent > 0 ? "+" : ""}${percentText(percent)}%`;

/** A lap's splits: 2009–16 as one (eight years in four minutes), each year since, then computing every series. */
const SPLITS = [["2009–16", 0, 8], ...Array.from({ length: 10 }, (_, k) => [`${2017 + k}`, 8 + k, 9 + k]), ["computing", null, null]];
/** A run's split durations in seconds (null where it has none), from the index's year marks. */
function splits(r) {
  if (!r.years) return SPLITS.map(() => null);
  const marks = [0, ...r.years], end = r.indexingEnd_s;
  return SPLITS.map(([, a, b]) => (a == null ? r.duration_s - end : (marks[b] ?? end) - (marks[a] ?? NaN)));
}
/** A lap's columns: its splits, then the whole run, peak memory and instructions, each with its unit. */
const columns = (r) => [...splits(r).map((v) => [v, TIME]), [r.duration_s, TIME], [r.peak_memory?.bytes ?? null, MEMORY], [r.from_zero?.total?.[0] ?? null, INSTRUCTIONS]];
/** Each column's best among the other counted runs `r` is held to, as judge() holds them: the same silent payments
 * setting, and a time only to runs that held the mini's lock. Infinity where there is none. */
function others(r, all) {
  const same = all.filter((x) => x !== r && x.silent_payments === r.silent_payments).map((x) => [x.locked, columns(x)]);
  return columns(r).map(([, unit], k) => Math.min(...same.filter(([locked]) => !unit.wall || locked).map(([, c]) => c[k][0]).filter((v) => v != null && Number.isFinite(v))));
}
/** best, near (within the noise judge() allows) or slow (noticeably worse) against the best of the others; none when
 * there's nothing to hold it to. */
const grade = (value, other, unit) => (value == null || !Number.isFinite(value) || !Number.isFinite(other) ? "none" : value <= other ? "best" : worse(value, other, unit) ? "slow" : "near");
const grades = (r, all) => { const o = others(r, all); return columns(r).map(([v, unit], k) => grade(v, o[k], unit)); };

const $ = (id) => document.getElementById(id);
let machines = [], machine = 0, capacityOnly = [];
let selected = null, compared = null;
const runs = () => machines[machine].runs;
const fullSyncs = () => runs().filter(isFull);

/** From this many machines the strip is led by a search field: below it, a few swipes reach any of them. */
const SEARCH_FROM = 8;
const day = (unix) => dated(unix).replace(/ \d{4}$/, "");
const cores = (r) => (r.cpu_user_s + r.cpu_system_s) / r.duration_s;
const gb = (b) => Math.round(b / 2 ** 30);
const chip = (m) => machineWords(m.name).replace(/^Apple /, "").replace(/ · .*/, "");
const drive = (h) => ((h?.storage ?? "").startsWith("external-tb") ? "external SSD" : (h?.storage ?? "").startsWith("internal") ? "internal SSD" : "unnamed disk");
/** A machine's latest clean sync, else its latest, shown with why it isn't counted. */
const latest = (m) => m.runs.findLast(isFull) ?? m.runs.at(-1);
const nameOf = (m) => modelOf(m) ?? chip(m);
/** The run's CPU as its recording names it, the part that predicts a visitor's own time: "M3 Pro", "AMD Ryzen 9 7950X". */
const cpu = (r) => (r.host.cpu ?? "unnamed CPU").replace(/^Apple /, "");
/** The article a chip's name takes when read aloud: "an M4" (a letter said "em"), "an Intel", "a Snapdragon". */
const an = (name) => (/^[AEIOUaeiou]|^[FHLMNRSX]\d/.test(name) ? "an" : "a");
/** A split's name where room is short: "’18", "’09–16". */
const short = (name) => name.replace(/^20(\d\d)$/, "’$1").replace("2009–16", "’09–16");

/** A plain bar: the track is the whole, the fill the share. */
const track = (share) => `<span class="track"><i style="width: ${Math.min(1, share) * 100}%"></i></span>`;
/** A machine's cores, each lit as far as the run kept it busy on average. */
const lit = (busy, n) => `<span class="cells" style="--cores: ${n}" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i style="--f: ${Math.min(1, Math.max(0, busy - k)).toFixed(2)}"></i>`).join("")}</span>`;

/** The card heading a machine's column: its glyph and latest time, the model the OS names, the chip and memory, the
 * disk, or why the run isn't counted; the bar is a counted time on the slowest counted machine's scale. */
const tab = (m) => {
  const r = latest(m), h = (r ?? m.runs.at(-1))?.host, out = r?.left_out, longest = Math.max(...machines.map((x) => (x.runs.some(isFull) ? latest(x).duration_s : 0)));
  return `${glyph(modelOf(m))}<span class="t${out ? " out" : ""}">${r ? duration(r.duration_s) : "–"}</span><b>${escape(nameOf(m))}</b><small>${escape(chip(m))} · ${gb(h?.ram_bytes ?? 0)} GB</small><small${out ? ' class="tag"' : ""}>${out ? `Not counted: ${escape(out)}` : drive(h)}</small>${out || !r ? "" : track(r.duration_s / longest)}`;
};
/** The machine the page opens on: the one holding the fastest counted sync, which the headline states. */
const fastest = (list) => list.reduce((best, m, k) => (m.runs.some(isFull) && latest(m).duration_s < latest(list[best]).duration_s ? k : best), 0);

/** What a sync takes on the picked machine, a row each; memory and cores read against that machine's own. */
const ROWS = [
  (r) => `<span class="label">Memory at peak, of its ${gb(r.host.ram_bytes)} GB</span><b class="v">${bytes(r.peak_memory?.bytes)}</b>${track((r.peak_memory?.bytes ?? 0) / r.host.ram_bytes)}`,
  (r) => `<span class="label">Cores busy, on average</span><b class="v">${Math.round(cores(r))} of ${r.host.cores}</b>${lit(cores(r), r.host.cores)}`,
  (r) => `<span class="label">Disk</span><b class="v">${bytes(r.disk_bytes)}</b><small>kept, after writing ${bytes(r.written_bytes)}; same on every machine</small>`,
];

/** Hides the chips that don't hold every word typed; the picked machine's figures stay as they are. */
function find() {
  const words = $("find-input").value.toLowerCase().split(/\s+/).filter(Boolean), buttons = [...$("tabs").children];
  for (const button of buttons) button.hidden = !words.every((word) => button.textContent.toLowerCase().includes(word));
  $("find-none").hidden = buttons.some((button) => !button.hidden);
}
$("find-input").addEventListener("input", find);

function head(r) {
  // The time is Bitview's own sync: Bitcoin Core's download of the chain comes before it and isn't counted.
  const what = r.left_out ? `; left out of the bests: ${escape(r.left_out)}` : " and nothing else running";
  return `<h1>All of Bitview, synced in <span class="t">${duration(r.duration_s)}</span> on ${an(cpu(r))} ${escape(cpu(r))}</h1><div class="sync">${sync(r)}</div><p class="standing">On its ${drive(r.host)}, ${day(r.started_at)}, with <b>Bitcoin Core already synced</b> beside it${what}.</p>`;
}

/** The run as one bar on its own clock, a block for each split holding its minutes, and under it each split's name;
 * fit() writes what fits. */
function sync(r) {
  if (!r.years) return "";
  const shown = splits(r).map((seconds, k) => ({ seconds, k, name: SPLITS[k][0] })).filter(({ seconds }) => seconds > 0);
  const said = shown.map(({ name, seconds }) => `${name} ${duration(seconds)}`).join(", ");
  // Bare minutes keep their unit on the last block, as an axis states it once on its last tick.
  const blocks = shown.map(({ seconds }, k) => `<span style="flex: ${seconds} 1 0" data-full="${duration(seconds)}" data-short="${k === shown.length - 1 ? duration(seconds) : duration(seconds).replace(/^(\d+)m$/, "$1")}"></span>`).join("");
  const names = shown.map(({ name, k }) => `<span data-k="${k}" data-full="${escape(name)}" data-short="${escape(short(name))}"></span>`).join("");
  return `<div class="bar" role="img" aria-label="The sync by the chain's years, then computing: ${escape(said)}">${blocks}</div><div class="ticks" aria-hidden="true">${names}</div>`;
}
/** Two or more names in a row with 8 px between each and the next. */
const apart = (names) => names.every((name, k) => k === 0 || names[k - 1].offsetLeft + names[k - 1].offsetWidth + 8 <= name.offsetLeft);
/** Minutes go bare ("3" for "3m") together, but for the last, when a block can't hold its unit, and a block too narrow even for its
 * number stays plain. Each name sits at its block's start, inside the row: every one when they all fit apart, the
 * years short ("’18") together if that's what it takes; else 2009–16, computing and the even years between. */
function fit() {
  const row = document.querySelector(".ticks"), blocks = [...(document.querySelector(".sync .bar")?.children ?? [])];
  if (!row?.firstChild) return;
  const fits = (block) => block.scrollWidth <= block.clientWidth;
  for (const form of ["full", "short"]) {
    for (const block of blocks) block.textContent = block.dataset[form];
    if (blocks.every(fits)) break;
  }
  for (const block of blocks) if (!fits(block)) block.textContent = "";
  const names = [...row.children], width = row.clientWidth;
  const placed = (form) => {
    for (const name of names) name.textContent = name.dataset[form];
    names.forEach((name, k) => (name.style.left = `${Math.min(blocks[k].offsetLeft, width - name.offsetWidth)}px`));
    return apart(names);
  };
  let shown = names;
  if (!placed("full") && !placed("short")) {
    shown = [names[0]];
    for (const name of names.slice(1, -1)) if (name.dataset.k % 2 === 0 && apart([shown.at(-1), name, names.at(-1)])) shown.push(name);
    shown.push(names.at(-1));
  }
  for (const name of names) name.style.visibility = shown.includes(name) ? "" : "hidden";
}
document.fonts.ready.then(fit);
addEventListener("resize", fit);

/** The headline, its bar, and the needs rows, for the picked machine's latest run. */
function hero() {
  const r = latest(machines[machine]);
  $("head").innerHTML = head(r);
  fit();
  $("hero").ariaBusy = "false";
  $("hero").innerHTML = ROWS.map((row) => `<div class="row">${row(r)}</div>`).join("");
  // The strip was drawn again for the pick: the search, when shown, still holds.
  $("find").hidden = machines.length < SEARCH_FROM;
  find();
}

/** Every counted lap newest first, its splits on the latest lap's widths; the date once a day. */
function laps() {
  const all = fullSyncs(), el = $("history"), N = SPLITS.length;
  if (!all.length) return (el.innerHTML = "");
  const lead = splits(all.at(-1)), span = lead.reduce((a, b) => a + Math.max(b ?? 1, 1), 0), cols = lead.map((v) => `${Math.max(v ?? 1, 1)}fr`).join(" ");
  let shown = "";
  const rows = [...all].reverse().map((r) => {
    const d = day(r.started_at), first = d !== shown, g = grades(r, all), o = others(r, all);
    shown = d;
    return `<li data-label="${escape(r.label)}"${r === selected ? ' aria-current="true"' : ""}${first ? ' class="day"' : ""}><span>${first ? d : ""}</span><span class="c">${escape(rev(r).slice(0, 7))}</span><span class="row" style="grid-template-columns:${cols}">${g.slice(0, N).map((mark) => `<i class="l-${mark}"></i>`).join("")}</span><span class="t">${duration(r.duration_s)}</span><span class="g ${g[N]}">${g[N] === "best" ? "best" : g[N] === "none" ? "–" : `+${duration(r.duration_s - o[N], true)}`}</span><span class="m ${g[N + 1]}">${r.peak_memory ? bytes(r.peak_memory.bytes) : "–"}</span><span class="m ${g[N + 2]}">${r.from_zero?.total ? `${(r.from_zero.total[0] / 1e12).toFixed(1)} T` : "–"}</span></li>`;
  }).join("");
  el.innerHTML = `<p class="lkey"><span><i class="l-best"></i>the best split</span><span><i class="l-near"></i>within the noise</span><span><i class="l-slow"></i>noticeably slower</span></p><ol class="tower"><li class="heads" aria-hidden="true"><span>Date</span><span class="c">Build</span><span class="row">${SPLITS.map(([name], k) => `<span style="left:${(lead.slice(0, k).reduce((a, b) => a + Math.max(b ?? 1, 1), 0) / span) * 100}%">${short(name)}</span>`).join("")}</span><span style="text-align:right">Time</span><span style="text-align:right">Gap</span><span class="m">Memory</span><span class="m">Instr.</span></li>${rows}</ol>`;
  // Each label at its column's start, hidden where it would run into the one before.
  let end = -Infinity;
  for (const label of el.querySelectorAll(".heads .row span")) {
    const box = label.getBoundingClientRect(), hide = box.left < end + 6 || box.right > label.parentElement.getBoundingClientRect().right + 1;
    label.style.visibility = hide ? "hidden" : "";
    if (!hide) end = box.right;
  }
}
$("history").addEventListener("click", (e) => pick(runs().find((x) => x.label === e.target.closest("[data-label]")?.dataset.label)));
// A run picked from a list below opens above it, minute by minute.
for (const id of ["history", "runs"])
  $(id).addEventListener("click", (e) => e.target.closest("[data-label]") && $("minute-title").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }));

function tabs() {
  $("tabs").innerHTML = machines.map((m, k) => `<button type="button" aria-pressed="${k === machine}" data-k="${k}">${tab(m)}</button>`).join("");
  const row = $("tabs"), on = row.querySelector("[aria-pressed=true]");
  if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
}
function choose(k) {
  machine = k;
  selected = compared = null;
  tabs();
  render();
}
const named = () => machines.findIndex((m) => `#${m.name}` === decodeURIComponent(location.hash));
$("tabs").addEventListener("wheel", (e) => {
  const row = e.currentTarget, to = row.scrollLeft + e.deltaY;
  if (e.deltaX || e.ctrlKey || to < 0 || to > row.scrollWidth - row.clientWidth) return;
  e.preventDefault();
  row.scrollLeft = to;
}, { passive: false });
$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  history.replaceState(history.state, "", `#${machines[Number(b.dataset.k)].name}`);
  choose(Number(b.dataset.k));
});
addEventListener("hashchange", () => named() >= 0 && named() !== machine && choose(named()));

function status(el, words, again = null) {
  el.ariaBusy = "false";
  el.innerHTML = `<div class="status${again ? " failed" : ""}"><p>${escape(words)}</p>${again ? `<button type="button">Try again</button>` : ""}</div>`;
  if (again) el.querySelector("button").addEventListener("click", again);
}
function notice(words, again = null) {
  $("more").hidden = true;
  status($("hero"), words, again);
}
const meter = (words, share) => `<div class="meter" role="progressbar" aria-label="${escape(words)}" aria-valuenow="${Math.round(share * 100)}"><span style="width:${share * 100}%"></span></div>`;
const failure = (error) => (error instanceof Failure ? error.message : `The runs couldn't be read: ${error.message}`);

async function start() {
  $("more").hidden = true;
  $("hero").ariaBusy = "true";
  $("hero").querySelector(".status")?.remove();
  $("hero").insertAdjacentHTML("beforeend", meter("Reading the runs from GitHub", 0));
  try {
    ({ machines, capacity_only: capacityOnly } = await index());
  } catch (error) {
    return notice(failure(error), start);
  }
  if (!machines.length) return notice("No runs recorded yet.");
  // Machines with a counted run lead; the sort is stable, so each group keeps the index's order.
  machines.sort((a, b) => Number(b.runs.some(isFull)) - Number(a.runs.some(isFull)));
  choose(named() >= 0 ? named() : fastest(machines));
}

function table() {
  const list = [...runs()].reverse();
  $("runs").innerHTML = `<thead><tr><th>Commit</th><th>Started</th><th>Tip</th><th>Full run time</th><th>Indexing</th><th>Compute</th><th>Peak memory</th><th>Data dir</th><th>Read</th><th>Written</th></tr></thead><tbody>${list.map((r) => `<tr data-label="${escape(r.label)}" aria-selected="${r === selected}"><td><button type="button" class="pick" aria-pressed="${r === selected}">${escape(rev(r))}</button></td><td>${dated(r.started_at)}</td><td>${grouped(r.chain_height)}${r.build ? `, ${escape(r.build)}` : ""}${r.left_out ? `, <span class="reason" title="${escape(r.left_out)}">left out${r.left_out === r.build ? "" : `: ${escape(r.left_out)}`}</span>` : ""}</td><td>${duration(r.duration_s)}</td><td>${duration(split(r).indexing)}</td><td>${duration(split(r).compute)}</td><td>${bytes(r.peak_memory?.bytes)}</td><td>${bytes(r.disk_bytes)}</td><td>${bytes(r.read_bytes)}</td><td>${bytes(r.written_bytes)}</td></tr>`).join("")}</tbody>`;
}
$("runs").addEventListener("click", (e) => {
  const label = e.target.closest("tr[data-label]")?.dataset.label;
  if (label) pick(runs().find((r) => r.label === label));
});

const CHARTS = [
  { title: "Indexed height", get: (r) => [["height", r.curves.height]], fmt: grouped, axis: (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}k`) },
  { title: "Memory footprint", get: (r) => [["memory", r.curves.memory]], fmt: bytes, axis: bytes },
  { title: "CPU, cores busy", get: (r) => [["user", rate(r.curves.cpu_user_ms, 1 / 1000)], ["system", rate(r.curves.cpu_system_ms, 1 / 1000)]], fmt: (v) => v.toFixed(1), axis: (v) => v.toFixed(0) },
  { title: "Disk, per second", get: (r) => [["read", rate(r.curves.read_bytes)], ["written", rate(r.curves.written_bytes)]], fmt: (v) => `${bytes(v)}/s`, axis: bytes },
  { title: "Data directory", get: (r) => [["size", r.curves.disk_bytes]], fmt: bytes, axis: bytes },
];
const COLORS = ["var(--accent)", "light-dark(#2b6ce6, #6ea0ff)"];
let cross = null;
const runName = (run) => `${selected.machine === compared?.machine ? "" : `${machineWords(run.machine)} / `}${rev(run)}`;
/** The picked run's title, and every other run to compare it with. */
function titles() {
  $("run-title").innerHTML = `${escape(rev(selected))} <small>${dated(selected.started_at)} · ${escape(selected.status ?? "unknown")} in ${duration(selected.duration_s)}</small>`;
  $("compare").innerHTML = `<option value="">nothing</option>` + machines.flatMap((m, k) => [...m.runs].sort((a, b) => b.started_at - a.started_at || order(a.label, b.label)).filter((x) => x !== selected).map((x) => `<option value="${escape(JSON.stringify([k, x.label]))}"${x === compared ? " selected" : ""}>${escape(machineWords(m.name))} · ${escape(rev(x))} · ${duration(x.duration_s)}</option>`)).join("");
}
/** The charts' frames, empty, at the height they draw at: the page below stays put while a run's files are read. */
const frames = () => CHARTS.map((c) => `<div><h3>${c.title}</h3><div class="chart" style="height: 170px"></div><div class="legend">&nbsp;</div></div>`).join("");
/** The picked run's curves and bars, drawn once its files and the compared run's are read: only shown runs' are. */
let viewing = 0, near = false;
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  near = true;
  if (selected) view();
}).observe($("run-title"));
/** The page is drawn once the shown run is: its charts if they're near, else their empty frames. A failed read never gets here, so data-drawing stays and a page shot fails. */
const drawn = () => document.documentElement.removeAttribute("data-drawing");
async function view() {
  const ticket = ++viewing, wanted = [selected, compared].filter((run) => run && !run.samples);
  titles();
  if (!near) return void (($("charts").innerHTML = frames()), drawn());
  if (wanted.length) {
    const total = wanted.reduce((n, run) => n + sampleFiles(run).length, 0), said = "Reading the run's recordings from GitHub";
    let done = 0, failed = false;
    const reading = () => {
      if (ticket !== viewing || failed) return;
      $("charts").ariaBusy = "true";
      $("charts").innerHTML = meter(said, done / total) + frames();
    };
    $("comparison-note").hidden = true;
    for (const id of ["phases", "compute", "breakdown"]) $(id).innerHTML = "";
    reading();
    try {
      await Promise.all(wanted.map((run) => open(run, () => (done++, reading()))));
    } catch (error) {
      failed = true;
      if (ticket === viewing) status($("charts"), failure(error), view);
      return;
    }
    if (ticket !== viewing) return;
  }
  detail();
  bars();
  drawn();
}
function detail() {
  const tips = [selected, compared].map((run) => run?.tip ?? NaN);
  const height = compared && tips.every(Number.isFinite) ? Math.min(...tips) : null;
  const mine = comparisonRun(selected, height), theirs = compared ? comparisonRun(compared, height) : null;
  const valid = height != null && mine && theirs;
  const r = valid ? mine : selected, o = valid ? theirs : compared;
  const reached = [selected, compared].map((run, k) => run?.chain_height ?? tips[k]);
  $("comparison-note").hidden = !compared;
  $("comparison-note").textContent = valid
    ? `Charts cut through initial indexed height ${grouped(height)} (linear estimates between samples): ${runName(selected)} ${duration(r.duration_s)}, ${runName(compared)} ${duration(o.duration_s)} to index. ${runName(reached[0] >= reached[1] ? selected : compared)} went ${grouped(Math.abs(reached[0] - reached[1]))} more blocks (${grouped(reached[0])} vs ${grouped(reached[1])}). Memory and disk are sampled at that time; later compute work is excluded. These are indexing times; whole-run values are above. Select nothing for full curves.`
    : "No common recorded indexing range, or a run short of a whole sync: showing whole runs; time and resources are not height matched.";
  const shades = { indexing: "var(--cycle-indexing)", compute: "var(--cycle-compute)", "catch-up": "var(--cycle-catch-up)" };
  $("phases").innerHTML = [...new Set(r.cycles.map((c) => c.name))].map((n) => `<span><i style="--c: ${shades[n]}"></i>${n} ${duration(phase(r, n))}</span>`).join("");
  const tmax = Math.max(r.duration_s, o?.duration_s ?? 0);
  $("charts").ariaBusy = "false";
  $("charts").innerHTML = CHARTS.map((c, k) => `<div><h3 id="chart-title-${k}">${c.title}</h3><div class="chart" data-k="${k}"></div><div class="legend" data-k="${k}"></div></div>`).join("");
  for (const el of $("charts").querySelectorAll(".chart")) {
    const c = CHARTS[Number(el.dataset.k)], w = el.clientWidth || 500, h = 170, pad = { l: 52, r: 8, t: 8, b: 22 };
    const mine = c.get(r), theirs = o ? c.get(o) : [];
    const vmax = Math.max(1e-9, ...[...mine, ...theirs].flatMap(([, p]) => p.map(([, v]) => v))) * 1.08;
    const x = (t) => pad.l + (t / tmax) * (w - pad.l - pad.r), y = (v) => h - pad.b - (v / vmax) * (h - pad.t - pad.b);
    let svg = r.cycles.map((cy) => `<rect x="${x(cy.start)}" y="${pad.t}" width="${Math.max(0, x(cy.end) - x(cy.start))}" height="${h - pad.t - pad.b}" fill="${shades[cy.name]}"/>`).join("");
    for (let k = 0; k <= 3; k++) {
      const v = (vmax / 3) * k;
      svg += `<line class="gridline" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${c.axis(v)}</text>`;
    }
    const step = tmax > 3 * 3600 ? 3600 : tmax > 3600 ? 1800 : 600;
    for (let t = step; t < tmax; t += step) svg += `<text x="${x(t)}" y="${h - 6}" text-anchor="middle">${duration(t)}</text>`;
    const path = (p) => p.map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join("");
    theirs.forEach(([, p], i) => (svg += `<path class="series" d="${path(p)}" stroke="var(--compare)" stroke-dasharray="4 3" opacity="${i ? 0.6 : 1}"/>`));
    mine.forEach(([, p], i) => (svg += `<path class="series" d="${path(p)}" stroke="${COLORS[i]}"/>`));
    svg += `<line class="cross" y1="${pad.t}" y2="${h - pad.b}" visibility="hidden"/>`;
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" height="${h}" aria-labelledby="chart-title-${el.dataset.k}">${svg}</svg>`;
    el._frame = { x, pad, w, tmax, mine, theirs, c, ends: [r.duration_s, o?.duration_s] };
  }
  readAt(null);
}
const at = (p, t) => {
  let v = null;
  for (const [pt, pv] of p) {
    if (pt > t) break;
    v = pv;
  }
  return v;
};
function readAt(t) {
  for (const el of $("charts").querySelectorAll(".chart")) {
    const f = el._frame, legend = $("charts").querySelector(`.legend[data-k="${el.dataset.k}"]`), line = el.querySelector(".cross");
    if (!f) continue;
    line.setAttribute("visibility", t === null ? "hidden" : "visible");
    if (t !== null) line.setAttribute("x1", f.x(t)), line.setAttribute("x2", f.x(t));
    const value = (p, end) => (!p.length ? null : t === null ? (f.c.title.startsWith("CPU") || f.c.title.startsWith("Disk,") ? p.reduce((m, [, v]) => Math.max(m, v), 0) : p.at(-1)?.[1]) : t > end ? null : at(p, t));
    const word = t === null && (f.c.title.startsWith("CPU") || f.c.title.startsWith("Disk,")) ? "max " : "";
    legend.innerHTML = [
      ...f.mine.map(([name, p], i) => `<span><i style="--c: ${COLORS[i]}"></i>${name} <b>${word}${value(p, f.ends[0]) == null ? "–" : f.c.fmt(value(p, f.ends[0]))}</b></span>`),
      ...f.theirs.map(([name, p]) => `<span><i class="dashed" style="--c: var(--compare)"></i>${escape(runName(compared))} ${name} <b>${word}${value(p, f.ends[1]) == null ? "–" : f.c.fmt(value(p, f.ends[1]))}</b></span>`),
    ].join("") + (t === null ? "" : `<span>at <b>${duration(t)}</b></span>`);
  }
}
$("charts").addEventListener("pointermove", (e) => {
  const el = e.target.closest(".chart");
  if (!el?._frame) return;
  const f = el._frame, box = el.getBoundingClientRect(), px = ((e.clientX - box.left) / box.width) * f.w;
  readAt(Math.max(0, Math.min(f.tmax, ((px - f.pad.l) / (f.w - f.pad.l - f.pad.r)) * f.tmax)));
});
$("charts").addEventListener("pointerleave", () => readAt(null));
$("compare").addEventListener("change", () => {
  const value = $("compare").value;
  if (!value) compared = null;
  else {
    const [k, label] = JSON.parse(value);
    compared = machines[k].runs.find((x) => x.label === label);
  }
  view();
});
function barList(el, rows, other, fmt, empty = "Not recorded for this run.") {
  const names = [...rows.map(([n]) => n), ...(other ?? []).map(([n]) => n).filter((n) => !rows.some(([m]) => m === n))];
  const max = Math.max(1e-9, ...rows.map(([, v]) => v), ...(other ?? []).map(([, v]) => v));
  el.innerHTML = names.map((name) => {
    const v = rows.find(([n]) => n === name)?.[1], o = other?.find(([n]) => n === name)?.[1];
    const bar = (value, cls) => (value == null ? "" : `<span class="bar${cls}" style="width:${(value / max) * 100}%"></span>`);
    return `<div class="row"><span class="name" title="${escape(name)}">${escape(name)}</span><span class="track">${bar(v, "")}${other ? bar(o, " other") : ""}</span><span class="value">${v == null ? "–" : fmt(v)}${other ? `<small>${o == null ? "–" : fmt(o)}</small>` : ""}</span></div>`;
  }).join("") || `<span class="name">${escape(empty)}</span>`;
}
function bars() {
  $("totals-note").hidden = !compared;
  $("totals-note").textContent = compared ? `Whole-run totals, not height matched: solid ${runName(selected)} (${grouped(selected.chain_height)} blocks); dashed ${runName(compared)} (${grouped(compared.chain_height)} blocks). Plugin instructions and the final component disk breakdown have no height samples; neither is scaled or cut.` : "";
  barList($("compute"), selected.from_zero.plugins, compared?.from_zero.plugins, INSTRUCTIONS.fmt, `Not recorded: ${noCounts(selected)}.`);
  barList($("breakdown"), selected.breakdown, compared?.breakdown, bytes);
}

/** Thresholds are measured noise (bench-metric/work/compare.mjs); `wall` is held only to runs that held the mini's lock. */
function against() {
  const pool = poolOf(runs(), selected), note = $("best-note"), why = selected.left_out;
  $("best-count").textContent = "";
  $("best").innerHTML = "";
  if (!pool.includes(selected)) return (note.textContent = why ? `Left out of the bests: ${why}` : "Pick a counted run to hold it to the best.");
  if (pool.length < 2) return (note.textContent = "No other full sync of this machine and profile to hold it to yet.");
  const { apart, rows } = judge(selected, pool), held = rows.filter((row) => row.seen);
  $("best-count").textContent = held.length ? `${held.filter((row) => row.worse).length} of ${held.length} noticeably worse` : "";
  note.textContent = `Best of up to ${pool.length} full syncs on this machine and profile. Worse: a time over ${TIME.worse * 100}% and ${TIME.gap} s above the best, held only to runs that held the mini's lock; memory over ${MEMORY.worse * 100}%, instructions over ${INSTRUCTIONS.worse * 100}%. Stages and memory are held to runs ${selected.silent_payments ? "with" : "without"} silent payments; a plugin, its instructions computing the chain from zero alone, to every run that recorded it${selected.from_zero.total == null ? ` (this run has no plugin rows: ${noCounts(selected)})` : ""}. Compute instructions from zero is that whole recompute's, its imports and what no plugin accounts for included; the cycles under a row are shown and never judged. Indexing is cut at a shared height, the rest are whole runs${apart ? `, their tips up to ${grouped(apart)} blocks apart` : ""}. A row under its floor (${TIME.floor} s, ${INSTRUCTIONS.fmt(INSTRUCTIONS.floor)}) is listed and not judged, and a best under it reads as the floor.`;
  const best = (row) => (row.seen ? `${row.best.floored ? "≤ " : ""}${row.unit.fmt(row.best.value)}` : "–");
  const holder = (row) => (row.small ? `under ${row.unit.fmt(row.unit.floor)}` : !row.seen ? "no other run" : row.best.run === selected ? "this run" : `<button type="button" class="pick" data-label="${escape(row.best.run.label)}">${escape(rev(row.best.run))}</button>`);
  $("best").innerHTML = `<thead><tr><th>Category</th><th>This run</th><th>Best</th><th>Over</th></tr></thead><tbody>${rows.map((row) => `<tr data-name="${escape(row.name)}" tabindex="-1"><td>${escape(row.name).replace(/_/g, "_<wbr>")}</td><td>${row.unit.fmt(row.value)}${row.cycles == null ? "" : `<small>${row.unit.fmt(row.cycles)} cycles</small>`}</td><td>${best(row)}<small>${holder(row)}</small></td><td class="over${row.worse ? " worse" : ""}">${!row.seen ? "–" : row.best.run === selected ? "best" : `${row.best.floored ? "≥ " : "+"}${percentText(row.percent)}%`}</td></tr>`).join("")}</tbody>`;
}
$("best").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-label]");
  if (!button) return;
  const name = button.closest("tr").dataset.name;
  pick(runs().find((r) => r.label === button.dataset.label));
  // Redrawn with the picked run as the row's best, so with no button: the row keeps the place, or the title.
  ($("best").querySelector(`tr[data-name="${CSS.escape(name)}"]`) ?? $("best-title")).focus();
});

const cellDetails = new Map();
function capacity() {
  const all = machines[machine].capacity, section = $("capacity");
  section.hidden = !all.length;
  if (!all.length) return;
  // Only runs of the last run's rule and profile, from a clean tree, are held to each other.
  const last = all.at(-1), shown = all.filter((r) => r.rule === last.rule && r.profile === last.profile && !r.dirty);
  const commits = [];
  for (const run of shown) {
    const column = commits.find((c) => c.revision === run.revision);
    if (column) column.runs.push(run);
    else commits.push({ revision: run.revision, runs: [run] });
  }
  const modes = [...new Set(shown.flatMap((r) => r.cells.map((c) => c.mode)))];
  let flagged = 0, judged = 0;
  cellDetails.clear();
  $("capacity-tables").innerHTML = modes.map((mode) => {
    const names = [...new Set(shown.flatMap((r) => r.cells.filter((c) => c.mode === mode).map((c) => c.name)))];
    const rows = names.map((name) => {
      // A cell: the runs of the column that measured the class, held to the best only when enough did and the tip stood still.
      const cells = commits.map(({ runs }) => {
        const found = runs.flatMap((r) => r.cells.filter((c) => c.mode === mode && c.name === name));
        return found.length ? { found, value: mean(found.map((c) => c.perCpu)), judged: found.length >= CAPACITY.runs && !found.some((c) => c.moved) } : null;
      });
      const best = Math.max(...cells.filter((c) => c?.judged).map((c) => c.value));
      return `<tr><th scope="row">${escape(name).replace(/_/g, "_<wbr>")}</th>${cells.map((cell, k) => {
        if (!cell) return '<td class="none">not measured</td>';
        const { found, value } = cell, field = (key) => mean(found.map((c) => c[key]));
        const bad = cell.judged && worse(value, best, CAPACITY);
        if (k === commits.length - 1 && cell.judged) (judged++, bad && flagged++);
        const why = found.some((c) => c.moved) ? "tip moved" : `n=${found.length}`;
        const key = `${mode}/${name}/${k}`;
        cellDetails.set(key, `${rev(commits[k].runs[0])}, ${mode} ${name}: ${found.length} run${found.length > 1 ? "s" : ""}: p50 ${field("p50").toFixed(2)} ms, p99 ${field("p99").toFixed(1)} ms at ${grouped(field("rate"))} req/s; server CPU ${(1000 / value).toFixed(3)} ms and driver CPU ${field("driver").toFixed(3)} ms per request; machine at least ${Math.min(...found.map((c) => c.idle))}% idle${found.some((c) => c.moved) ? "; the chain's tip moved during the measure, so it is not held to the best" : found.length < CAPACITY.runs ? `; under ${CAPACITY.runs} runs, so it is not held to the best` : ""}.`);
        return `<td><button type="button" class="pick" aria-pressed="false" data-key="${escape(key)}">${CAPACITY.fmt(value)}<small>p99 ${field("p99").toFixed(1)}</small><small class="over${bad ? " worse" : ""}">${cell.judged ? (value === best ? "best" : signed(percentOver(value, best))) : why}</small></button></td>`;
      }).join("")}</tr>`;
    });
    const head = commits.map(({ revision, runs }) => `<th scope="col"><a href="${REPO}${escape(revision)}">${escape(rev(runs[0]))}</a><small>${runs.length} run${runs.length > 1 ? "s" : ""}</small></th>`).join("");
    return `<div class="cap"><div class="table"><table class="fit"><caption>${escape(mode[0].toUpperCase() + mode.slice(1))}</caption><thead><tr><th scope="col">Route class</th>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div><p class="readout" aria-live="polite">Tap a value for its p50, rate and CPU per request.</p></div>`;
  }).join("");
  const heights = shown.map((r) => r.chain_height).filter(Number.isFinite), apart = heights.length ? Math.max(...heights) - Math.min(...heights) : 0;
  $("capacity-count").textContent = judged ? `last commit: ${flagged} of ${judged} noticeably worse` : "";
  $("capacity-note").textContent = `A cell is requests per second of the server's CPU time, at p99 ≤ ${last.p99Bound} ms. It is flagged when more than ${CAPACITY.worse * 100}% under the best any commit measured on this machine.`;
  $("capacity-fine").textContent = `Cold reads keys not read before, warm the latest ones; a commit's cell is the mean of its runs, p99 in ms under each value, the machine at least ${last.idleMin}% idle. A cell is held to the best only when at least ${CAPACITY.runs} runs measured it and the chain's tip stood still (n=, tip moved); "not measured" means no run measured that class. The tables scroll sideways when the commits do not fit. Runs of rule ${last.rule}, profile ${last.profile}, clean tree${shown.length < all.length ? `; ${all.length - shown.length} others of another rule, profile or a dirty tree are left out` : ""}${apart ? `; tips up to ${grouped(apart)} blocks apart` : ""}.`;
}
$("capacity-tables").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-key]");
  if (!button) return;
  const cap = button.closest(".cap");
  for (const other of cap.querySelectorAll("button[aria-pressed=true]")) other.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", "true");
  cap.querySelector(".readout").textContent = cellDetails.get(button.dataset.key);
});

function pick(r) {
  if (!r) return;
  const focused = document.activeElement?.closest?.("#runs tr[data-label]")?.dataset.label;
  selected = r;
  if (compared === r) compared = null;
  laps();
  table();
  against();
  view();
  if (focused) $("runs").querySelector(`tr[data-label="${CSS.escape(focused)}"] .pick`)?.focus();
}
function render() {
  const { skipped } = machines[machine];
  $("skipped").textContent = (skipped.length ? ` Not readable, so left out: ${skipped.join(", ")}.` : "") + (capacityOnly.length ? ` Capacity runs of ${capacityOnly.join(", ")} have no full sync beside them, so are not shown.` : "");
  if (!runs().length) return notice("None of this machine's runs could be read.");
  $("more").hidden = false;
  hero();
  capacity();
  selected ??= fullSyncs().at(-1) ?? runs().at(-1);
  pick(selected);
}

let resizing = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(resizing);
  resizing = requestAnimationFrame(() => selected && (laps(), [selected, compared].every((run) => !run || run.samples) && detail()));
});
start();
