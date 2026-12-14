// A crate marked to be used on its own,
//   [package.metadata.bitview]
//   standalone = true
// must be a library (a lib target, not a proc-macro) and must not reach a bitview_plugin* crate through its normal or
// build dependencies, under any feature. Exits 1 naming each crate that breaks it, with the path to the plugin.
// Reads `cargo metadata` only: nothing builds.
//
//   bun scripts/standalone-check.mjs          the check
//   bun scripts/standalone-check.mjs --list   the marked crates' names, one per line
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const metadata = JSON.parse(
  execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", "--all-features"], {
    cwd: REPO,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  }),
);

const members = new Set(metadata.workspace_members);
const packages = new Map(metadata.packages.map((p) => [p.id, p]));
const standalone = metadata.packages
  .filter((p) => members.has(p.id) && p.metadata?.bitview?.standalone === true)
  .sort((a, b) => (a.name < b.name ? -1 : 1));

if (process.argv[2] === "--list") {
  for (const p of standalone) console.log(p.name);
  process.exit(0);
}

const isPlugin = (name) => name.startsWith("bitview_plugin");
// Normal and build edges only: a dev-dependency never reaches a user of the crate.
const edges = new Map(
  metadata.resolve.nodes.map((n) => [
    n.id,
    n.deps.filter((d) => d.dep_kinds.some((k) => k.kind !== "dev")).map((d) => d.pkg),
  ]),
);

/** Shortest dependency path from `from` to the first bitview_plugin* crate, as crate names, or null. */
function pathToPlugin(from) {
  const parent = new Map([[from, null]]);
  const queue = [from];
  for (const id of queue) {
    if (id !== from && isPlugin(packages.get(id).name)) {
      const names = [];
      for (let at = id; at !== null; at = parent.get(at)) names.push(packages.get(at).name);
      return names.reverse();
    }
    for (const next of edges.get(id) ?? []) {
      if (!parent.has(next)) {
        parent.set(next, id);
        queue.push(next);
      }
    }
  }
  return null;
}

const failures = [];
for (const p of standalone) {
  if (p.targets.some((t) => t.kind.includes("proc-macro"))) {
    failures.push(`${p.name} is marked standalone but is a proc-macro crate`);
    continue;
  }
  if (!p.targets.some((t) => t.kind.some((k) => ["lib", "rlib", "dylib", "cdylib", "staticlib"].includes(k)))) {
    failures.push(`${p.name} is marked standalone but has no lib target`);
    continue;
  }
  const path = pathToPlugin(p.id);
  if (path) failures.push(`${p.name} is marked standalone but depends on a plugin: ${path.join(" -> ")}`);
}

if (failures.length) {
  console.error(`standalone-check: ${failures.length} crate(s) break their standalone mark (Cargo.toml [package.metadata.bitview]):`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`standalone-check: ${standalone.length} standalone crates, none reaches a plugin`);
