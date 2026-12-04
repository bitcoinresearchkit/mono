#!/usr/bin/env bun
// Writes benches/index.json, what the Benchmarks page opens on: every machine's runs with their figures (no samples),
// its capacity recordings, and what couldn't be read, all read by website/benchmarks/runs.js as the page reads them.
//   bun scripts/benches.mjs [DIR]           rewrites DIR/index.json (DIR: the repo's benches/)
//   bun scripts/benches.mjs --check [DIR]   exits 1 when DIR/index.json isn't what DIR's recordings give
// The posting step (brain bench-20261120/post.mjs) runs it on every post; anything else that changes benches/ runs it
// too, and the pre-commit hook checks it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { RUN_FILES, byTime, indexedAt, isFull, order, partial, poolOf, read, readCapacity } from "../website/benchmarks/runs.js";

/** @param {string} root @returns {string} the index's text */
function build(root) {
  /** @type {Map<string, {name: string, skipped: string[], capacity: object[], runs: object[]}>} */
  const machines = new Map(), capacityOnly = new Set(), capacities = [];
  const machine = (name) => machines.get(name) ?? machines.set(name, { name, skipped: [], capacity: [], runs: [] }).get(name);
  const contents = (dir, names) => Object.fromEntries(names.map((name) => [name, existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : null]));
  const skip = (m, folder, error) => (console.warn(`Skipping ${folder}: ${error.message}`), m.skipped.push(folder.slice(m.name.length + 1) || "run"));
  for (const dir of folders(root)) {
    const folder = relative(root, dir), files = new Set(readdirSync(dir));
    if (files.has("capacity.csv")) capacities.push([dir, folder]);
    if (!files.has("memory.csv")) continue;
    const m = machine(folder.split("/")[0]);
    let run;
    try {
      run = read(folder, contents(dir, RUN_FILES));
    } catch (error) {
      skip(m, folder, error);
      continue;
    }
    const short = partial(run);
    if (short) throw new Error(`${folder}: ${short}, not a whole sync from block 0; only whole syncs are recorded, so delete it`);
    m.runs.push(run);
  }
  for (const [dir, folder] of capacities) {
    const m = machines.get(folder.split("/")[0]);
    if (!m) {
      capacityOnly.add(folder.split("/")[0]);
      continue;
    }
    try {
      m.capacity.push(readCapacity(folder, contents(dir, ["metadata.txt", "capacity.csv"])));
    } catch (error) {
      skip(m, folder, error);
    }
  }
  for (const m of machines.values()) {
    m.runs.sort(byTime);
    m.capacity.sort(byTime);
    // The bests cut indexing at the lowest height every full sync of the pool reached.
    for (const run of m.runs.filter(isFull)) {
      const tips = poolOf(m.runs, run).map((r) => r.tip).filter(Number.isFinite), height = tips.length ? Math.min(...tips) : null;
      run.indexed = height == null ? null : [height, indexedAt(run, height)];
    }
    m.runs = m.runs.map(({ samples, curves, breakdown, ...figures }) => figures);
  }
  // One run a line, so a post's diff is its own lines.
  const list = (items) => `[${items.map((item) => `\n${JSON.stringify(item)}`).join(",")}\n]`;
  const all = [...machines.values()].sort((a, b) => order(a.name, b.name));
  return `{"capacity_only":${JSON.stringify([...capacityOnly].sort(order))},"machines":[${all.map((m) => `\n{"name":${JSON.stringify(m.name)},"skipped":${JSON.stringify(m.skipped)},"capacity":${list(m.capacity)},"runs":${list(m.runs)}}`).join(",")}\n]}\n`;
}

/** Every folder under `dir`, sorted. @param {string} dir @returns {string[]} */
const folders = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => order(a.name, b.name)).flatMap((e) => [join(dir, e.name), ...folders(join(dir, e.name))]);

const args = process.argv.slice(2), check = args.includes("--check");
const root = args.find((a) => a !== "--check") ?? join(import.meta.dir, "../benches");
{
  const path = join(root, "index.json"), text = build(root);
  if (!check) writeFileSync(path, text);
  else if (!existsSync(path) || readFileSync(path, "utf8") !== text) {
    console.error(`${path} is stale: run bun scripts/benches.mjs`);
    process.exit(1);
  }
}
