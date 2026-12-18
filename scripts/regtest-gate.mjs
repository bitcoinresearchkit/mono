// A Rust landing's end-to-end check: bitviewd from zero against a regtest bitcoind it starts, on a chain unlike
// mainnet's in every way a plugin may have assumed. No prices (regtest has none), a halving every 150 blocks, block
// times crossing New Year into the year after the last one the cohorts list (bitcoind's setmocktime, as Bitcoin Core's
// test/functional does), and a reorg. Once synced with the mempool published, one block is mined in a call of its own
// and its audit required, so audit readers run too. Then every GET route in the server's /openapi.json is asked, with
// values from this chain, and asked again after a restart (audits reload at start), whose deterministic answers must
// match the first walk's; a third walk runs while blocks arrive. After the reorg, the restart and those blocks, the UTXO
// set, the wallet's balances and the tip's transaction count must be bitcoind's. Any 5xx, dropped answer, hang, changed
// or wrong answer, or panic fails the gate, naming the route.
//
//   bun scripts/regtest-gate.mjs [--bitcoind BITCOIND] [--sandbox [--libs DIR]] BITVIEWD [WORKDIR]
//
// BITVIEWD is a regtest-profile build (`bitview-bin SHA` makes one): debug assertions on. WORKDIR (default: a new
// temporary folder; if given, absent or empty) holds both data dirs and the logs, and is kept on failure. BITCOIND
// (default: bitcoind from PATH) is the daemon to run, any Core or Knots release: scripts/node-smoke.mjs gives it each new one.
// --sandbox runs both daemons under macOS's sandbox-exec and scripts/bitcoind-sandbox.sb (what that allows is
// described there), with an environment of PATH alone, for a bitcoind not built here and the bitviewd that reads what it
// wrote; --libs DIR also lets bitcoind read DIR's Cellar and opt (Homebrew's prefix), for one installed here that links them
// (a downloaded release's is built static: it gets none). The gate makes the RPC login of its own calls (-rpcauth) itself and never opens a file bitcoind wrote;
// bitviewd, inside its sandbox, logs in with the cookie bitcoind writes, as real users' bitviewd does. Text that came
// from a daemon is stripped of control characters and cut before it is printed or kept.

import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { parseArgs } from "node:util";

const started = performance.now();
const {
  values: { bitcoind, sandbox, libs },
  positionals: [bitviewd, workArg],
} = parseArgs({
  allowPositionals: true,
  options: { bitcoind: { type: "string", default: "bitcoind" }, sandbox: { type: "boolean" }, libs: { type: "string" } },
});
if (!bitviewd) throw new Error("usage: bun scripts/regtest-gate.mjs [--bitcoind BITCOIND] [--sandbox [--libs DIR]] BITVIEWD [WORKDIR]");
if (!existsSync(bitviewd)) throw new Error(`no bitviewd at ${bitviewd}`);
if (workArg && existsSync(workArg) && readdirSync(workArg).length)
  throw new Error(`WORKDIR ${workArg} isn't empty: a reused one holds the last run's wallet and panics`);
const made = workArg ?? mkdtempSync(join(tmpdir(), "regtest-gate-"));
mkdirSync(made, { recursive: true });
// The real path: the sandbox profile matches files by theirs (/var is /private/var).
const work = realpathSync(made);
const repo = dirname(import.meta.dir);
const log = (/** @type {string} */ line) =>
  console.log(`gate ${((performance.now() - started) / 1000).toFixed(0).padStart(4)} s  ${line}`);
/** Text that may come from a daemon, safe to print or keep: control and format characters (escapes, newlines, a
 * bidi override) are spaces, and what is longer than MAX is cut. */
const plain = (/** @type {string} */ text, max = 300) => text.replace(/[\p{Cc}\p{Cf}]/gu, " ").slice(0, max);

/** Chain length before the reorg; a halving every 150 blocks on regtest. */
const BLOCKS = 500;
const BLOCK_SPACING = 600;
/** A bulk read's series list at most: the server refuses more than 32 names or 2,048 bytes joined
 * (bitview_types' SeriesList), and bedrock's long names hit the bytes first. */
const BULK_NAMES = 32;
const BULK_BYTES = 2048;
/** Rows a bulk read asks at once: 32 series of the widest value (OHLC, 32 bytes) stay under the server's default
 * weight cap of 10,000 OHLC rows. */
const WINDOW = 250;
/** Seconds a request may take (the server's own deadline is 5 s), a daemon to exit after SIGINT, and the server to
 * come up or reach a tip (about 5 s on this chain). */
const REQUEST_SECONDS = 30;
const EXIT_SECONDS = 30;
const SYNC_SECONDS = 120;
/** Seconds a walk may take (about 3 s on this chain): a server that hangs every request ends it, not 18k timeouts. */
const WALK_SECONDS = 300;
/** Requests in flight at once, as a page's reads come. */
const POOL = 8;

/** Ports nobody listens on, all different: each held until all are picked. */
function freePorts(/** @type {number} */ count) {
  const held = Array.from({ length: count }, () => Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } }));
  const ports = held.map((listener) => listener.port);
  for (const listener of held) listener.stop(true);
  return ports;
}

/**
 * The year after the last one the cohorts list: the calendar a server meets when New Year comes before a release. Read
 * from the source because the chain is mined with it before bitviewd starts; the run checks the binary lists the same
 * last year (a binary built from another commit could list more). It also keeps the chain's dates after the wall clock,
 * which makes /api/block-template's `curtime` (now, or `mintime` if later) the same in every walk.
 */
function unlistedYear() {
  const source = readFileSync(join(repo, "crates/bitview_cohort/src/vintage.rs"), "utf8");
  const years = [...source.matchAll(/CohortName::new\("vintage_(\d{4})"/g)].map((m) => Number(m[1]));
  if (!years.length) throw new Error("no vintage years found in crates/bitview_cohort/src/vintage.rs");
  return Math.max(...years) + 1;
}

const btcDir = join(work, "bitcoind");
const bvDir = join(work, "bitview");
const bvTwoLegDir = join(work, "bitview-two-leg");
const bvLogPath = join(work, "bitviewd.log");
mkdirSync(btcDir, { recursive: true });
mkdirSync(bvDir, { recursive: true });
mkdirSync(bvTwoLegDir, { recursive: true });
const [rpcPort, serverPort] = freePorts(2);
const base = `http://127.0.0.1:${serverPort}`;

/** @type {Bun.Subprocess} */
let node;
/** @type {Bun.Subprocess | undefined} */
let server;

/** A daemon's exit, if it has exited: its code or the signal that killed it. */
const exited = (/** @type {Bun.Subprocess | undefined} */ proc) =>
  proc && (proc.exitCode !== null || proc.signalCode !== null) ? `${proc.exitCode ?? proc.signalCode}` : undefined;

/** SIGINT, then SIGKILL if still running EXIT_SECONDS later: the exit code, or undefined when it had to be killed. */
async function stopWithin(/** @type {Bun.Subprocess} */ proc) {
  proc.kill("SIGINT");
  const code = await Promise.race([proc.exited, Bun.sleep(EXIT_SECONDS * 1000).then(() => undefined)]);
  if (code === undefined) proc.kill("SIGKILL");
  return code;
}

/** Both daemons stopped, whatever they answer: the failure and signal paths. */
const halt = () =>
  Promise.all([server, node].flatMap((proc) => (proc && !exited(proc) ? [stopWithin(proc)] : [])));

for (const [signal, code] of /** @type {const} */ ([["SIGINT", 130], ["SIGTERM", 143]]))
  process.on(signal, () =>
    halt().then(() => {
      console.error(`gate stopped by ${signal}\ngate logs and data kept in ${work}`);
      process.exit(code);
    }));

/**
 * The stop that must leave correct data: SIGINT, exiting 0 within EXIT_SECONDS. A daemon still running then is killed,
 * and either ends the run.
 * @param {Bun.Subprocess} proc
 * @param {string} name
 */
async function stop(proc, name) {
  const code = await stopWithin(proc);
  if (code === undefined) throw new Error(`${name} still running ${EXIT_SECONDS} s after SIGINT; killed`);
  if (code !== 0) throw new Error(`${name} exited with ${code} (signal ${proc.signalCode}) on SIGINT`);
}

/** What has failed so far, each named once; the run goes on to find the rest. */
/** @type {Set<string>} */
const failures = new Set();

/** The most failure lines printed; every one is in the folder's failures.txt. */
const PRINTED = 40;

/** Ends the run: both daemons stopped, every failure and panic written to failures.txt and the first PRINTED of them
 * printed, then what stopped it; the folder is kept. */
async function fail(/** @type {string} */ message) {
  await halt();
  const lines = [...panics(), ...failures].map((line) => plain(line));
  writeFileSync(join(work, "failures.txt"), lines.map((line) => `${line}\n`).join(""));
  for (const line of lines.slice(0, PRINTED)) console.error(`gate  ${line}`);
  if (lines.length > PRINTED) console.error(`gate  ... ${lines.length - PRINTED} more in ${join(work, "failures.txt")}`);
  console.error(`gate FAIL ${plain(message)}\ngate logs and data kept in ${work}`);
  process.exit(1);
}

/** A server answer's JSON, or undefined with `${url}: bad JSON` among the failures. */
function parsed(/** @type {string} */ url, /** @type {string} */ body) {
  try {
    return JSON.parse(body);
  } catch {
    failures.add(`${url}: bad JSON ${body.slice(0, 200)}`);
  }
}

/** bitviewd's panics, each with the line after it (an assertion's message). */
function panics() {
  if (!existsSync(bvLogPath)) return [];
  const lines = readFileSync(bvLogPath, "utf8").split("\n");
  return lines.flatMap((line, i) => (line.includes("panicked at") ? [`panic: ${line} ${lines[i + 1] ?? ""}`] : []));
}

/**
 * @param {string} what
 * @param {number} seconds
 * @param {() => Promise<boolean>} ready
 */
async function until(what, seconds, ready) {
  const end = performance.now() + seconds * 1000;
  for (;;) {
    if (await ready()) return;
    if (exited(node)) throw new Error(`bitcoind exited (${exited(node)}) while waiting for ${what}`);
    if (exited(server)) throw new Error(`bitviewd exited (${exited(server)}) while waiting for ${what}`);
    if (performance.now() > end) throw new Error(`timed out after ${seconds} s waiting for ${what}`);
    await Bun.sleep(250);
  }
}

/** The gate's own RPC login, made here: nothing is read back from a file bitcoind wrote. */
const rpcUser = "gate";
const rpcPassword = crypto.randomUUID();
const rpcSalt = crypto.randomUUID();
const auth = btoa(`${rpcUser}:${rpcPassword}`);
/** bitcoind's -rpcauth for it: user, salt and the salted HMAC-SHA-256 of the password (share/rpcauth/rpcauth.py). */
const rpcAuth = `${rpcUser}:${rpcSalt}$${new Bun.CryptoHasher("sha256", rpcSalt).update(rpcPassword).digest("hex")}`;

/** What a daemon gets: under --sandbox PATH alone, none of this process's environment (tokens included). */
const daemonEnv = sandbox ? { PATH: "/usr/bin:/bin" } : process.env;

/**
 * BIN's command line, under scripts/bitcoind-sandbox.sb when --sandbox is given. BIN is resolved to its real path (the
 * profile matches by that).
 * @param {string} bin
 * @param {{ rw: string, ro?: string, libs?: string, serve: number, connect?: number }} where dirs and ports, as the profile takes them
 */
function confined(bin, { rw, ro = rw, libs, serve, connect }) {
  if (!sandbox) return [bin];
  const found = Bun.which(bin);
  if (!found) throw new Error(`${bin}: not found (PATH ${process.env.PATH})`);
  const real = realpathSync(found);
  return ["/usr/bin/sandbox-exec", "-f", join(import.meta.dir, "bitcoind-sandbox.sb"), "-D", `BIN=${real}`, "-D", `RW=${rw}`,
    "-D", `RO=${ro}`, "-D", `LIBS=${libs ?? "none"}`, "-D", `SERVE=${serve}`, "-D", `CONNECT=${connect ?? "none"}`, real];
}
/** bitcoind serves its RPC port and connects to nothing. */
const bitcoindCommand = () => confined(bitcoind, { rw: btcDir, libs, serve: rpcPort });

/**
 * @param {string} method
 * @param {unknown[]} [params]
 * @param {string} [wallet]
 */
async function rpc(method, params = [], wallet) {
  const res = await fetch(`http://127.0.0.1:${rpcPort}/${wallet ? `wallet/${wallet}` : ""}`, {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(REQUEST_SECONDS * 1000),
  });
  const text = await res.text();
  /** @type {any} */
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`bitcoind ${method}: HTTP ${res.status}, not JSON: ${text.slice(0, 200)}`);
  }
  if (body.error) throw new Error(`bitcoind ${method}: HTTP ${res.status}, ${plain(String(body.error.message), 200)}`);
  return body.result;
}
const walletRpc = (/** @type {string} */ method, /** @type {unknown[]} */ params = []) => rpc(method, params, "w");

/** @param {string} path */
async function get(path) {
  try {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(REQUEST_SECONDS * 1000) });
    return { status: res.status, body: await res.text() };
  } catch (error) {
    return { status: 0, body: String(error) };
  }
}
const ok = async (/** @type {string} */ path) => (await get(path)).status === 200;

/** A path's JSON when it answers 200; otherwise undefined, the answer among the failures. */
async function json(/** @type {string} */ path) {
  const res = await get(path);
  if (res.status === 200) return parsed(path, res.body);
  failures.add(`${res.status} ${path} ${res.body.slice(0, 200)}`);
}

function startServer(dir = bvDir) {
  // Both streams in one log the gate reads for panics, appended: the restart keeps the first run's lines.
  const out = openSync(bvLogPath, "a");
  // bitviewd reads the blocks and the cookie bitcoind wrote and writes its own dir; it serves its port and connects to
  // bitcoind's RPC, logging in as real users' bitviewd does (bitcoind writes the cookie whatever -rpcauth says).
  server = Bun.spawn(
    [...confined(bitviewd, { rw: dir, ro: btcDir, serve: serverPort, connect: rpcPort }), "--bitviewdir", dir,
      "--serverbind", "127.0.0.1", "--serverport", String(serverPort), "--bitcoindir", btcDir,
      "--blocksdir", join(btcDir, "regtest/blocks"), "--rpcconnect", "127.0.0.1", "--rpcport", String(rpcPort), "--rpccookiefile", join(btcDir, "regtest/.cookie")],
    { stdout: out, stderr: out, env: daemonEnv },
  );
  server.exited.finally(() => closeSync(out));
}

async function synced() {
  const tip = await rpc("getbestblockhash");
  await until(`bitviewd at tip ${tip}`, SYNC_SECONDS, async () => {
    const res = await get("/api/blocks/tip/hash");
    return res.status === 200 && res.body.trim() === tip;
  });
  return tip;
}

const untilInMempool = (/** @type {string} */ txid, /** @type {string} */ when) =>
  until(`${txid} in bitviewd's mempool${when}`, SYNC_SECONDS, async () => {
    const res = await get("/api/mempool/txids");
    return res.status === 200 && Boolean(parsed("/api/mempool/txids", res.body)?.includes(txid));
  });

/**
 * Runs `job` on every item, POOL at a time, while bitviewd runs and until `deadline`: how many it started.
 * @template T
 * @param {T[]} items
 * @param {(item: T) => Promise<void>} job
 */
async function pooled(items, job, deadline = Infinity) {
  let next = 0;
  await Promise.all(Array.from({ length: POOL }, async () => {
    while (next < items.length && !exited(server) && performance.now() < deadline) await job(items[next++]);
  }));
  return next;
}

/**
 * bitviewd's values against bitcoind's at the tip, each mismatch a failure: the UTXO set's output count and supply,
 * each wallet address's confirmed balance, and the tip block's transaction count. Balances come from scantxoutset,
 * which reads the chain's UTXO set alone, as chain_stats counts; listunspent would fold in the wallet's mempool spends.
 * @param {string} when
 * @param {string[]} addresses
 */
async function agreed(when, addresses) {
  const sats = (/** @type {number} */ btc) => Math.round(btc * 1e8);
  const tip = await rpc("getbestblockhash");
  const set = await rpc("gettxoutsetinfo", ["none"]);
  /** @type {any} */
  let served;
  await until(`/api/utxo-set after block ${tip}`, SYNC_SECONDS, async () => {
    const res = await get("/api/utxo-set");
    served = res.status === 200 ? parsed("/api/utxo-set", res.body) : undefined;
    return served?.hash === tip;
  });
  if (served.count !== set.txouts || sats(served.supply) !== sats(set.total_amount))
    failures.add(`${when}: /api/utxo-set holds ${served.count} outputs of ${sats(served.supply)} sats, bitcoind's ${set.txouts} of ${sats(set.total_amount)}`);
  for (const address of addresses) {
    const scanned = sats((await rpc("scantxoutset", ["start", [`addr(${address})`]])).total_amount);
    const served = await json(`/api/address/${address}`);
    const balance = served?.chain_stats?.balance;
    if (served && balance === undefined) failures.add(`${when}: /api/address/${address} answers no chain_stats.balance`);
    else if (served && balance !== scanned)
      failures.add(`${when}: /api/address/${address} has a confirmed balance of ${balance} sats, bitcoind's UTXO set ${scanned}`);
  }
  const txs = (await rpc("getblock", [tip, 1])).nTx;
  const block = await json(`/api/block/${tip}`);
  if (block && block.tx_count !== txs) failures.add(`${when}: /api/block/${tip} counts ${block.tx_count} transactions, bitcoind ${txs}`);
}

/**
 * The wallet's unconfirmed transactions that bitcoind's mempool doesn't hold after the reorg, abandoned. A payment of
 * the replaced blocks is locked to the height it was made at (anti-fee-sniping), so it isn't final at the lower tip and
 * the mempool refuses it; the wallet puts it back by itself on a resend about 20 s of real time later, which grew the
 * mempool under the walks, and a restart in between changed every answer made of it (/api/mempool*, /api/block-template,
 * an address's pending transactions). Abandoned, it stays out. One the wallet puts back during this call is in the
 * mempool and can't be abandoned: the next block takes it, before the walks.
 */
async function settleWallet() {
  const pooled = new Set(await rpc("getrawmempool"));
  /** @type {{ txid: string, confirmations: number, abandoned?: boolean }[]} */
  const listed = await walletRpc("listtransactions", ["*", 1000]);
  for (const txid of new Set(listed.filter((tx) => tx.confirmations === 0 && !tx.abandoned && !pooled.has(tx.txid)).map((tx) => tx.txid)))
    await walletRpc("abandontransaction", [txid]).catch((error) => {
      if (!String(error).includes("not eligible for abandonment")) throw error;
    });
}

// ---- the walk

/**
 * Values from this chain for a parameter, by the schema it names (its `$ref`, or its items'), else by its own name.
 * They come before the schema's enum or examples, which are mainnet's; a parameter with none of these fails the gate,
 * so a new route gets its values here rather than going unasked.
 * @typedef {Record<string, (string | number)[]>} Values
 * @typedef {{ byType: Values, byName: Values, times: { genesis: string, first: string } }} ChainValues
 * @typedef {[path: string, url: string, sure: boolean]} Request
 */

/**
 * Paths with no answer on a chain without prices or pools, by design: their 404 or 400 is the right answer here.
 * Every other path must answer 2xx at least once.
 */
const NO_DATA_OFF_MAINNET = new Set([
  // URPD is priced.
  "/api/urpd/{cohort}",
  "/api/urpd/{cohort}/{point}",
  // No pools are known off mainnet.
  "/api/v1/mining/pool/{slug}",
  "/api/v1/mining/pool/{slug}/hashrate",
  "/api/v1/mining/pool/{slug}/blocks",
  "/api/v1/mining/pool/{slug}/blocks/{height}",
  // The oracle reads mainnet's exchange payments.
  "/api/oracle/live",
  "/api/oracle/blocks/{height}",
  "/api/oracle/payments/{start}",
]);

/** Paths whose 2xx counts as an answer only with what it must find; every other 2xx counts as found. */
/** @type {Record<string, (json: any) => boolean>} */
const MUST_FIND = {
  "/api/address/hash-prefix/{address_type}/{prefix}": (json) => json?.addresses?.length > 0,
  // Every URPD cohort is priced, so a chain without prices lists none.
  "/api/urpd": (json) => Array.isArray(json) && json.length === 0,
};

/** Paths whose answers depend on the process or the clock, not only the chain and the mempool (which the restart
 * keeps): every other answer must be the same after the restart. */
const LIVE = /^\/(health$|api\/server\/|api\/mempool\/recent$)/;

/** @param {any} schema */
const refName = (schema) => schema?.$ref?.split("/").pop();

/**
 * Every request a listed operation stands for: as many as its longest list of values, so each value is asked at
 * least once, then each optional query parameter's values on the first. Each comes with whether it is sure to exist:
 * the first value of every list is (the request made of firsts, and each optional parameter's first on it), so it
 * must answer 2xx; the others are probes, which may miss but never fail the server.
 * @param {{ path: string, params: any[], schemas: Record<string, any>, byType: Values, byName: Values,
 *   missing: Set<string> }} operation
 * @param {Values} [overrides] values that win for this path
 * @returns {[url: string, sure: boolean][]}
 */
function requests({ path, params, schemas, byType, byName, missing }, overrides = {}) {
  /** @returns {(string | number)[] | undefined} */
  const valuesOf = (/** @type {any} */ param) => {
    const type = refName(param.schema) ?? refName(param.schema?.items);
    const named = schemas[type] ?? param.schema;
    return overrides[param.name] ?? byType[type] ?? byName[param.name] ?? named?.enum ?? named?.examples;
  };
  /** @type {[any, (string | number)[] | undefined][]} */
  const resolved = params.map((param) => [param, valuesOf(param)]);
  for (const [param, values] of resolved) if (!values) missing.add(`${path}: ${param.in} parameter "${param.name}"`);
  if (resolved.some(([, values]) => !values)) return [];
  const listed = /** @type {[any, (string | number)[]][]} */ (resolved);
  const required = listed.filter(([param]) => param.in === "path" || param.required);
  const optional = listed.filter(([param]) => param.in === "query" && !param.required);
  const url = (/** @type {[any, string | number][]} */ chosen) => {
    let url = path;
    const query = [];
    for (const [param, value] of chosen) {
      const text = encodeURIComponent(String(value));
      if (param.in === "path") url = url.replace(`{${param.name}}`, text);
      else query.push(`${param.name}=${text}`);
    }
    return query.length ? `${url}?${query.join("&")}` : url;
  };
  const count = Math.max(1, ...required.map(([, values]) => values.length));
  /** @type {[any, string | number][][]} */
  const chosen = Array.from({ length: count }, (_, i) => required.map(([param, values]) => [param, values[i % values.length]]));
  return [
    ...chosen.map((values, i) => /** @type {[string, boolean]} */ ([url(values), i === 0])),
    ...optional.flatMap(([param, values]) =>
      values.map((value, i) => /** @type {[string, boolean]} */ ([url([...chosen[0], [param, value]]), i === 0]))),
  ];
}

/** Every leaf of the series catalog, with the indexes it is read at. */
async function seriesLeaves() {
  /** @type {{name: string, kind: string, indexes: string[]}[]} */
  const leaves = [];
  /** @param {any} node */
  const visit = (node) => {
    if (node === null || typeof node !== "object") return;
    if (typeof node.name === "string" && Array.isArray(node.indexes)) leaves.push(node);
    else for (const child of Object.values(node)) visit(child);
  };
  visit(parsed("/api/series", (await get("/api/series")).body));
  if (!leaves.length) throw new Error("the series catalog at /api/series has no leaves");
  return leaves;
}

/**
 * Every series at every index it lists, through the bulk route in chunks the server takes (BULK_NAMES, BULK_BYTES):
 * each index's rows whole, from its first row to its end, except that an index of calendar periods since 2009 reads one
 * window from this chain's genesis and then whole from block 1, skipping the empty years between (regtest's genesis
 * is dated 2011, and this chain's blocks start long after it).
 * Where an index starts and ends is asked of its first chunk.
 * @param {{name: string, indexes: string[]}[]} leaves
 * @param {{ genesis: string, first: string }} times ISO times of blocks 0 and 1
 */
async function bulkRequests(leaves, { genesis, first }) {
  /** @type {Map<string, string[]>} */
  const byIndex = new Map();
  for (const { name, indexes } of leaves)
    for (const index of indexes) byIndex.has(index) ? byIndex.get(index)?.push(name) : byIndex.set(index, [name]);
  const plans = [...byIndex].map(([index, names]) => {
    /** @type {string[][]} */
    const chunks = [];
    let bytes = 0;
    for (const name of names) {
      const last = chunks.at(-1);
      if (last && last.length < BULK_NAMES && bytes + 1 + name.length <= BULK_BYTES) {
        last.push(name);
        bytes += 1 + name.length;
      } else {
        chunks.push([name]);
        bytes = name.length;
      }
    }
    return { index, chunks: chunks.map((names) => `/api/series/bulk?series=${names.join(",")}&index=${index}`),
      /** @type {Record<string, number>} */ rows: {} };
  });
  // The row a start resolves to: a time on an index that takes none (tx_index) is a 400, and reads from 0.
  const probes = plans.flatMap((plan) => ["-1", genesis, first].map((start) => /** @type {const} */ ([plan, start])));
  await pooled(probes, async ([plan, start]) => {
    const probe = `${plan.chunks[0]}&start=${start}&limit=1`;
    const res = await get(probe);
    plan.rows[start] = 0;
    if (res.status === 200) {
      /** @type {any[] | undefined} */
      const rows = parsed(probe, res.body);
      if (Array.isArray(rows) && rows.length) plan.rows[start] = Math.max(...rows.map((row) => row[start === "-1" ? "end" : "start"]));
      else if (Array.isArray(rows)) failures.add(`index ${plan.index} has no rows: ${probe}`);
      else if (rows !== undefined) failures.add(`${probe}: not a list of rows ${res.body.slice(0, 200)}`);
    } else if (res.status !== 400) failures.add(`${res.status} ${probe} ${res.body.slice(0, 200)}`);
  });
  return plans.flatMap(({ chunks, rows }) => {
    const [end, from, blockOne] = [rows["-1"], rows[genesis], rows[first]];
    const starts = [from];
    for (let start = Math.max(blockOne, from + WINDOW); start < end; start += WINDOW) starts.push(start);
    return chunks.flatMap((chunk) => starts.map((start) => `${chunk}&start=${start}&limit=${WINDOW}`));
  });
}

/**
 * Every request of every listed GET route, with the path it was made from and whether it is sure to answer 2xx.
 * @param {{ spec: any, leaves: {name: string, kind: string, indexes: string[]}[] }} catalog
 * @param {ChainValues} values
 * @returns {Promise<Request[]>}
 */
async function plan({ spec, leaves }, { byType, byName, times }) {
  const schemas = spec.components?.schemas ?? {};
  /** @param {any} param */
  const resolve = (param) => (param.$ref ? spec.components.parameters[refName(param)] : param);
  // The single-series routes once per value type, at each of its indexes; bulk reads every series.
  const kinds = [...new Map(leaves.map((leaf) => [leaf.kind, leaf])).values()];
  /** @type {Set<string>} */
  const missing = new Set();
  /** @type {Request[]} */
  const urls = [];
  for (const [path, methods] of Object.entries(spec.paths)) {
    if (!(/** @type {any} */ (methods)).get) continue;
    const operation = { path, params: (methods.get.parameters ?? []).map(resolve), schemas, byType, byName, missing };
    // A bulk read asks only what exists, under the cap: every one is sure. A single series is a probe at every index:
    // one may be empty on this chain (no P2A outputs, no prices, no pools) or, read whole, over the weight cap
    // (minute10 since 2009); bulk is where every series must answer.
    const made =
      path === "/api/series/bulk" ? (await bulkRequests(leaves, times)).map((url) => /** @type {const} */ ([url, true]))
      : path.includes("{series}")
        ? kinds.flatMap((leaf) => requests(operation, { series: [leaf.name], index: leaf.indexes })).map(([url]) => /** @type {const} */ ([url, false]))
      : requests(operation);
    for (const [url, sure] of made) urls.push([path, url, sure && !NO_DATA_OFF_MAINNET.has(path)]);
  }
  if (missing.size) return fail(`no value for:\n  ${[...missing].join("\n  ")}\n(add each to the values in scripts/regtest-gate.mjs)`);
  return urls;
}

/**
 * Every request asked, its failures added: each deterministic answer's hash by URL. A walk on a still chain also
 * fails a sure request that misses and a path that never answers; one while blocks arrive fails only a 5xx or no
 * answer, since what exists moves under it.
 * @param {string} round
 * @param {Request[]} urls
 * @param {boolean} still
 */
async function ask(round, urls, still) {
  const before = failures.size;
  /** Paths, by their listed form, that answered 2xx with what they must find at least once. */
  const found = new Set();
  /** Each deterministic answer's status and body, hashed, by URL. @type {Map<string, bigint | number>} */
  const hashes = new Map();
  const asked = await pooled(urls, async ([path, url, sure]) => {
    const res = await get(url);
    if (!LIVE.test(path)) hashes.set(url, Bun.hash(`${res.status}\n${res.body}`));
    if (res.status >= 200 && res.status < 300) {
      const must = MUST_FIND[path];
      if (!must) found.add(path);
      else {
        const json = parsed(url, res.body);
        if (json !== undefined && must(json)) found.add(path);
      }
    } else if (res.status === 0 || res.status >= 500 || (sure && still)) failures.add(`${res.status} ${url} ${res.body.slice(0, 200)}`);
  }, performance.now() + WALK_SECONDS * 1000);
  if (exited(server)) failures.add(`bitviewd exited (${exited(server)}) during the ${round}`);
  else if (asked < urls.length) failures.add(`the ${round} passed its ${WALK_SECONDS} s limit with ${urls.length - asked} of ${urls.length} requests unasked`);
  // A path that never answers is either absent off mainnet, as listed, or asked with values that miss.
  if (still)
    for (const path of new Set(urls.map(([path]) => path)))
      if (!found.has(path) && !NO_DATA_OFF_MAINNET.has(path))
        failures.add(MUST_FIND[path] ? `nothing found at ${path}` : `no 2xx from ${path}`);
  log(`${round}: ${urls.length} requests, ${failures.size - before} failed`);
  return hashes;
}

// ---- the run

async function run() {
  const btcLog = Bun.file(join(work, "bitcoind.log"));
  /** What bitcoind prints for a flag (in the data dir, so the default one is left alone), or a failure naming the binary. */
  const daemonOutput = async (/** @type {string} */ option) => {
    const out = await Bun.$`${bitcoindCommand()} -datadir=${btcDir} ${option}`.env(daemonEnv).quiet().nothrow();
    if (out.exitCode) throw new Error(`${bitcoind} ${option} exited ${out.exitCode}: ${plain(out.stderr.toString().trim(), 200) || "no output (not found, or not executable?)"}`);
    return out.text();
  };
  log(`bitcoind ${bitcoind}: ${plain((await daemonOutput("-version")).split("\n")[0], 200)}`);
  // Knots stops working at a build-time date (-softwareexpiry), a few years on; the chain's mocked clock runs past it.
  const expiry = (await daemonOutput("-help-debug")).includes("-softwareexpiry") ? ["-softwareexpiry=4102444800"] : [];
  node = Bun.spawn(
    [...bitcoindCommand(), "-regtest", `-datadir=${btcDir}`, `-rpcport=${rpcPort}`, `-rpcauth=${rpcAuth}`, "-connect=0", "-listen=0",
      "-fallbackfee=0.0001", "-printtoconsole=0", ...expiry],
    { stdout: btcLog, stderr: btcLog, env: daemonEnv },
  );
  await until("bitcoind's RPC", SYNC_SECONDS, () => rpc("getblockcount").then(() => true, () => false));

  await rpc("createwallet", ["w"]);
  const addresses = await Promise.all(["bech32", "bech32m", "legacy", "p2sh-segwit"].map((type) => walletRpc("getnewaddress", ["", type])));
  const miner = addresses[0];
  const year = unlistedYear();
  let clock = Date.UTC(year, 0, 1) / 1000 - Math.round(BLOCKS * 0.6) * BLOCK_SPACING;
  log(`bitcoind regtest up; blocks from ${new Date(clock * 1000).toISOString().slice(0, 10)}, ${BLOCK_SPACING} s apart`);

  /** Mines one block a call, its time set by setmocktime; returns its hash. */
  const mine = async (/** @type {string} */ to = miner) => {
    clock += BLOCK_SPACING;
    await rpc("setmocktime", [clock]);
    return (await rpc("generatetoaddress", [1, to]))[0];
  };

  let payments = 0;
  /** A few payments to every address type, one with an OP_RETURN, so plugins see more than coinbases; the last txid.
   * Amounts follow a counter, so every run pays the same amounts (keys and coin selection still differ). */
  const spend = async () => {
    for (const address of addresses) await walletRpc("sendtoaddress", [address, (0.1 + (payments++ % 97) / 100).toFixed(8)]);
    const raw = await walletRpc("createrawtransaction", [[], [{ data: "6269747669657720726567746573742067617465" }, { [addresses[1]]: 0.01 }]]);
    const funded = await walletRpc("fundrawtransaction", [raw]);
    const signed = await walletRpc("signrawtransactionwithwallet", [funded.hex]);
    return /** @type {string} */ (await rpc("sendrawtransaction", [signed.hex]));
  };

  // Two-leg incremental sync vs from-zero bulk sync parity: leg 1 stops at block 10 (before any spend), so leg 2
  // replays every spend, single-TXO empty/re-fund (bias 1), multi-TXO empty/re-fund (bias 2) and multi-cycle empty
  // through the incremental path, while the main dir syncs 0..BLOCKS from zero through the bulk path.
  const SPLIT = 10;
  for (let i = 0; i < SPLIT; i++) await mine(addresses[i % addresses.length]);
  startServer(bvTwoLegDir);
  await until("two-leg bitviewd's /health (leg 1)", SYNC_SECONDS, () => ok("/health"));
  await synced();
  await stop(/** @type {Bun.Subprocess} */ (server), "bitviewd (two-leg leg 1)");

  const reuseSingle = await walletRpc("getnewaddress", ["", "bech32"]);
  const reuseMulti = await walletRpc("getnewaddress", ["", "legacy"]);
  const reuseEmpty = await walletRpc("getnewaddress", ["", "p2sh-segwit"]);
  const reuseAddresses = [reuseSingle, reuseMulti, reuseEmpty];

  /** Sweeps every confirmed UTXO currently held by `addr` back to `miner`, emptying `addr`. */
  const emptyAddress = async (/** @type {string} */ addr) => {
    const utxos = /** @type {Array<{txid: string, vout: number, amount: number}>} */ (
      await walletRpc("listunspent", [1, 9999999, [addr]])
    );
    if (utxos.length === 0) throw new Error(`expected UTXOs on ${addr} to empty`);
    const total = utxos.reduce((sum, u) => sum + u.amount, 0);
    const inputs = utxos.map(({ txid, vout }) => ({ txid, vout }));
    const raw = await walletRpc("createrawtransaction", [inputs, { [miner]: Number((total - 0.0001).toFixed(8)) }]);
    const signed = await walletRpc("signrawtransactionwithwallet", [raw]);
    await rpc("sendrawtransaction", [signed.hex]);
  };

  for (let i = SPLIT; i < BLOCKS; i++) {
    if (i > 110 && i % 3 === 0 && (i < 120 || i > 128)) await spend();
    // Exercise BulkAddrCache's WasEmpty bias=1 (1 TXO -> empty -> re-fund), bias=2 (2 TXOs -> empty -> re-fund),
    // and multi-cycle empty ending empty so bulk-vs-two-leg parity guards every bias transition.
    if (i === 120) {
      await walletRpc("sendtoaddress", [reuseSingle, "0.50000000"]);
      await walletRpc("sendtoaddress", [reuseMulti, "0.25000000"]);
      await walletRpc("sendtoaddress", [reuseMulti, "0.35000000"]);
      await walletRpc("sendtoaddress", [reuseEmpty, "0.20000000"]);
      await walletRpc("sendtoaddress", [reuseEmpty, "0.30000000"]);
    } else if (i === 122) {
      await emptyAddress(reuseSingle);
      await emptyAddress(reuseMulti);
      await emptyAddress(reuseEmpty);
    } else if (i === 124) {
      await walletRpc("sendtoaddress", [reuseSingle, "0.40000000"]);
      await walletRpc("sendtoaddress", [reuseMulti, "0.45000000"]);
      await walletRpc("sendtoaddress", [reuseEmpty, "0.15000000"]);
    } else if (i === 126) {
      await emptyAddress(reuseSingle);
      await emptyAddress(reuseEmpty);
    } else if (i === 128) {
      await walletRpc("sendtoaddress", [reuseSingle, "0.30000000"]);
    }
    await mine(addresses[i % addresses.length]);
  }
  log(`mined ${BLOCKS} blocks, the last dated ${new Date(clock * 1000).toISOString().slice(0, 16)}`);

  const iso = async (/** @type {number} */ at) =>
    new Date((await rpc("getblockheader", [await rpc("getblockhash", [at])])).time * 1000).toISOString().replace(".000Z", "Z");
  const times = { genesis: await iso(0), first: await iso(1) };

  startServer(bvTwoLegDir);
  await until("two-leg bitviewd's /health (leg 2)", SYNC_SECONDS, () => ok("/health"));
  await synced();
  const heightLeaves = (await seriesLeaves())
    .filter(({ indexes }) => indexes.includes("height"))
    .map(({ name }) => ({ name, indexes: ["height"] }));
  const checkedAddresses = [...addresses, ...reuseAddresses];
  /** @type {Request[]} */
  const parityUrls = [
    ...(await bulkRequests(heightLeaves, times)).map((url) => /** @type {Request} */ (["/api/series/bulk", url, true])),
    ...checkedAddresses.map((addr) => /** @type {Request} */ (["/api/address/{address}", `/api/address/${addr}`, true])),
  ];
  const twoLeg = await ask("two-leg incremental walk", parityUrls, true);
  await stop(/** @type {Bun.Subprocess} */ (server), "bitviewd (two-leg leg 2)");
  rmSync(bvTwoLegDir, { recursive: true, force: true });

  startServer();
  await until("bitviewd's /health", SYNC_SECONDS, () => ok("/health"));
  await synced();
  log("bitviewd synced from zero");
  const fromZero = await ask("from-zero bulk walk", parityUrls, true);
  let parityDiffs = 0;
  for (const url of new Set([...twoLeg.keys(), ...fromZero.keys()])) {
    if (twoLeg.get(url) !== fromZero.get(url)) {
      failures.add(`from-zero bulk differs from two-leg incremental: ${url}`);
      parityDiffs++;
    }
  }
  log(`${fromZero.size} bulk-vs-two-leg answers compared, ${parityDiffs} differ`);

  // A reorg: the last 6 blocks replaced by 7 others, with payments of their own.
  const height = await rpc("getblockcount");
  const orphan = await rpc("getblockhash", [height - 5]);
  await rpc("invalidateblock", [orphan]);
  await spend();
  for (let i = 0; i < 7; i++) await mine();
  await synced();
  await agreed("after the reorg", checkedAddresses);
  log(`followed a reorg replacing 6 blocks from ${height - 5}`);
  await settleWallet();

  // One block mined with the mempool published, in a call of its own (two in one call make no audit), and its audit
  // required: a sync from zero records none, and the audit readers would go unasked.
  await untilInMempool(await spend(), "");
  const audited = await mine();
  await synced();
  await until(`block ${audited}'s audit`, SYNC_SECONDS, () => ok(`/api/v1/block/${audited}/audit-summary`));
  const pending = await spend();
  await untilInMempool(pending, "");
  log(`block ${audited} audited; mempool published`);

  const tip = await rpc("getbestblockhash");
  const tipHeight = await rpc("getblockcount");
  const tipBlock = await rpc("getblock", [tip, 2]);
  const paid = tipBlock.tx.find((/** @type {any} */ tx) => tx.vin[0].txid);
  if (!paid) throw new Error(`tip ${tip} holds no payment, only its coinbase: the Txid values need one`);
  const genesis = await rpc("getblockhash", [0]);
  const day = new Date(tipBlock.time * 1000).toISOString().slice(0, 10);

  const specText = (await get("/openapi.json")).body;
  await Bun.write(join(work, "openapi.json"), specText);
  const spec = parsed("/openapi.json", specText);
  if (!spec) return fail("/openapi.json: bad JSON");
  for (const path of NO_DATA_OFF_MAINNET) if (!spec.paths[path]) failures.add(`NO_DATA_OFF_MAINNET lists ${path}, which the server doesn't`);
  const catalog = { spec, leaves: await seriesLeaves() };
  const listedYear = Math.max(...catalog.leaves.flatMap(({ name }) => [...name.matchAll(/vintage_(\d{4})/g)].map((m) => Number(m[1]))));
  if (listedYear + 1 !== year) failures.add(`bitviewd lists vintage years up to ${listedYear}, the source up to ${year - 1}`);
  log(`${Object.keys(spec.paths).length} paths and ${catalog.leaves.length} series listed`);

  /** A `next` from this process's /api/server/logs; a failure when it gives none (json() records a non-200). */
  const logsCursor = async () => {
    const logs = await json("/api/server/logs");
    if (typeof logs?.next === "string") return logs.next;
    if (logs) failures.add("/api/server/logs gives no next cursor");
    return "none";
  };

  /** The values of a walk, from this chain and this process: a path's i-th request takes the i-th value of each list
   * (wrapping), so lists line up: the tip with its payment. @returns {Promise<ChainValues>} */
  const values = async () => ({
    times,
    byType: {
      BlockHash: [tip, orphan, genesis],
      Txid: [paid.txid, tipBlock.tx[0].txid, pending],
      Height: [0, tipHeight, tipHeight - 150, tipHeight + 1],
      HeightOrDate: [0, tipHeight, day, "2020-01-01"],
      RangeIndex: [0, -10, times.first],
      Timestamp: [tipBlock.time - 86400, tipBlock.time],
      Address: addresses,
      Vout: [0, 1],
      BlockTxIndex: [0, 1],
      TxIndex: [0, 1],
      MempoolBlockIndex: [0, 1],
      PoolSlug: ["unknown", "foundryusa"],
    },
    byName: {
      // RapidHash prefixes: every first nibble, so each address type's addresses are found.
      prefix: [..."0123456789abcdef"],
      block_count: [1, 144],
      max_txs: [1, 100],
      q: ["price", "fee rate"],
      kind: ["p2pk", "coinjoin", "post_quantum_script", "nonsense"],
      // /api/txs/kind/{kind}'s positions; negative ones count from the end.
      start: [0, -5],
      end: [5, -1],
      // A `next` this process gave: any other value is a 400 by design.
      after: [await logsCursor()],
    },
  });

  const first = await ask("first walk", await plan(catalog, await values()), true);
  log("restarting bitviewd");
  await stop(/** @type {Bun.Subprocess} */ (server), "bitviewd");
  startServer();
  await until("bitviewd's /health after the restart", SYNC_SECONDS, () => ok("/health"));
  await synced();
  await untilInMempool(pending, " after the restart");
  await until(`block ${audited}'s audit after the restart`, SYNC_SECONDS, () => ok(`/api/v1/block/${audited}/audit-summary`));
  await agreed("after the restart", addresses);
  const urls = await plan(catalog, await values());
  const second = await ask("walk after the restart", urls, true);
  // The stop must leave correct data: every answer of the chain alone, status included, is the first walk's, and each
  // walk asked the same URLs.
  let changed = 0;
  for (const url of new Set([...first.keys(), ...second.keys()])) {
    const [before, after] = [first.get(url), second.get(url)];
    if (before === after) continue;
    const how = before === undefined ? "asked only after the restart" : after === undefined ? "asked only before the restart" : "changed after the restart";
    failures.add(`${how}: ${url}`);
    changed++;
  }
  log(`${second.size} deterministic answers compared across the restart, ${changed} differ`);

  // The walk again, round after round until two blocks have arrived on the restored state (the first with the pending
  // payment), so reads meet blocks being applied and published, and the restart's restore is computed on and checked.
  const seriesVersion = async (/** @type {string} */ name) => {
    const url = `/api/series/${name}/height?limit=1`;
    const res = await get(url);
    return res.status === 200 ? parsed(url, res.body)?.version : undefined;
  };
  const hodlVersionBefore = await seriesVersion("hodl_bank");
  let arrived = false;
  const arrive = (async () => {
    for (let i = 0; i < 2; i++) {
      await mine();
      await synced();
    }
  })().finally(() => (arrived = true));
  // Its failure is thrown by the await below, after the walk; this only keeps it from counting as unhandled meanwhile.
  arrive.catch(() => {});
  let rounds = 0;
  do await ask(`walk while blocks arrive, round ${++rounds}`, urls, false);
  while (!arrived && !exited(server));
  await arrive;
  const hodlVersionAfter = await seriesVersion("hodl_bank");
  if (hodlVersionBefore === undefined || hodlVersionAfter !== hodlVersionBefore)
    failures.add(`hodl_bank version changed across block arrivals: ${hodlVersionBefore} -> ${hodlVersionAfter}`);
  await agreed("after blocks on the restored state", addresses);
  await stop(/** @type {Bun.Subprocess} */ (server), "bitviewd");
  if (failures.size || panics().length) return fail(`${failures.size} failures, ${panics().length} panics`);
  await stop(node, "bitcoind");
  log("PASS");
}

try {
  await run();
} catch (error) {
  await fail(error instanceof Error ? error.message : String(error));
}
if (!workArg) rmSync(work, { recursive: true, force: true });
process.exit(0);
