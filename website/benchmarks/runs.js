// How benches/ is read, shared by the page and scripts/benches.mjs. The script reads every recording once and writes
// benches/index.json, each run's figures without its samples; the page opens on that index and reads a run's own files
// only when the run is shown or compared.

const RAW = "https://raw.githubusercontent.com/bitcoinresearchkit/mono/next/benches/";
/** A run's files, all but memory.csv optional: older runs lack them. */
export const RUN_FILES = ["metadata.txt", "run.csv", "memory.csv", "io.csv", "cpu.csv", "disk.csv", "progress.csv", "timings.csv", "disk_breakdown.csv", "serial_compute.csv"];
/** The files the samples, curves and breakdown come from: all `open` reads, the index holding the rest. */
const SAMPLE_FILES = ["memory.csv", "io.csv", "cpu.csv", "disk.csv", "progress.csv", "disk_breakdown.csv"];
/** The files of a run `open` reads. @param {{files: string[]}} run */
export const sampleFiles = (run) => run.files.filter((name) => SAMPLE_FILES.includes(name));
/** Runs without this plugin aren't like for like in what adds the plugins' work up. */
const SILENT_PAYMENTS = "silent_payments";
const POINTS = 400;

export class Failure extends Error {}
/** @param {string} url */
async function get(url) {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Failure("GitHub can't be reached from here just now: offline, or blocked?");
  }
  if (response.ok || response.status === 404) return response;
  throw new Failure(`GitHub answered ${response.status}${response.status >= 500 ? ", its own trouble" : ""}.`);
}
/** @type {Map<string, Promise<string | null>>} */
const texts = new Map();
/** A file under benches/, null when absent. @param {string} path */
function text(path) {
  if (!texts.has(path)) {
    const url = RAW + path.split("/").map(encodeURIComponent).join("/");
    texts.set(path, get(url).then((r) => (r.ok ? r.text() : null)).catch((error) => (texts.delete(path), Promise.reject(error))));
  }
  return texts.get(path);
}
/** Rust's order (by bytes). */
export const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const byTime = (a, b) => a.started_at - b.started_at || order(a.label, b.label);

/** The machines as benches/index.json lists them. */
export async function index() {
  const body = await text("index.json");
  if (body == null) throw new Failure("GitHub has no benches/index.json on next.");
  return JSON.parse(body);
}
/** Reads a run's own files into it: its samples, curves and disk breakdown. `told` hears of each file read. */
export async function open(run, told = () => {}) {
  const contents = Object.fromEntries(await Promise.all(sampleFiles(run).map(async (name) => [name, await text(`${run.folder}/${name}`).then((t) => (told(), t))])));
  const { samples, curves, breakdown } = sampled(run.folder, contents);
  return Object.assign(run, { samples, curves, breakdown });
}

/** A file's lines, as Rust's `lines()` reads them. */
const lines = (s) => (s === "" ? [] : s.replace(/\n$/, "").split("\n").map((line) => line.replace(/\r$/, "")));
/** A number as Rust's `f64::from_str` reads one (nothing empty, no spaces). */
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
/** A killed recorder leaves a malformed last row (dropped) or no header (`null`). */
function csv(content, file) {
  if (content == null) return null;
  const [head, ...rest] = lines(content);
  if (head === undefined) return null;
  const header = head.split(",");
  const rows = rest.filter((line) => line !== "").map((line) => line.split(","));
  const last = rows.at(-1);
  if (last && (last.length !== header.length || last.some((field) => field === ""))) rows.pop();
  return {
    header,
    numbers(name) {
      const k = header.indexOf(name);
      if (k < 0) return [];
      return rows.map((row) => {
        const field = row[k] ?? "";
        if (!NUMBER.test(field)) throw new Error(`${file}: ${name} ${JSON.stringify(field)}: not a number`);
        return Number(field);
      });
    },
    strings(name) {
      const k = header.indexOf(name);
      return k < 0 ? [] : rows.map((row) => row[k] ?? "");
    },
  };
}
function timeSeries(content, file) {
  const sheet = csv(content, file);
  const times = sheet ? sheet.numbers("timestamp_ms").map((ms) => ms / 1000) : [];
  const columns = new Map(sheet ? sheet.header.filter((name) => name !== "timestamp_ms").map((name) => [name, sheet.numbers(name)]) : []);
  return {
    times,
    column: (name) => ({ times, values: columns.get(name) ?? [] }),
    last: (name) => columns.get(name)?.at(-1) ?? null,
    growth: (name) => (columns.get(name)?.length ? columns.get(name).at(-1) - columns.get(name)[0] : null),
    max: (name) => (columns.get(name)?.length ? columns.get(name).reduce((a, b) => Math.max(a, b)) : null),
  };
}
const metadata = (content) => new Map(lines(content ?? "").flatMap((line) => (line.includes("=") ? [[line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]] : [])));
const startedAt = (meta) => (/^\+?\d+$/.test(meta.get("started_at_unix") ?? "") ? Number(meta.get("started_at_unix")) : 0);
function runPhase(sheet, phase) {
  const k = sheet?.strings("phase").indexOf(phase) ?? -1;
  return k < 0 ? null : { ms: sheet.numbers("duration_ms")[k], status: sheet.strings("status")[k] };
}
const statusOf = (sheet) => runPhase(sheet, "bootstrap")?.status ?? null;

/** The indexer's heights; the file also logs the plugins' (`source`). */
function progress(content, file) {
  const sheet = csv(content, file);
  if (!sheet) return { times: [], values: [] };
  const times = sheet.numbers("timestamp_ms"), heights = sheet.numbers("height"), sources = sheet.strings("source");
  const points = { times: [], values: [] };
  for (let i = 0; i < Math.min(times.length, heights.length); i++) {
    if (sources[i] !== "indexer") continue;
    points.times.push(times[i] / 1000);
    points.values.push(heights[i]);
  }
  return points;
}
function timings(content, file) {
  const sheet = csv(content, file);
  if (!sheet) return [];
  const starts = sheet.numbers("start_ms"), durations = sheet.numbers("duration_ms"), phases = sheet.strings("phase"), plugins = sheet.strings("plugin");
  return Array.from({ length: Math.min(phases.length, plugins.length, starts.length, durations.length) }, (_, i) => ({ phase: phases[i], plugin: plugins[i], start: starts[i] / 1000, duration: durations[i] / 1000 }));
}
function breakdown(content, file) {
  const sheet = csv(content, file);
  if (!sheet) return [];
  const bytes = sheet.numbers("physical_bytes");
  return sheet.strings("component").slice(0, bytes.length).map((component, i) => [component, bytes[i]]).sort((a, b) => b[1] - a[1]);
}
function cycles(timed, end) {
  const starts = timed.filter((t) => t.phase === "import" && t.plugin === "indexer").map((t) => t.start);
  let computed = false;
  return starts.map((start, k) => {
    const until = Math.max(starts[k + 1] ?? end, start);
    const indexing = timed.filter((t) => t.phase === "compute" && t.plugin === "indexer" && t.start >= start && t.start < until).reduce((total, t) => total + t.duration, 0);
    const name = indexing * 2 >= until - start ? "indexing" : computed ? "catch-up" : ((computed = true), "compute");
    return { name, start, end: until, indexing };
  });
}
/** The indexer is left out; the UTXO history walk, which no plugin owns, says it is shared.
 * @returns {{plugins: [string, number, number | null][], total: [number, number | null] | null, legacy?: boolean}} the file lacks the counter columns */
function serialCompute(content, file) {
  const sheet = csv(content, file);
  const counts = sheet?.numbers("instructions");
  if (!counts?.length) return { plugins: [], total: null, legacy: sheet != null && !sheet.header.includes("instructions") };
  const cycles = sheet.numbers("cycles");
  const rows = sheet.strings("plugin").slice(0, counts.length).map((plugin, i) => [plugin, counts[i], cycles[i] ?? null]);
  const total = rows.find(([plugin]) => plugin === "total");
  return {
    plugins: rows.filter(([plugin]) => !["total", "unattributed", "indexer"].includes(plugin)).map(([plugin, ...rest]) => [plugin === "walk" ? "walk (shared)" : plugin, ...rest]).sort(([a], [b]) => order(a, b)).sort((a, b) => b[1] - a[1]),
    total: total ? [total[1], total[2]] : null,
  };
}
/** As Rust rounds: half away from zero. */
const round = (v, digits) => (Math.sign(v) * Math.round(Math.abs(v) * 10 ** digits)) / 10 ** digits;
function lowerBound(values, value, end = values.length) {
  let lo = 0, hi = end;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
/** Linear estimates between recorded samples; never extrapolate. */
function boundary(keys, values, value, end = keys.length) {
  const i = lowerBound(keys, value, end);
  if (i === end || (i === 0 && keys[i] !== value)) return null;
  if (keys[i] === value) return values[i];
  return values[i - 1] + (values[i] - values[i - 1]) * (value - keys[i - 1]) / (keys[i] - keys[i - 1]);
}
export function thin(series, end = null) {
  const { times, values } = series;
  let length = Math.min(times.length, values.length), last;
  if (end != null) {
    last = boundary(times, values, end, length);
    if (last == null) return [];
    length = lowerBound(times, end, length) + 1;
  }
  const count = Math.min(length, POINTS);
  return Array.from({ length: count }, (_, k) => {
    const i = length <= POINTS ? k : Math.floor((k * (length - 1) + (POINTS - 1) / 2) / (POINTS - 1));
    return i === length - 1 && end != null ? [round(end, 1), last] : [round(times[i], 1), values[i]];
  });
}
/** How many height samples initial indexing took; later catch-up includes compute work. */
const indexingCount = (height, indexingEnd_s) => lowerBound(height.times, indexingEnd_s);
/** When initial indexing reached `height`, in seconds; null past what it indexed. */
const reached = (heights, indexingEnd_s, height) => boundary(heights.values, heights.times, height, indexingCount(heights, indexingEnd_s));
export const indexedAt = (run, height) => reached(run.samples.height, run.indexingEnd_s, height);
/** The first block of each year from 2010 (UTC), from the chain: where a run's years split. */
const YEARS = [[2010, 32490], [2011, 100410], [2012, 160037], [2013, 214563], [2014, 277996], [2015, 336861], [2016, 391182], [2017, 446033], [2018, 501961], [2019, 556459], [2020, 610691], [2021, 663913], [2022, 716599], [2023, 769787], [2024, 823786], [2025, 877259], [2026, 930341]];

/** What a run's samples files hold, the parts of a run the index leaves out: the series, their thinned curves and the
 * disk breakdown, with the tables the figures read. */
function sampled(folder, contents) {
  const at = (name) => `${folder}/${name}`;
  const [memory, io, cpu, disk] = ["memory.csv", "io.csv", "cpu.csv", "disk.csv"].map((name) => timeSeries(contents[name], at(name)));
  if (!memory.times.length) throw new Error("no memory samples");
  const samples = {
    height: progress(contents["progress.csv"], at("progress.csv")), memory: memory.column("physical_bytes"),
    cpu_user_ms: cpu.column("user_ms"), cpu_system_ms: cpu.column("system_ms"),
    read_bytes: io.column("read_bytes"), written_bytes: io.column("written_bytes"),
    disk_bytes: disk.column("physical_bytes"),
  };
  return {
    memory, io, cpu, disk, samples,
    curves: Object.fromEntries(Object.entries(samples).map(([key, points]) => [key, thin(points)])),
    breakdown: breakdown(contents["disk_breakdown.csv"], at("disk_breakdown.csv")),
  };
}

/** A run read from its files (`contents`: name to text, null when absent): its figures, which the index holds, and
 * what `sampled` reads. */
export function read(folder, contents) {
  const at = (name) => `${folder}/${name}`;
  const { memory, io, cpu, disk, samples, curves, breakdown } = sampled(folder, contents), heights = samples.height;
  const info = metadata(contents["metadata.txt"]), run = csv(contents["run.csv"], at("run.csv"));
  const timed = timings(contents["timings.csv"], at("timings.csv"));
  const ms = runPhase(run, "bootstrap")?.ms;
  const end = ms != null ? ms / 1000 : memory.times.at(-1);
  const peak = [["peak_physical_bytes", "peak footprint"], ["peak_resident_bytes", "peak resident"]].map(([column, name]) => [name, memory.max(column)]).find(([, bytes]) => bytes != null);
  const growth = (counters, column, scale = 1) => (counters.growth(column) == null ? null : round(counters.growth(column) / scale, 1));
  const bootstrap = cycles(timed, end);
  const firstCompute = bootstrap.find((c) => c.name !== "indexing")?.start ?? end;
  const indexingEnd_s = bootstrap[0]?.name === "indexing" ? firstCompute : 0;
  const facts = factsOf(info, folder);
  return {
    folder,
    files: RUN_FILES.filter((name) => contents[name] != null),
    ...facts,
    status: statusOf(run),
    duration_s: round(end, 1),
    indexingEnd_s,
    // The first height initial indexing logged (every 100th block): 0 on an empty data directory, null when the run
    // began with compute, the chain already indexed. Catch-up after compute doesn't count.
    indexed_from: indexingEnd_s > 0 ? heights.values[0] ?? null : null,
    // The height initial indexing reached, at most the chain's: what two runs are cut at to compare.
    tip: Math.min(facts.chain_height ?? Infinity, heights.values[indexingCount(heights, indexingEnd_s) - 1] ?? NaN),
    // When initial indexing from block 0 reached the first block of each year (YEARS), in seconds, null past its tip: the
    // run's splits, in the index so the years draw without the run's files.
    years: indexingEnd_s > 0 && heights.values[0] === 0 ? YEARS.map(([, height]) => reached(heights, indexingEnd_s, height)).map((t) => (t == null ? null : round(t, 1))) : null,
    peak_memory: peak ? { name: peak[0], bytes: peak[1] } : null,
    memory_end: samples.memory.values.at(-1) ?? null,
    read_bytes: io.growth("read_bytes"),
    written_bytes: io.growth("written_bytes"),
    cpu_user_s: growth(cpu, "user_ms", 1000),
    cpu_system_s: growth(cpu, "system_ms", 1000),
    disk_bytes: disk.last("physical_bytes"),
    cycles: bootstrap.map((c) => ({ name: c.name, start: round(c.start, 1), end: round(c.end, 1), indexing: round(c.indexing, 1) })),
    from_zero: serialCompute(contents["serial_compute.csv"], at("serial_compute.csv")),
    recompute: runPhase(run, "serial_compute"),
    silent_payments: timed.some((t) => t.plugin === SILENT_PAYMENTS),
    samples, curves, breakdown,
  };
}
function factsOf(info, folder) {
  const said = (key) => info.get(key) || null;
  const number = (key) => (NUMBER.test(info.get(key) ?? "") ? Number(info.get(key)) : null);
  const cut = folder.indexOf("/");
  return {
    machine: cut < 0 ? folder : folder.slice(0, cut),
    label: cut < 0 ? "run" : folder.slice(cut + 1),
    started_at: startedAt(info),
    revision: said("revision"),
    build: said("build"),
    profile: said("profile"),
    dirty: info.get("dirty") === "true",
    host: { model: said("model"), cpu: said("cpu"), ram_bytes: number("ram_bytes"), storage: said("storage"), cores: number("parallelism"), os: said("target_os"), cache_bytes: number("cache_budget") },
    chain_height: number("chain_height"),
    // Resumed when the data directory already held plugin data: its time isn't a full sync's.
    resumed: info.get("start") === "resumed",
    // `locked=true` (appended by the driver that copied the recording): the only runs a wall time is held to.
    locked: info.get("locked") === "true",
    // Left out of the bests (the reason, else null): an absent key stays in.
    left_out:
      info.get("comparable") === "false"
        ? said("comparable_reason") ?? "comparable=false with no comparable_reason"
        : (number("rayon_threads") ?? Infinity) < number("parallelism")
          ? `rayon pool of ${number("rayon_threads")} threads on ${number("parallelism")} CPUs`
          : null,
  };
}
/** A capacity recording (metadata.txt and capacity.csv, a load driver's). */
export function readCapacity(folder, contents) {
  const sheet = csv(contents["capacity.csv"], `${folder}/capacity.csv`), info = metadata(contents["metadata.txt"]), run = factsOf(info, folder);
  if (!sheet) throw new Error("no capacity rows");
  if (!run.revision) throw new Error("metadata.txt names no revision");
  const rule = info.get("capacity_rule");
  if (!rule) throw new Error("metadata.txt names no capacity_rule");
  // A term missing or empty is NaN, so the run is left out by name.
  const terms = metadata(rule.replaceAll(" ", "\n")), term = (/** @type {string} */ key) => Number(terms.get(key) || NaN), p99Bound = term("p99_ms"), idleMin = term("idle_min");
  if (!(p99Bound > 0 && idleMin >= 0)) throw new Error(`capacity_rule names no p99_ms or idle_min: ${rule}`);
  const [modes, classes, moved] = ["mode", "class", "tip_moved"].map((name) => sheet.strings(name));
  const [rate, p50, p99, perCpu, driver, idle, n] = ["rate", "p50_ms", "p99_ms", "req_per_cpu_s", "driver_cpu_ms_per_req", "min_idle_pct", "n_at_best"].map((name) => sheet.numbers(name));
  return { ...run, rule, p99Bound, idleMin, cells: modes.map((mode, k) => ({ mode, name: classes[k], rate: rate[k], p50: p50[k], p99: p99[k], perCpu: perCpu[k], driver: driver[k], idle: idle[k], n: n[k], moved: moved[k] === "true" })) };
}

/** Why a run is short of a complete sync from block 0 into an empty data directory, in words; null for a whole sync.
 * Only whole syncs are recorded: benches.mjs refuses any other, and post.mjs keeps them off next. */
export const partial = (r) =>
  r.status !== "complete" ? (r.status ?? "no status") : r.resumed ? "resumed" : r.indexed_from == null ? "compute only" : r.indexed_from > 0 ? `indexed from block ${r.indexed_from.toLocaleString("en-US")}` : null;
/** A full sync: a whole sync not left out. Only these are held to each other. */
export const isFull = (r) => !r.left_out;
/** The full syncs `run` is held to: its machine's (`runs`), of its profile. */
export const poolOf = (runs, run) => runs.filter((r) => isFull(r) && r.profile === run.profile);
