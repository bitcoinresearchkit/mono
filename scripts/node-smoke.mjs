// Each new Bitcoin Core and Bitcoin Knots release, release candidates included, gets scripts/regtest-gate.mjs run
// against it: bitviewd reads bitcoind's blk*.dat files directly and talks to its RPC, so a change to either shows
// here before users meet it.
//
//   bun scripts/node-smoke.mjs --dir DIR --bitviewd PATH [--gate-timeout SECONDS]
//
// It runs as the account _nodesmoke (brain's tools/node-smoke-user), nobody else: it ends every other process that
// account owns, at its start and after each gate, so the account must own nothing but this run, and it refuses to start
// as any other user. Run it from brain's tools/node-smoke-watch (see that file's header), through tools/node-smoke-job,
// which gives it a copy of the code of its own: the folder above scripts/ is that copy, holds nothing else, and every
// file in it, with BITVIEWD, is the harness (below). The job's lock is the only one: started any other way, two runs
// would kill each other's gates.
//
// Per project, from its published download listing (bitcoincore.org/bin/, bitcoinknots.org/files/): the newest final
// release (a folder holding SHA256SUMS) of each of the MAJORS newest majors that have one (a maintenance release of the
// previous major is one users run), and, when one is out for a newer version than the newest final, its newest candidate
// (a test.rcN/ or test/rcN/ folder). Each not yet tested for this Mac's arch goes through, in order:
//   1. its tarball's name and SHA-256, read from the listing's SHA256SUMS (the line for this arch's macOS tarball);
//   2. a second host's word on that sum: the projects' guix.sigs repositories on GitHub (bitcoin-core/guix.sigs,
//      bitcoinknots/guix.sigs) hold each builder's own all.SHA256SUMS, in a folder named as the release is
//      (32.2rc1, 29.4.1.knots20260508rc1). At least the project's `signers` builders must list the same sum and none a
//      different one;
//   3. once per run, before the first of these: the baseline, the gate with the bitcoind on PATH (installed by us) in
//      the same sandbox as a release's. It passing means the harness works, so a release that then fails is the
//      release's; failing, or no such bitcoind, is the harness's and no release is run;
//   4. the download into a folder of its own under DIR: its body must be as long as Content-Length says (a short one is
//      a dropped connection: fetched again, then a harness error) and its SHA-256 must be that sum (one more download
//      if it isn't); then the unpacking: its bin/bitcoind must be a regular file inside the unpacked folder, not a link
//      out of it;
//   5. the gate with that bitcoind, it and bitviewd both under the gate's --sandbox (what it allows:
//      scripts/bitcoind-sandbox.sb). Every LISTEN_CHECK_SECONDS lsof looks at what the account listens on: a listener
//      beyond loopback stops the gate as a failure (the sandbox admits a port, not an address). After each gate every
//      process the account owns is killed, so nothing of it outlives the gate, whatever it did to leave its group.
// Not checked: the builders' GPG signatures (no gpg is installed; the sums above are what they signed). The reference
// for that is Bitcoin Core's contrib/verify-binaries/verify.py; this checks the builders' published sums instead.
//
// DIR/results.json keeps one entry a release, only for a gate that ran to its end: pass or fail. A pass is final and
// its folder deleted, except a flaky one's (below), kept for its first gate's log. A fail keeps the folder (the binary,
// gate logs) and stands until the harness is different; then it is run again, and a failure with the recorded one's
// lines (the gate's failures.txt and reason, sorted, a port, hash or address masked) is recorded again without a new
// report. The harness is
// one SHA-256 over BITVIEWD, every file of the code folder (names included), the baseline bitcoind's real path and
// version, and the versions of Bun and macOS. Anything else leaves nothing recorded and is tried again at the next run.
// DIR is one this script made (empty at first use, else it holds results.json; if that is unreadable, delete the
// whole folder; it is written whole to a new file and renamed). Each target is handled on its own: one's error is reported and the others go on. Events, per target:
//
//   event                                       outcome                                          exit
//   all passed, or already tested               nothing (a failure that stands is repeated)      0 / 2
//   no macOS build for this arch in SHA256SUMS  said, skipped (a SHA256SUMS that lists no         0
//                                               macOS tarball at all is an error)
//   fewer builders list the sum than `signers`  said, skipped: not yet attested (a final, when    0
//     and a candidate, or a final younger than  SHA256SUMS is older than UNATTESTED_DAYS:
//     UNATTESTED_DAYS                           the next line)
//     a final older than UNATTESTED_DAYS        NODE-SMOKE ALERT line, nothing run                4
//   a builder's sum differs, or the download's  NODE-SMOKE ALERT line, nothing run (a download   4
//   after a second download                     that differs is fetched once more first)
//   a project's listing, a request or download  NODE-SMOKE HARNESS ERROR line (a request is      3
//   (tried again RETRY_SECONDS later; the body  tried twice), nothing recorded; no Last-Modified
//   read and its length included), unpack, a   on a final's SHA256SUMS, or results.json
//   bitcoind that is no regular file inside     unreadable: this every run, until it is fixed
//   the unpacked folder, bitviewd missing, a    or its folder deleted
//   folder that can't be deleted, any other
//   error
//   the baseline fails, or no bitcoind on PATH  NODE-SMOKE HARNESS ERROR line, no release run    3
//   the gate fails, or is stopped after         rerun once; failing again, the release is        1 (2 later)
//   --gate-timeout (everything the account      recorded failed (both failures in its detail);
//   owns is killed)                             the recorded one's failure again: recorded,
//                                               said by STILL FAILING only
//   the gate is stopped at a listener beyond    no rerun: recorded failed                        1 (2 later)
//   loopback
//   the gate passes on the rerun                recorded passed (the first failure in its        5
//                                               detail), a NODE-SMOKE FLAKY line, said once;
//                                               its folder stays, like a failure's, for the log
//   lsof fails (or hangs) during a gate         the gate is stopped, HARNESS ERROR, nothing       3
//                                               recorded
//   SIGINT, SIGTERM or SIGHUP                   everything the account owns killed, nothing       130 / 143 / 129
//                                               recorded
//   killed by SIGKILL, or the Mac stops         the gate stops on its own timeouts; the next      -
//                                               run kills what the account still owns (the lock
//                                               is the kernel's: it is gone with the run)
//   run by another user than _nodesmoke         refused before anything is killed                 3
//   stopped between save() and the delete of a  the next run deletes a passed release's folder    -
//   passed release's folder
//   the code folder replaced during a run       nothing: the run has its own copy (node-smoke-job) -
//   two jobs start together                     one holds the job's own lock and runs, the other  3
//                                               stops before it copies (node-smoke-job)
//
// Exit codes, the one table (brain's tools/node-smoke-watch texts on a code but 0 and 2, and each alert or harness error
// once until it changes: see its header): the run exits with the
// worst of its targets' codes, the worst last in EXITS: 0 all passed or skipped, 2 only failures already reported
// stand, 5 a release passed only on its rerun, 1 a release failed today, 3 the harness could not run, 4 an alert (a sum
// differs, or a final stays unattested past UNATTESTED_DAYS). The three signal codes end it at once. Any other code is
// a crash.

import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";

const AGENT = "node-smoke";
/** Majors whose newest final is tested, and the newest folders read for each (a release still being uploaded has no SHA256SUMS yet and hides nothing). */
const MAJORS = 2;
const PER_MAJOR = 3;
const REQUEST_SECONDS = 60;
/** A failed request waits this long before its one retry: a Mac just woken from sleep has no network for a few seconds. */
const RETRY_SECONDS = 30;
const DOWNLOAD_SECONDS = 900;
/** Seconds a gate gets (three to four minutes idle, several under load); the day's worst case is the baseline and, per untested release, two gates (a failed one is rerun): this many seconds each. */
const GATE_SECONDS = 600;
/** The days a final may wait for its builders' sums (a project's `signers`) before that is an alert. */
const UNATTESTED_DAYS = 14;
const VERSION = String.raw`\d+(?:\.\d+)+`;
/** Seconds lsof and ps get before a hang is a harness error (they block this process, its timers too). */
const TOOL_SECONDS = 20;
/** Seconds between looks (lsof) at what the gate's daemons listen on. */
const LISTEN_CHECK_SECONDS = 2;
/** Exit codes, the worst last: the table in the header. */
const EXITS = [0, 2, 5, 1, 3, 4];
const [PASSED, STANDING, FLAKY, FAILED, HARNESS, ALERTED] = EXITS;
/** The account this runs as, and the Homebrew prefix whose libraries the baseline's bitcoind (ours) may read. */
const ACCOUNT = "_nodesmoke";
const HOMEBREW = "/opt/homebrew";
const GATE = join(import.meta.dir, "regtest-gate.mjs");
/** The folder above scripts/: the job's copy of the code, which holds nothing but the harness. */
const CODE = dirname(import.meta.dir);

/** @typedef {{version: string, url: string, rcFolder: string, rcPrefix: string}} Folder a version's folder; its candidates are RC_PREFIX and a number, in RC_FOLDER (empty: the folder itself) */
/** @typedef {{id: string, project: string, title: string, version: string, kind: "final" | "candidate", url: string}} Target */
/** @typedef {{status: "pass" | "fail", harness: string, at: string, seconds: number, detail?: string, signature?: string}} Result signature: what a failure is, run values masked (signature()) */
/** @typedef {{ok: boolean, reason: string, logPath: string, lines: string[], hostile: boolean}} Gated why a gate failed ("" if it passed), its log, the failure lines of its failures.txt, and whether it was stopped at a listener beyond loopback */

/** The version folders each project publishes, and the guix.sigs repository holding its builders' sums. */
const PROJECTS = {
  core: {
    title: "Bitcoin Core",
    sigs: "bitcoin-core/guix.sigs",
    /** Builders that must agree: about a third of the 11 to 21 seen per release. */
    signers: 5,
    /** @returns {Promise<Folder[]>} */
    async folders() {
      const root = "https://bitcoincore.org/bin/";
      return (await names(root)).flatMap((name) => {
        const version = name.match(new RegExp(`^bitcoin-core-(${VERSION})/$`))?.[1];
        return version ? [{ version, url: `${root}${name}`, rcFolder: "", rcPrefix: "test.rc" }] : [];
      });
    },
  },
  knots: {
    title: "Bitcoin Knots",
    sigs: "bitcoinknots/guix.sigs",
    /** About a third of the 4 to 9 seen per release. */
    signers: 3,
    /** @returns {Promise<Folder[]>} */
    async folders() {
      const root = "https://bitcoinknots.org/files/";
      const branches = (await names(root)).filter((name) => /^\d+\.x\/$/.test(name)).sort((a, b) => parseInt(a) - parseInt(b));
      const lists = await Promise.all(branches.slice(-(MAJORS + 1)).map(async (branch) => [branch, await names(`${root}${branch}`)]));
      return lists.flatMap(([branch, list]) =>
        list.flatMap((name) => {
          const version = name.match(new RegExp(`^(${VERSION}\\.knots\\d{8})/$`))?.[1];
          return version ? [{ version, url: `${root}${branch}${name}`, rcFolder: "test/", rcPrefix: "rc" }] : [];
        }),
      );
    },
  },
};

/** What the run cannot trust: a sum that differs, a release nobody attests. Printed as an alert, not a stack. */
class Alert extends Error {}

class HttpError extends Error {
  /** @param {string} url @param {number} status */
  constructor(url, status) {
    super(`${url}: HTTP ${status}`);
    this.status = status;
  }
}

/**
 * What READ makes of a request's response, the whole fetch tried twice, RETRY_SECONDS apart (a daily job meets the odd
 * dropped connection or body, and a launchd run just after a wake meets no network yet); a status that isn't 200 throws.
 * @template T
 * @param {string} url
 * @param {(res: Response) => Promise<T>} read
 */
async function request(url, read, seconds = REQUEST_SECONDS) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(seconds * 1000) });
      if (!res.ok) throw new HttpError(url, res.status);
      return await read(res);
    } catch (error) {
      if (attempt === 2 || (error instanceof HttpError && error.status === 404)) throw error;
      console.log(`node-smoke  ${error instanceof Error ? error.message : error}; trying again in ${RETRY_SECONDS} s`);
      await Bun.sleep(RETRY_SECONDS * 1000);
    }
  }
}
const text = (/** @type {string} */ url) => request(url, (res) => res.text());

/** The relative links of a directory listing. */
async function names(/** @type {string} */ url) {
  return [...(await text(url)).matchAll(/href="([^"?/][^"?]*)"/g)].map((m) => m[1]);
}

/** A version's order: the numbers, a shorter list first (29.4 before 29.4.1), then Knots's build date. */
function compare(/** @type {string} */ a, /** @type {string} */ b) {
  const key = (/** @type {string} */ v) => {
    const m = v.match(/^(\d+(?:\.\d+)*)(?:\.knots(\d{8}))?$/);
    if (!m) throw new Error(`unreadable version ${v}`);
    return { parts: m[1].split(".").map(Number), date: Number(m[2] ?? 0) };
  };
  const [x, y] = [key(a), key(b)];
  for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i++) {
    const d = (x.parts[i] ?? -1) - (y.parts[i] ?? -1);
    if (d) return d;
  }
  return x.date - y.date;
}

/** One version folder: 0 if it holds SHA256SUMS (a final), else its newest candidate's number, or -1 (a release still being uploaded, or an empty folder: not testable yet). */
async function readFolder(/** @type {Folder} */ folder) {
  const list = await names(folder.url);
  if (list.includes("SHA256SUMS")) return { folder, rc: 0 };
  const inner = !folder.rcFolder ? list : list.includes(folder.rcFolder) ? await names(`${folder.url}${folder.rcFolder}`) : [];
  const numbers = inner
    .flatMap((name) => (name.startsWith(folder.rcPrefix) ? [parseInt(name.slice(folder.rcPrefix.length))] : []))
    .filter(Number.isInteger);
  return { folder, rc: numbers.length ? Math.max(...numbers) : -1 };
}

/** The newest final release of each of the MAJORS newest majors that have one, and the newest candidate if it is for a newer version than the newest final. */
async function targets(/** @type {keyof PROJECTS} */ project, /** @type {string} */ arch) {
  const { title, folders } = PROJECTS[project];
  // Newest first, so a major's folders and the majors themselves come in that order.
  const byMajor = Map.groupBy((await folders()).sort((a, b) => compare(b.version, a.version)), (folder) => parseInt(folder.version));
  /** @type {{folder: Folder, rc: number}[]} */
  const finals = [];
  /** @type {{folder: Folder, rc: number}[]} */
  const candidates = [];
  for (const list of byMajor.values()) {
    if (finals.length === MAJORS) break;
    const found = await Promise.all(list.slice(0, PER_MAJOR).map(readFolder));
    const final = found.find((f) => f.rc === 0);
    if (final) finals.push(final);
    candidates.push(...found.filter((f) => f.rc > 0));
  }
  if (!finals.length) throw new Error(`${title}: no final release among the newest ${PER_MAJOR} folders of its ${byMajor.size} newest majors`);
  const candidate = candidates.find((f) => compare(f.folder.version, finals[0].folder.version) > 0);
  const make = (/** @type {{folder: Folder, rc: number}} */ { folder, rc }) => {
    const version = rc ? `${folder.version}rc${rc}` : folder.version;
    return /** @type {Target} */ ({
      id: `${project}-${version}-${arch}`,
      project,
      title,
      version,
      kind: rc ? "candidate" : "final",
      url: rc ? `${folder.url}${folder.rcFolder}${folder.rcPrefix}${rc}/` : folder.url,
    });
  };
  return [...finals, ...(candidate ? [candidate] : [])].map(make);
}

/** The tarball and SHA-256 SHA256SUMS lists for this arch's macOS build, and when it was published (ms; NaN if unsaid), or undefined when it lists macOS builds but not this arch's. */
async function listedBuild(/** @type {Target} */ target, /** @type {string} */ arch) {
  const { body, modified } = await request(`${target.url}SHA256SUMS`, async (res) => ({
    body: await res.text(),
    modified: Date.parse(res.headers.get("last-modified") ?? ""),
  }));
  // "SUM  FILE", FILE possibly marked binary with a `*`, any line ending.
  const macs = body.split("\n").flatMap((l) => {
    const m = l.trim().match(/^([0-9a-f]{64}) [ *]?(\S+-apple-darwin\.tar\.gz)$/);
    return m ? [{ sum: m[1], file: m[2], modified }] : [];
  });
  if (!macs.length) throw new Error(`${target.url}SHA256SUMS lists no macOS tarball (unreadable, or a format this script doesn't know)`);
  return macs.find(({ file }) => file.endsWith(`-${arch}-apple-darwin.tar.gz`));
}

/**
 * Which builders' own sums (guix.sigs, on GitHub) list FILE with SUM, who lists another, and who gave no word (no full list, or none naming FILE).
 * @returns {Promise<{agree: string[], differ: string[], silent: string[]}>}
 */
async function builders(/** @type {Target} */ target, /** @type {string} */ file, /** @type {string} */ sum) {
  const { sigs } = PROJECTS[/** @type {keyof PROJECTS} */ (target.project)];
  /** @type {{type: string, name: string}[]} */
  let signers;
  try {
    signers = await request(`https://api.github.com/repos/${sigs}/contents/${target.version}`, (res) => res.json());
  } catch (error) {
    if (!(error instanceof HttpError && error.status === 404)) throw error;
    signers = []; // a release's folder there appears with its first builder
  }
  const agree = [];
  const differ = [];
  const silent = [];
  await Promise.all(
    signers.filter((s) => s.type === "dir").map(async ({ name }) => {
      let body;
      try {
        body = await text(`https://raw.githubusercontent.com/${sigs}/HEAD/${target.version}/${name}/all.SHA256SUMS`);
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) return void silent.push(name);
        throw error;
      }
      const line = body.split("\n").find((l) => l.endsWith(`  ${file}`));
      if (!line) silent.push(name);
      else (line.split(/\s+/)[0] === sum ? agree : differ).push(name);
    }),
  );
  return { agree, differ, silent };
}

/** The SHA-256 of FILES' bytes in turn, streamed. */
async function sha256(/** @type {string[]} */ ...files) {
  const hasher = new Bun.CryptoHasher("sha256");
  for (const path of files) for await (const chunk of Bun.file(path).stream()) hasher.update(chunk);
  return hasher.digest("hex");
}

/** Every file under DIR, sorted; anything but a file or folder (a link) is an error, as one would be read through unhashed. */
function filesUnder(/** @type {string} */ dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).flatMap((entry) => {
    const path = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) return [];
    if (!entry.isFile()) throw new Error(`${path} is no regular file: the code folder holds none but files and folders`);
    return [path];
  }).sort();
}

/** The bitcoind on PATH (installed by us): it is the baseline, which no download may be. */
function baselineBitcoind() {
  const onPath = Bun.which("bitcoind");
  if (!onPath) return undefined;
  const real = realpathSync(onPath);
  return { onPath, real, version: Bun.spawnSync([real, "-version"]).stdout.toString().split("\n")[0] };
}

/** What a recorded failure is of: one SHA-256 over bitviewd, every file of the code folder by name and content, the baseline's real path and version, and the versions of Bun and macOS, so a change to any retests it. */
async function harness(/** @type {string} */ bitviewd, /** @type {ReturnType<typeof baselineBitcoind>} */ base) {
  const own = realpathSync(bitviewd);
  const macos = Bun.spawnSync(["/usr/bin/sw_vers", "-productVersion"]).stdout.toString().trim();
  if (!macos) throw new Error("sw_vers -productVersion printed nothing");
  const lines = [`bitviewd ${await sha256(own)}`, `baseline ${base ? `${base.real} ${base.version}` : "none"}`, `bun ${Bun.version}`, `macOS ${macos}`];
  for (const file of filesUnder(realpathSync(CODE))) if (file !== own) lines.push(`${relative(realpathSync(CODE), file)} ${await sha256(file)}`);
  return new Bun.CryptoHasher("sha256").update(lines.join("\n")).digest("hex");
}

// ---- the gate

/** Throws unless this process is ACCOUNT, the account that owns nothing but a run: killAll() ends everything its user owns. */
function assertAccount() {
  const uid = Number(Bun.spawnSync(["/usr/bin/id", "-u", ACCOUNT]).stdout.toString());
  if (!uid || process.getuid?.() !== uid) throw new Error(`this runs as ${ACCOUNT} (uid ${uid || "unknown: no such account"}), not uid ${process.getuid?.()}: its kills end every process the user owns`);
}

/** Throws unless the tool ran to its end: exit 0, or exit 1 with nothing on stderr (how lsof and ps say "none found"); a timeout or any message is its failure. @param {string} name @param {import("bun").SyncSubprocess} done */
function finished(name, done) {
  if (done.exitCode === 0 || (done.exitCode === 1 && !done.stderr.length)) return;
  throw new Error(`${name} ${done.exitedDueToTimeout ? `took over ${TOOL_SECONDS} s` : `exit ${done.exitCode}`}: ${done.stderr.toString().trim()}`);
}

/**
 * SIGKILL to every other process the account owns, found by user id alone (so not by session, path or the name a process
 * gives itself), pass after pass until none is left: the gate, its daemons, whatever they left behind by setsid or by
 * renaming themselves. kill(2) with pid -1 would be one call, but on macOS it ends the caller too.
 */
function killAll() {
  assertAccount();
  const uid = String(process.getuid?.());
  for (let pass = 0; pass < 20; pass++) {
    const ps = Bun.spawnSync(["/bin/ps", "-U", uid, "-o", "pid=,stat="], { timeout: TOOL_SECONDS * 1000 });
    finished("ps", ps);
    const pids = ps.stdout.toString().split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter(([pid, stat]) => pid && Number(pid) !== process.pid && Number(pid) !== ps.pid && !/^[ZE]/.test(stat)) // already dead, just not reaped (Z) or gone (E)
      .map(([pid]) => Number(pid));
    if (!pids.length) return;
    for (const pid of pids) {
      try {
        process.kill(pid, "SIGKILL");
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ESRCH") throw error;
      }
    }
  }
  throw new Error(`processes of ${ACCOUNT} are still there after 20 passes of kills`);
}

/** killAll() where nothing can catch its error (a signal handler, a timer): a failure ends the run as a harness error. */
function killAllOrDie() {
  try {
    killAll();
  } catch (error) {
    console.error(`NODE-SMOKE HARNESS ERROR: ${error instanceof Error ? error.message : error}`);
    process.exit(HARNESS);
  }
}

for (const [signal, code] of /** @type {const} */ ([["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]))
  process.on(signal, () => {
    killAllOrDie();
    console.error(`NODE-SMOKE stopped by ${signal}; nothing recorded`);
    process.exit(code);
  });

/** The addresses the account's processes listen on (TCP) that are not loopback: "*:8332", "192.168.1.5:8332". */
function wideListeners() {
  const lsof = Bun.spawnSync(["/usr/sbin/lsof", "-nP", "-a", "-u", ACCOUNT, "-iTCP", "-sTCP:LISTEN", "-Fn"], { timeout: TOOL_SECONDS * 1000 });
  finished("lsof", lsof);
  const addresses = lsof.stdout.toString().split("\n").flatMap((line) => (line.startsWith("n") ? [line.slice(1)] : []));
  return [...new Set(addresses.filter((address) => !/^(127\.0\.0\.1|\[::1\]):/.test(address)))];
}

/**
 * One gate run, both daemons sandboxed, its log in LOGPATH. It ends after TIMEOUT seconds, or at once when the account
 * listens beyond loopback (the sandbox admits the listener by port, whatever the address: bitcoind's RPC takes 127.0.0.1
 * and ::1, and nothing here has a reason for another): that stop is hostile, never a stall to run again. Then, and when
 * it ends by itself, killAll: no daemon of it outlives the run (a daemon that ignores SIGINT included), and a stuck
 * gate costs no wait for the gate's own stops. If lsof itself fails the gate is stopped and the error thrown: the
 * harness's, not the release's.
 * LIBS: a directory whose libraries the daemons may also read (the baseline's Homebrew prefix), none for a release.
 * @param {{bitcoind: string, bitviewd: string, work: string, logPath: string, timeout: number, libs?: string}} run
 * @returns {Promise<Gated>}
 */
async function runGate({ bitcoind, bitviewd, work, logPath, timeout, libs }) {
  const out = openSync(logPath, "a");
  const proc = Bun.spawn([process.execPath, GATE, "--bitcoind", bitcoind, "--sandbox", ...(libs ? ["--libs", libs] : []), bitviewd, work], { stdout: out, stderr: out });
  /** @type {string | undefined} why the run was stopped */
  let stopped;
  let hostile = false;
  /** @type {unknown} */
  let broken;
  const stop = (/** @type {string} */ why) => {
    stopped ??= why;
    killAllOrDie();
  };
  const timer = setTimeout(() => stop(`timed out after ${timeout} s`), timeout * 1000);
  const listening = setInterval(() => {
    try {
      const wide = wideListeners();
      if (wide.length) {
        hostile = true;
        stop(`listening beyond 127.0.0.1: ${wide.join(", ")}`);
      }
    } catch (error) {
      broken ??= error;
      stop("lsof failed");
    }
  }, LISTEN_CHECK_SECONDS * 1000);
  const code = await proc.exited;
  clearTimeout(timer);
  clearInterval(listening);
  killAll();
  closeSync(out);
  if (broken) throw broken;
  if (!code && !stopped) return { ok: true, reason: "", logPath, lines: [], hostile };
  const fail = readFileSync(logPath, "utf8").split("\n").find((line) => line.startsWith("gate FAIL"));
  const failures = join(work, "failures.txt");
  const lines = existsSync(failures) ? readFileSync(failures, "utf8").split("\n").filter(Boolean) : [];
  return { ok: false, reason: stopped ?? fail ?? `exit ${code}, no FAIL line`, logPath, lines, hostile };
}

const describe = (/** @type {Gated} */ gate) => `${gate.reason} (${gate.logPath})`;

/** Why two failed runs of one gate (one run, when FIRST is SECOND) failed: once if the same, else each. */
const describeBoth = (/** @type {Gated} */ first, /** @type {Gated} */ second) =>
  first === second ? describe(first) : first.reason === second.reason ? `${first.reason} (${first.logPath}, ${second.logPath})` : `${describe(first)}; then ${describe(second)}`;

/** What differs from one run of a gate to the next: a tip or block hash, a wallet's address (its keys are new each run), a port, the gate-N folder. */
const RUN_VALUES = /\b[0-9a-f]{12,}\b|\bbcrt1[0-9a-z]{20,}\b|(?<=:)\d{4,5}\b|\bgate-\d\b/gi;

/** What a failure is, 16 hex digits: its lines (every failures.txt line and each gate's reason), a run's values masked, the set sorted. */
function signature(/** @type {Gated[]} */ ...gates) {
  const lines = new Set(gates.flatMap((gate) => [gate.reason, ...gate.lines]).map((line) => line.replace(RUN_VALUES, "#")));
  return new Bun.CryptoHasher("sha256").update([...lines].sort().join("\n")).digest("hex").slice(0, 16);
}

/** Deletes a folder a gate wrote under: a daemon owns its files and may have made a folder unreadable (chmod 000), which the delete would stop at. */
function remove(/** @type {string} */ path) {
  if (!existsSync(path)) return;
  Bun.spawnSync(["/bin/chmod", "-R", "u+rwx", path]);
  rmSync(path, { recursive: true });
}

/** Writes a response's body to PATH; a body shorter than its Content-Length is a dropped connection, not a wrong file. */
async function download(/** @type {Response} */ res, /** @type {string} */ path) {
  const length = Number(res.headers.get("content-length"));
  const bytes = await Bun.write(path, res);
  if (length && bytes !== length) throw new Error(`${path}: the body ended after ${bytes} of ${length} bytes`);
}

// ---- the run

async function main() {
  const { values: opts } = parseArgs({ options: { dir: { type: "string" }, bitviewd: { type: "string" }, "gate-timeout": { type: "string" } } });
  if (!opts.dir || !opts.bitviewd) throw new Error("usage: bun scripts/node-smoke.mjs --dir DIR --bitviewd PATH [--gate-timeout SECONDS]");
  assertAccount();
  const DIR = opts.dir;
  const TIMEOUT = Number(opts["gate-timeout"] ?? GATE_SECONDS);
  if (!Number.isFinite(TIMEOUT) || TIMEOUT <= 0) throw new Error(`--gate-timeout ${opts["gate-timeout"]}: seconds, more than 0`);
  const ARCH = process.arch === "arm64" ? "arm64" : "x86_64";
  const log = (/** @type {string} */ line) => console.log(`node-smoke  ${line}`);

  const RESULTS = join(DIR, "results.json");
  mkdirSync(DIR, { recursive: true });
  // The cleanup below deletes folders by name: only in a DIR this script made.
  if (!existsSync(RESULTS) && readdirSync(DIR).length)
    throw new Error(`${DIR} holds files but no results.json: not a folder of node-smoke's; use a new or empty one`);
  // The job's copies of the code, one folder a run (node-smoke-job): this run's is CODE, the others are finished runs'.
  if (basename(CODE).startsWith("code."))
    for (const name of readdirSync(dirname(CODE)))
      if (name.startsWith("code.") && join(dirname(CODE), name) !== CODE) rmSync(join(dirname(CODE), name), { recursive: true, force: true });
  // Whatever a killed run left running (the job holds its lock, so it is nobody's now).
  killAll();
  /** @type {Record<string, Result>} */
  let results = {};
  if (existsSync(RESULTS)) {
    try {
      results = JSON.parse(readFileSync(RESULTS, "utf8"));
    } catch (error) {
      throw new Error(`${RESULTS} is unreadable (${error instanceof Error ? error.message : error}); delete the whole folder ${DIR} (all of it is this script's: its lock, results and kept releases) and the next run starts again`);
    }
  }
  const save = () => {
    writeFileSync(`${RESULTS}.new`, JSON.stringify(results, null, 1));
    renameSync(`${RESULTS}.new`, RESULTS);
  };
  save();

  const bitviewd = opts.bitviewd;
  if (!existsSync(bitviewd)) throw new Error(`no bitviewd at ${bitviewd}`);
  const base = baselineBitcoind();
  const harnessKey = await harness(bitviewd, base);
  log(`bitviewd ${bitviewd}; harness SHA-256 ${harnessKey.slice(0, 12)}; ${ARCH}; results in ${RESULTS}`);

  let exit = PASSED;
  /** Runs one target's step: an error is reported and the run goes on, its exit code counted. */
  const guarded = async (/** @type {string} */ label, /** @type {() => Promise<void>} */ step) => {
    try {
      await step();
    } catch (error) {
      const alert = error instanceof Alert;
      console.error(alert ? `NODE-SMOKE ALERT: ${label}: ${error.message}` : `NODE-SMOKE HARNESS ERROR: ${label}: ${error instanceof Error ? error.stack : error}`);
      exit = worse(exit, alert ? ALERTED : HARNESS);
    }
  };

  const projects = /** @type {(keyof PROJECTS)[]} */ (Object.keys(PROJECTS));
  /** @type {Target[]} */
  const all = [];
  /** The projects whose listing was read. @type {string[]} */
  const listed = [];
  await Promise.all(
    projects.map((project) =>
      guarded(PROJECTS[project].title, async () => {
        all.push(...(await targets(project, ARCH)));
        listed.push(project);
      })),
  );
  all.sort((a, b) => a.id.localeCompare(b.id));
  log(`to test: ${all.map((t) => `${t.title} ${t.version}`).join(", ")}`);
  // A failed folder, and a flaky pass's (a pass with a detail), is kept for its logs until its release is no longer the
  // newest (of a project whose listing was read); a clean pass's is already deleted, unless a run stopped between.
  const ours = new RegExp(`^(${listed.join("|")})-`);
  for (const dir of readdirSync(DIR, { withFileTypes: true }))
    if (listed.length && dir.isDirectory() && ours.test(dir.name) && (!all.some((t) => t.id === dir.name) || (results[dir.name]?.status === "pass" && !results[dir.name].detail)))
      await guarded(`deleting ${dir.name}`, async () => remove(join(DIR, dir.name)));

  const failedNow = [];
  const flakyNow = [];
  const failedBefore = [];
  /** What is left to gate: the target and the tarball its builders vouch for. @type {{target: Target, label: string, file: string, sum: string, builders: number}[]} */
  const pending = [];
  for (const target of all) {
    const label = `${target.title} ${target.version}`;
    await guarded(label, async () => {
      const before = results[target.id];
      if (before?.status === "pass") return log(`${label}: already tested, passed ${before.at.slice(0, 10)}; skipped`);
      if (before?.harness === harnessKey) {
        log(`${label}: failed before with this harness (${before.detail}); skipped`);
        return void failedBefore.push(label);
      }
      const macos = await listedBuild(target, ARCH);
      if (!macos) return log(`${label}: its SHA256SUMS lists no ${ARCH} macOS tarball; skipped`);
      const { agree, differ, silent } = await builders(target, macos.file, macos.sum);
      if (differ.length) throw new Alert(`${differ.join(", ")} list another SHA-256 for ${macos.file} than the download server's ${macos.sum}`);
      if (silent.length) log(`${label}: no word on ${macos.file} from builders ${silent.join(", ")}`);
      const { sigs, signers } = PROJECTS[/** @type {keyof PROJECTS} */ (target.project)];
      if (agree.length < signers) {
        // A candidate may stay unattested as long as its builders like; only a final that does is an alert.
        if (target.kind === "final") {
          const days = (Date.now() - macos.modified) / 864e5;
          if (Number.isNaN(days)) throw new Error(`${target.url}SHA256SUMS has no Last-Modified: cannot tell how long ${label} has been unattested`);
          if (days > UNATTESTED_DAYS) throw new Alert(`unattested for ${Math.floor(days)} days: ${agree.length} of ${signers} builders list its sum in guix.sigs (${sigs}/${target.version})`);
        }
        return log(`${label}: ${agree.length} of ${signers} builders list its sum in guix.sigs yet; skipped, tried again next run`);
      }
      pending.push({ target, label, file: macos.file, sum: macos.sum, builders: agree.length });
    });
  }

  if (pending.length) {
    let healthy = false;
    await guarded("baseline", async () => {
      await baseline(base, DIR, bitviewd, TIMEOUT, log);
      healthy = true;
    });
    if (healthy)
      for (const { target, label, file, sum, builders: agreed } of pending)
        await guarded(label, async () => {
          const started = performance.now();
          const before = results[target.id];
          const folder = join(DIR, target.id);
          remove(folder);
          mkdirSync(folder);
          const tarball = join(folder, file);
          for (let attempt = 1; ; attempt++) {
            await request(`${target.url}${file}`, (res) => download(res, tarball), DOWNLOAD_SECONDS);
            const got = await sha256(tarball);
            if (got === sum) break;
            if (attempt === 2) throw new Alert(`${file} downloads with SHA-256 ${got}, not the listed ${sum}, twice`);
            log(`${label}: ${file} downloads with SHA-256 ${got.slice(0, 12)}, not the listed ${sum.slice(0, 12)}; downloading it again`);
          }
          const unpacked = join(folder, "unpacked");
          mkdirSync(unpacked);
          const tar = Bun.spawnSync(["tar", "-xzf", tarball, "-C", unpacked]);
          if (tar.exitCode) throw new Error(`tar of ${tarball}: ${tar.stderr.toString().trim()}`);
          const roots = readdirSync(unpacked);
          if (roots.length !== 1) throw new Error(`${file} unpacks to ${roots.length} top-level entries, not one`);
          const bitcoind = join(unpacked, roots[0], "bin/bitcoind");
          // The gate's profile allows exec of this one real path: a link would name any file the archive pleases.
          if (!lstatSync(bitcoind).isFile() || !realpathSync(bitcoind).startsWith(`${realpathSync(unpacked)}/`))
            throw new Error(`${file}: bin/bitcoind is no regular file inside the unpacked folder`);
          log(`${label}: downloaded; ${agreed} builders agree on SHA-256 ${sum.slice(0, 12)}; running the gate`);

          // The baseline passed, so a failure is the release's; it is run again before it counts (a daily job meets the odd stall on a loaded Mac).
          const gate = (/** @type {number} */ n) =>
            runGate({ bitcoind, bitviewd, work: join(folder, `gate-${n}`), logPath: join(folder, `gate-${n}.log`), timeout: TIMEOUT });
          const first = await gate(1);
          if (!first.ok) log(`${label}: the gate failed (${describe(first)}); ${first.hostile ? "a listener beyond loopback is final, not run again" : "running it once more"}`);
          const second = first.ok || first.hostile ? first : await gate(2);
          const flaky = second.ok && !first.ok;
          const detail = flaky ? `passed on the second run; the first failed: ${describe(first)}` : second.ok ? undefined : describeBoth(first, second);
          /** @type {Result} */
          const result = {
            status: second.ok ? "pass" : "fail",
            harness: harnessKey,
            at: new Date().toISOString(),
            seconds: Math.round((performance.now() - started) / 1000),
            detail,
            signature: second.ok ? undefined : signature(first, second),
          };
          results[target.id] = result;
          save();
          if (flaky) {
            flakyNow.push(label);
            console.error(`NODE-SMOKE FLAKY: ${label} passed the gate only on its second run, and is recorded passed; the first failed: ${describe(first)}`);
          } else if (result.status === "fail") {
            // A failure that only repeats the recorded one (the harness changed, the release and its failure did not) is already reported.
            if (before?.status === "fail" && before.signature === result.signature) {
              log(`${label}: failed again, the same way`);
              failedBefore.push(label);
            } else {
              failedNow.push(label);
              console.error(`NODE-SMOKE FAIL: ${label} (${target.kind}) failed the regtest gate: ${detail}`);
            }
          }
          log(`${label}: ${result.status.toUpperCase()} in ${result.seconds} s${detail && flaky ? `, ${detail}` : ""}`);
          // Last: what a delete that fails can't swallow is said and saved. A flaky pass keeps its folder: its first gate's log is what the text names.
          if (result.status === "pass" && !flaky) remove(folder);
        });
  }

  if (failedBefore.length) console.error(`NODE-SMOKE STILL FAILING: ${failedBefore.join(", ")}`);
  return worse(exit, failedNow.length ? FAILED : flakyNow.length ? FLAKY : failedBefore.length ? STANDING : PASSED);
}

const worse = (/** @type {number} */ a, /** @type {number} */ b) => (EXITS.indexOf(b) > EXITS.indexOf(a) ? b : a);

/**
 * The gate with the bitcoind on PATH, once per run, in the sandbox a release gets: if it fails, so would every release,
 * and none is to blame (a profile too narrow for bitcoind shows here). That bitcoind is ours (installed here); it must
 * not be one of the downloads.
 * @param {ReturnType<typeof baselineBitcoind>} base
 * @param {string} dir
 * @param {string} bitviewd
 * @param {number} timeout
 * @param {(line: string) => void} log
 */
async function baseline(base, dir, bitviewd, timeout, log) {
  if (!base) throw new Error(`no bitcoind on PATH (${process.env.PATH}): the baseline gate that tells the harness's faults from a release's needs one`);
  if (base.real.startsWith(`${realpathSync(dir)}/`)) throw new Error(`the bitcoind on PATH, ${base.onPath}, is under ${dir}: it is no trusted baseline`);
  const folder = join(dir, "baseline");
  remove(folder);
  mkdirSync(folder);
  const logPath = join(folder, "gate.log");
  log(`baseline: the gate with ${base.onPath} (${base.version})`);
  const outcome = await runGate({ bitcoind: base.onPath, bitviewd, work: join(folder, "gate"), logPath, timeout, libs: HOMEBREW });
  if (!outcome.ok) throw new Error(`the baseline gate with ${base.onPath} failed, so the fault is the harness's (bitviewd's, the gate's, the sandbox's), not a release's: ${describe(outcome)}`);
  remove(folder);
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`NODE-SMOKE HARNESS ERROR: ${error instanceof Error ? error.stack : error}`);
    process.exit(HARNESS);
  },
);
