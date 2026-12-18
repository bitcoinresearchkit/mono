// The front page, kept in step with the apps it opens: each app's name and words read from its own page and written
// into the front page's FROM_APPS (its title before " · Bitview", else its launch tag's data-app; its meta
// description) and its footer's app links, and what it can't take from them checked: every app in the repository on
// it, every Studio chart and section it or another page links to in Studio's sitemap, every series it draws on the server, the pool logos' list
// every page draws from (assets/pools/logos.js) against that folder's files; who sponsors Bitview
// (assets/sponsors/list.js) and who uses it (assets/used-by/list.js) against their logos, and written where they're
// shown (docs/README.md, /api's lines, /support's for its sponsors, and /dev's strip and /sponsors' wall for its users). With --pictures, its pictures made
// again from the apps as they are now (each from its app's own screen, cut where PICTURES says): after an app's
// redesign, as well as its words; its share card (assets/home/og.jpg, 1200×630, as links to it show it), the first
// featured app's banner with Bitview's mark and name; Bitview's icon (the touch icons at /apple-touch-icon.png and its
// -precomposed twin, the installed app's, and the MCP server's) and the favicon at /favicon.ico; and every page's share card (assets/cards/NAME.jpg, as website/assets/cards.json makes it). Each
// page's head checked as a link to it previews and a search engine reads it, the sitemap (sitemap.xml) written from
// the rows, every preloaded file there, every module a page's scripts import preloaded in its head (none twice), fallback fonts kept inline in every page that uses them and the craft rules (balanced headings, pretty text, equal-width digits, a place kept while it builds) in every page, the motion curves in every page that moves on one, the reader's place put right once built in every page that builds after it loads, answered() (a fetch given up when no answer begins) in every page that holds its markers, and the stars on GitHub written into every page that counts them. Run it after changing an app, and
// before a release:
//
//   bun scripts/home.mjs [server]              writes FROM_APPS, Bottoms' stored ranking and Exposed's Who'd be first room (by the server's data), then checks
//   bun scripts/home.mjs --check [server]      fails if FROM_APPS isn't what it'd be now, the stored ranking reads other
//                                                than the code makes it of that server's data to its day, the room can't
//                                                be made (its markers or its words), or a check fails
//   bun scripts/home.mjs --pictures [server]   also makes its pictures again (a Chromium 136 or newer, for a safe area's override: CHROMIUM=path, if not found), shot from this checkout's pages with bitview.space's data (server serves only the series check); an API answer that fails, fails the run
//   ... --pictures --data URL                    shot with that server's data instead (a page reading what bitview.space doesn't serve yet)
//   bun scripts/home.mjs --icons [server]      also makes Bitview's icon and the favicon again, its pictures left
//   ... --page FILE                              another page than website/index.html (a draft of it)
//   ... --pictures --only ID                     that app's pictures and card alone (a new app's), the front
//                                                page's share card too if it's its picture
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import RECIPE from "../website/assets/cards.json" with { type: "json" };
import { told as bottomsTold, weekOf } from "../website/bottoms/study.js";
import { told as midlinesTold, described } from "../website/midlines/study.js";
import { BLOCK_NAMES, FALLBACKS, REMAKE, launchOf, movedOf, pageAddress, pageFaces, sectionsOf, tags, withBlocks, withoutFallbacks } from "./page-blocks.mjs";
import { ROOM_PAGE, withPapers, withRoom } from "./exposed-room.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(REPO, "website");
const PROD = "https://bitview.space";
const args = process.argv.slice(2), flag = (/** @type {string} */ name) => args.includes(name);
const check = flag("--check"), icons = flag("--icons"), pictures = flag("--pictures") && !icons;
const pageAt = args.indexOf("--page"), PAGE = pageAt >= 0 ? args[pageAt + 1] : join(SITE, "index.html");
const onlyAt = args.indexOf("--only"), ONLY = onlyAt >= 0 ? args[onlyAt + 1] : null;
const dataAt = args.indexOf("--data"), DATA = dataAt >= 0 ? args[dataAt + 1] : PROD;
if (!/^https?:\/\//.test(DATA ?? "")) throw new Error(`--data ${DATA ?? ""}: not a server's address`);
const SERVER = args.find((arg, i) => !arg.startsWith("--") && !["--page", "--only", "--data"].includes(args[i - 1])) ?? "http://127.0.0.1:3110";

let html = readFileSync(PAGE, "utf8");
/** How long a shot waits for its page to say drawn, and for one that threw to say it anyway (from its load). */
const DRAW_LIMIT = 60_000, DRAW_GRACE = 5_000;

/** What's wrong, all of it, said at the end. @type {string[]} */
const problems = [];

// ── Each app's name and words, from its own page ──

const named = /** @type {Record<string, string>} */ ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" });
/** Text as a reader sees it: its entities, named or numbered, as characters; its spaces one. An entity it doesn't know, said. */
const plain = (/** @type {string} */ text, /** @type {string} */ where) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === "#") return String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
    if (name in named) return named[name];
    problems.push(`${where}: an entity this script doesn't know, ${whole} (add it to named)`);
    return whole;
  }).replace(/\s+/g, " ").trim();
/** Text for HTML, an attribute's too. */
const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** An app's own page, by its address on the front page ("/oracle/"): its name and its words. */
function own(/** @type {string} */ href) {
  const file = join(SITE, href, "index.html");
  if (!existsSync(file)) return problems.push(`${href}: no such app (no ${file})`), null;
  const page = readFileSync(file, "utf8");
  const title = plain(/<title>([^<]*)<\/title>/i.exec(page)?.[1] ?? "", href);
  const app = launchOf(page)?.tag["data-app"];
  const name = title.endsWith(" · Bitview") ? title.slice(0, -" · Bitview".length) : app && plain(app, href);
  const about = tags(page, "meta").find((tag) => tag.name?.toLowerCase() === "description")?.content;
  if (!name) problems.push(`${href}: no name (neither a title "… · Bitview" nor a data-app on its launch tag)`);
  if (!about) problems.push(`${href}: no meta description, its words on the front page`);
  return { name: name ?? "", about: plain(about ?? "", href) };
}
/** A list of the page's titles (APPS, DEV): each one's address. */
const hrefsOf = (/** @type {string} */ list) => [...(new RegExp(`const ${list} = [^\\[]*\\[([\\s\\S]*?)\\n      \\]`).exec(html)?.[1] ?? "").matchAll(/href: "(\/[a-z0-9-]+\/)"/g)].map(([, href]) => href);
const apps = hrefsOf("APPS"), dev = hrefsOf("DEV");
if (!apps.length) throw new Error(`No APPS in ${PAGE}: is it the front page?`);
// (An app's name and words; a developer's title named by the page, its words its page's.)
const from = Object.fromEntries([...apps.map((href) => [href, own(href)]), ...dev.map((href) => [href, { about: own(href)?.about ?? "" }])]);
// (Each value as JSON, its "<" escaped: no text of an app's can close the page's script.)
const literal = (/** @type {unknown} */ value) => JSON.stringify(value).replaceAll("<", "\\u003c");
const block = `/* from the apps */\n      const FROM_APPS = {\n${Object.entries(from).map(([href, said]) => `        ${literal(href)}: { ${Object.entries(/** @type {object} */ (said ?? {})).map(([key, value]) => `${literal(key)}: ${literal(value)}`).join(", ")} },`).join("\n")}\n      };\n      /* /from the apps */`;
const marked = /\/\* from the apps \*\/[\s\S]*?\/\* \/from the apps \*\//;
if (!marked.test(html)) throw new Error(`No "/* from the apps */" block in ${PAGE}`);
// (The footer's apps too, as links in the HTML: a crawler that runs no script still finds every app from the front page.)
const footerApps = `<div id="footer-apps">\n          <h3>Apps</h3>\n          ${apps.map((href) => `<a href="${href}">${escape(from[href]?.name ?? "")}</a>`).join("")}\n        </div>`;
const footerMarked = /<div id="footer-apps">[\s\S]*?<\/div>/;
if (!footerMarked.test(html)) throw new Error(`No <div id="footer-apps"> in ${PAGE}`);
const written = html.replace(marked, () => block).replace(footerMarked, () => footerApps);
if (written !== html) {
  if (check) problems.push(`FROM_APPS or the footer's apps aren't what the apps say now: run bun scripts/home.mjs`);
  else (writeFileSync(PAGE, written), (html = written), console.log(`FROM_APPS and the footer's apps written: ${apps.length + dev.length} pages read`));
}

// ── The sitemap: every public page (the front page, its rows and every page its footer links to), and the pool pages
// Miners keeps a profile for (miners/pools.json: its keys); Studio's places in
// its own, studio/sitemap.xml ──

const ORIGIN = "https://bitview.space";
const SITEMAP = join(SITE, "sitemap.xml");
const poolPages = Object.keys(JSON.parse(readFileSync(join(SITE, "miners", "pools.json"), "utf8"))).filter((slug) => slug !== "unknown").map((slug) => `/miners/${slug}/`);
// (On it: in its rows, APPS or DEV, or linked from its footer; or unlisted, in UNLISTED: served at its address,
// with its icon, but off the front page and the sitemap, until it's ready to be listed.)
const footer = tags(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i.exec(html)?.[1] ?? "", "a").map((tag) => tag.href);
const footerPages = footer.filter((href) => /^\/[\w-]+\/$/.test(href) && existsSync(join(SITE, href, "index.html")));
const sitemapPages = [...new Set(["/", ...apps, ...dev, ...footerPages]), ...poolPages];
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPages.map((href) => `<url><loc>${ORIGIN}${href}</loc></url>\n`).join("")}</urlset>\n`;
if ((existsSync(SITEMAP) ? readFileSync(SITEMAP, "utf8") : "") !== sitemapXml) {
  if (check) problems.push("sitemap.xml isn't the public pages and Miners' pool pages now: run bun scripts/home.mjs");
  else (writeFileSync(SITEMAP, sitemapXml), console.log(`sitemap.xml written: ${sitemapPages.length} pages`));
}

// ── Exposed's Sources: each paper's line from its row in papers.js (exposed-room.mjs) ──

{
  const was = readFileSync(ROOM_PAGE, "utf8"), now = await withPapers(was);
  if (now !== was) {
    if (check) problems.push("exposed/index.html: the papers' Sources aren't what papers.js's rows say: run bun scripts/home.mjs");
    else (writeFileSync(ROOM_PAGE, now), console.log("exposed/index.html: the papers' Sources written"));
  }
}

// ── Miners' page info (miners/page-info.json.gz): bitviewd writes each address's own head and words into the page it
// serves there, so a search for a pool lands on its page, a link to it previews as that pool, and a reader without
// JavaScript reads what it is. Miners' own from its page's head; one for every pool the server knows (pools-v2.json, each
// id's slug in pool_slug.rs, skipping the ids it reserves), since an address the file doesn't list answers 404, as
// /miners/unknown/ does: blocks no pool is known for, which the page never links to ──

const minersHead = readFileSync(join(SITE, "miners", "index.html"), "utf8").match(/<!-- page-info-head -->([\s\S]*?)<!-- \/page-info-head -->/)?.[1];
if (!minersHead) throw new Error("miners/index.html: no page-info-head slot");
const minersTitle = plain(/<title>([^<]*)<\/title>/.exec(minersHead)?.[1] ?? "", "miners/index.html");
const minersDescription = plain(tags(minersHead, "meta").find((tag) => tag.name === "description")?.content ?? "", "miners/index.html");
const slugAt = [...readFileSync(join(REPO, "crates", "bitview_primitives", "src", "pool_slug.rs"), "utf8").matchAll(/^ *(#\[serde\(skip\)\] )?(?:#\[default\] )?\w+ => "([a-z0-9]+)",$/gm)].map(([, skipped, slug]) => (skipped ? null : slug));
if (slugAt.length !== 256) throw new Error(`pool_slug.rs: ${slugAt.length} slugs read, not one per u8`);
const pools = /** @type {{ id: number, name: string }[]} */ (JSON.parse(readFileSync(join(REPO, "crates", "bitview_primitives", "pools-v2.json"), "utf8")))
  .flatMap(({ id, name }) => (slugAt[id] ? [{ slug: slugAt[id], name }] : []));
const poolName = new Map(pools.map((pool) => [pool.slug, pool.name]));
for (const href of poolPages) if (!poolName.has(href.split("/")[2])) problems.push(`miners/pools.json: ${href} is no pool pools-v2.json names`);
/** A page info's entry: the address `href` under the page at `base`, with its words (and its card, if not the page's on demand).
 * @param {string} base @param {string} href @param {string} title @param {string} description @param {string} markdown @param {string} [image] */
const pageInfoEntry = (base, href, title, description, markdown, image) => {
  const url = `${ORIGIN}${base}${href.slice(1)}`;
  const json_ld = { "@context": "https://schema.org", "@type": "WebPage", name: title, url, description, ...(image && { image }), isPartOf: { "@type": "WebSite", name: "Bitview", url: ORIGIN } };
  return [href, { title, description, canonical: url, json_ld, markdown }];
};
const minersPage = pageInfoEntry.bind(null, "/miners/");
const minersInfo = JSON.stringify(Object.fromEntries([
  minersPage("/", minersTitle, minersDescription, `# ${minersTitle.replace(/ · Bitview$/, "")}\n\n${minersDescription}\n\nPools: ${poolPages.map((href) => `[${poolName.get(href.split("/")[2])}](${ORIGIN}${href})`).join(", ")}.\n`),
  // (True of every miner listed: a pool or a lone miner, mining today or long gone.)
  ...pools.map(({ slug, name }) => {
    const description = `${name} on Bitcoin's chain: the blocks it found and its share of them, the templates they were built on, and what it was paid.`;
    return minersPage(`/${slug}/`, `${name} · Miners · Bitview`, description, `# ${name}\n\n${description}\n\n[Every miner](${ORIGIN}/miners/)\n`);
  }),
]));
const MINERS_INFO = join(SITE, "miners", "page-info.json.gz");
if (!existsSync(MINERS_INFO) || gunzipSync(readFileSync(MINERS_INFO)).toString("utf8") !== minersInfo) {
  if (check) problems.push("miners/page-info.json.gz isn't Miners' head and pools now: run bun scripts/home.mjs");
  else (writeFileSync(MINERS_INFO, gzipSync(minersInfo, { level: 9 })), console.log(`miners/page-info.json.gz written: ${pools.length} pools`));
}

// ── The ranking pages' stored rankings (bottoms/ranking.json, midlines/ranking.json): shown at once while the page
// ranks today's data, and where its reads start. Each page's worker run here on SERVER's data to its last complete day,
// so it's of the release being made. Written when it changed (its day aside); checked by running it again on the data to
// the stored day, so what the chain did since fails nothing, and only a change a reader would see does (the code's
// rules, the server's lines or their values). ──

/** Each ranking page: its folder, how a reader tells two of its rankings apart, and what stops a release on a ranking's numbers (Midlines': a fact its words no longer hold, as telling it throws, and a description that doesn't name the method's days). */
const RANKED = [
  { page: "bottoms", told: bottomsTold, wrong: () => "" },
  { page: "midlines", told: midlinesTold, wrong: (/** @type {any} */ b) => (midlinesTold(b), described(readFileSync(join(SITE, "midlines", "index.html"), "utf8"))) },
];
/**
 * A fraction to 6 significant digits, never onto a half a coarser rounding reads: digits ending in 5 (then zeros) step
 * one unit toward the value, as 16.01499… stored as 16.0150 would print as 16.02%.
 */
const sixDigits = (/** @type {number} */ x) => {
  const r = Number(x.toPrecision(6));
  if (r === x || !/5$/.test(r.toExponential(5).split("e")[0].replace(".", "").replace(/0+$/, ""))) return r;
  return Number((r + Math.sign(x - r) * 10 ** (Math.floor(Math.log10(Math.abs(r))) - 5)).toPrecision(6));
};
/**
 * A ranking as stored: its fractions to 6 significant digits, its whole numbers as they are (it's on the path to the
 * page's first line: Midlines' gzipped 18.6 -> 9.6 kB, Bottoms' 22.0 -> 15.3); whole if that reads otherwise to `told`,
 * as a number printed through a sum, like Midlines' Score (e^x - 1 of its stored log), can past sixDigits' rule.
 */
const stored = (/** @type {any} */ board, /** @type {(board: any) => string} */ told, /** @type {string} */ page) => {
  const it = JSON.parse(JSON.stringify(board, (_, v) => (typeof v === "number" && !Number.isInteger(v) ? sixDigits(v) : v)));
  if (told(it) === told(board)) return it;
  console.log(`${page}/ranking.json stored whole: to 6 digits a printed number would read otherwise`);
  return board;
};
/** A page's worker run here on SERVER's data up to day `to`, until it's done: its last ranking of today's, as it'd be posted. */
async function ranked(/** @type {string} */ page, /** @type {number} */ to) {
  const real = globalThis.fetch;
  // (The worker asks its own origin, here SERVER, and its own files as a server would answer them, but for the ranking
  // stored with the page: without it, the worker makes the ranking whole from the data, never carried on from the one
  // being checked or replaced. Series are cut at `to`, by week to the last week over by then, so a later run on the same
  // day's data makes the same.)
  const own = (/** @type {URL} */ url) => (!url.pathname.endsWith("/ranking.json") && existsSync(fileURLToPath(url)) ? new Response(Bun.file(fileURLToPath(url))) : new Response(null, { status: 404 }));
  const cut = (/** @type {string} */ path) => {
    const url = new URL(path, SERVER);
    const end = url.searchParams.get("index") === "day1" ? to + 1 : url.searchParams.get("index") === "week1" ? weekOf(to + 1) : null;
    if (end !== null) url.searchParams.set("end", String(Math.min(end, Number(url.searchParams.get("end") ?? end))));
    return url.href;
  };
  globalThis.fetch = Object.assign((/** @type {any} */ url, /** @type {any} */ init) => (url instanceof URL && url.protocol === "file:" ? Promise.resolve(own(url)) : real(typeof url === "string" && url.startsWith("/") ? cut(url) : url, init)), real);
  /** @type {any} */ let last = null;
  // (Put back once the worker is done, for the next page's run; on a failure left in place, so the worker's other asks still run.)
  return new Promise((done, fail) => {
    /** @type {any} */ (globalThis).self = { postMessage: (/** @type {any} */ message) => {
      if (message.type === "ranked" && message.live) last = message;
      else if (message.type === "done") (globalThis.fetch = real), done(last);
      else if (message.type === "failed" || message.type === "missed") fail(new Error(message.why));
    } };
    import(join(SITE, page, "worker.js")).catch(fail);
  });
}
if (!pictures && !icons) {
  // (The server's last complete day, its last still running; or why it couldn't be read, listed for each page below
  // rather than ending the run, whose other checks don't need the server.)
  const complete = await fetch(`${SERVER}/api/series/price_close/day1?start=-1`, { signal: AbortSignal.timeout(10_000) })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((body) => body.start + body.data.length - 2, (/** @type {Error} */ error) => error);
  for (const { page, told, wrong } of RANKED) {
    const file = join(SITE, page, "ranking.json");
    try {
      if (complete instanceof Error || !Number.isInteger(complete)) throw new Error(`the server's last day couldn't be read: ${complete instanceof Error ? complete.message : "no day in its answer"}`);
      const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
      if (check && !old) throw new Error("it's missing");
      if (check && old.day > complete) throw new Error(`the server's data ends before its day (${old.day}, the server's last complete day ${complete})`);
      const { type, live, day, ...made } = await ranked(page, check ? old.day : complete), now = stored(made, told, page);
      const stop = wrong(now);
      if (stop) throw new Error(`${stop}: the release stops until it's decided`);
      if (check) {
        if (told(old) !== told(now)) problems.push(`${page}/ranking.json is stale: it reads other than the code makes it of ${SERVER}'s data to its day: run bun scripts/home.mjs ${SERVER}`);
      } else if (JSON.stringify(old && { ...old, day: undefined }) !== JSON.stringify({ day: undefined, ...now })) {
        writeFileSync(file, `${JSON.stringify({ day, ...now })}\n`), console.log(`${page}/ranking.json written`);
      }
    } catch (error) {
      problems.push(`${page}/ranking.json ${check ? "unchecked" : "not written"} (${SERVER}): ${/** @type {Error} */ (error).message}`);
    }
  }
  // ── The room Exposed's Who'd be first keeps before its data lands, its own words of SERVER's data (exposed-room.mjs).
  // Written when it changed; checked only that it can be made, as what the data did since fails nothing (the page grows
  // the room to its own data's once that lands). ──
  try {
    const was = readFileSync(ROOM_PAGE, "utf8"), now = await withRoom(was, SERVER);
    if (now !== was && !check) writeFileSync(ROOM_PAGE, now), console.log("exposed/index.html: Who'd be first's room written");
  } catch (error) {
    problems.push(`exposed/index.html: Who'd be first's room ${check ? "unchecked" : "not written"} (${SERVER}): ${/** @type {Error} */ (error).message}`);
  }
}

// ── Every app on it ──

// (An app: a folder of the repository's with a page, its name not starting with "_", an unlisted one's.)
const git = Bun.spawnSync(["git", "ls-files", "--cached", "--others", "--exclude-standard", "*/index.html"], { cwd: SITE });
if (git.exitCode !== 0) problems.push(`git ls-files failed (${new TextDecoder().decode(git.stderr).trim()}): the apps on the front page unchecked`);
// (Every page git knows or would take, new ones not yet committed included, but one deleted and not yet committed as such.)
const pages = new TextDecoder().decode(git.stdout).split("\n").filter((file) => file && existsSync(join(SITE, file)));

// ── Who sponsors Bitview (assets/sponsors/list.js) and who uses it (assets/used-by/list.js), written where each is
// shown: the README, the API page's line, for sponsors the support page's (each with a link to the sponsors page) and,
// for users, the project page's strip and the sponsors page's wall; each list checked against its folder's logos ──

{
  const ASSETS = join(SITE, "assets");
  /** @typedef {import("../website/assets/used-by/list.js").User} Entry */
  /**
   * A list's entries, each with its logo's ratio and its scale (1 unless set), what the writers size it by; or null,
   * and why said, if the list isn't its folder's logos (one may be used-by's, named `../used-by/name.svg`).
   * @param {string} folder
   * @param {Entry[]} entries
   * @param {string | false} short why they're too few for what's written, when they are
   */
  const sized = (folder, entries, short) => {
    const at = join(ASSETS, folder);
    const files = new Set(readdirSync(at).filter((file) => file !== "list.js" && !file.startsWith(".")));
    const listed = entries.flatMap(({ logo, dark }) => [logo, dark].filter((file) => file !== undefined));
    /** A logo's width over its height, from its file: a PNG's header, an SVG's viewBox; NaN for anything else. */
    const ratio = (/** @type {string} */ file) => {
      const bytes = readFileSync(join(at, file));
      if (file.endsWith(".png")) return bytes.readUInt32BE(0) === 0x89504e47 ? bytes.readUInt32BE(16) / bytes.readUInt32BE(20) : NaN;
      const box = bytes.toString().match(/viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/);
      return box ? Number(box[1]) / Number(box[2]) : NaN;
    };
    const wrong = [
      ...listed.filter((file, i) => listed.indexOf(file) !== i).map((file) => `${file} listed twice`),
      ...[...files.difference(new Set(listed))].map((file) => `${file} not listed`),
      ...[...new Set(listed)].filter((file) => !existsSync(join(at, file))).map((file) => `${file} listed but not there`),
      ...listed.filter((file) => !/^(\.\.\/used-by\/)?[a-z0-9-]+\.(png|svg)$/.test(file)).map((file) => `${file} isn't a plain name.png or name.svg`),
      ...(short ? [short] : []),
    ];
    /** @type {Map<string, number>} Each file's ratio, read once every file is there and named as it should be. */
    const ratios = new Map();
    if (!wrong.length) {
      for (const file of listed) ratios.set(file, ratio(file));
      for (const [file, r] of ratios) if (!(r > 0)) wrong.push(`${file} has no size to read (a PNG, or an SVG with a viewBox)`);
      for (const { logo, dark } of entries)
        if (logo && dark && Math.abs(Number(ratios.get(dark)) / Number(ratios.get(logo)) - 1) > 0.01) wrong.push(`${dark} isn't ${logo}'s shape`);
    }
    if (wrong.length) {
      problems.push(`assets/${folder}/list.js isn't the folder's logos: ${wrong.join("; ")}`);
      return null;
    }
    // (No ratio for a name alone: nothing is sized by it.)
    return entries.map(({ scale = 1, ...entry }) => ({ ...entry, scale, ratio: Number(ratios.get(entry.logo ?? "")) }));
  };
  // The README: each logo as published, its dark one in GitHub's dark mode, 22 px high at scale 1, about GitHub's
  // text (/dev's are 24 px beside its 17 px names), sized so nothing moves as they load, and centred on the line by
  // `absmiddle` (GitHub keeps `align`; "middle" sits on the baseline); a mark with its name beside it (a line may
  // still break between them: browsers allow a break beside any image, a no-break space included, and GitHub strips
  // the styles that could stop it).
  const readme = (/** @type {string} */ folder, /** @type {NonNullable<ReturnType<typeof sized>>} */ entries) =>
    entries.map(({ name, url, logo, dark, mark, scale, ratio }) => {
      if (!logo) return `<a href="${escape(url)}">${escape(name)}</a>`;
      const at = (/** @type {string} */ file) => posix.join("../website/assets", folder, file);
      const height = Math.round(22 * scale), width = Math.round(height * ratio);
      const img = `<img src="${at(logo)}" width="${width}" height="${height}" align="absmiddle" alt="${mark ? "" : escape(name)}" />`;
      const picture = dark ? `<picture><source media="(prefers-color-scheme: dark)" srcset="${at(dark)}" />${img}</picture>` : img;
      return `<a href="${escape(url)}">${picture}${mark ? ` ${escape(name)}` : ""}</a>`;
    }).join("&emsp;\n");
  /** Each block replaced whole between its markers, exactly one of each in its file.
   * @param {string} marker
   * @param {string} folder whose list it's written from
   * @param {[string, string][]} blocks each file and its block */
  const write = (marker, folder, blocks) => {
    for (const [at, block] of blocks) {
      const file = relative(REPO, at), was = readFileSync(at, "utf8");
      // (Each marker on a line of its own; the block indented as the opening one is.)
      const marked = new RegExp(`^( *)<!-- ${marker} -->\\n[\\s\\S]*?^ *<!-- \\/${marker} -->$`, "gm"), found = [...was.matchAll(marked)];
      if (found.length !== 1 || was.split(`<!-- ${marker} -->`).length !== 2) {
        problems.push(`${file}: needs exactly one "<!-- ${marker} -->" and one "<!-- /${marker} -->" after it, each on its own line`);
        continue;
      }
      const indent = found[0][1], lines = [`<!-- ${marker} -->`, ...block.trimEnd().split("\n"), `<!-- /${marker} -->`];
      const now = was.replace(marked, () => lines.map((line) => (line ? indent + line : line)).join("\n"));
      if (now === was) continue;
      if (check) problems.push(`${file}: its "${marker}" block isn't assets/${folder}/list.js now: run bun scripts/home.mjs`);
      else (writeFileSync(at, now), console.log(`${file}: "${marker}" written`));
    }
  };

  const { SPONSORS } = /** @type {typeof import("../website/assets/sponsors/list.js")} */ (await import(join(ASSETS, "sponsors", "list.js")));
  const sponsors = sized("sponsors", SPONSORS, !SPONSORS.length && "no sponsor, while the README, the API page and the support page say who sponsors");
  if (sponsors) {
    const links = sponsors.map(({ name, url }) => `<a href="${escape(url)}" rel="sponsored">${escape(name)}</a>`);
    const named = new Intl.ListFormat("en-GB").format(links);
    // (The sponsors page's address, for every place that asks for sponsors but the site's footer, which lists it by hand.)
    const ask = "Become a sponsor →", page = "/sponsors/";
    write("sponsors", "sponsors", [
      [join(REPO, "docs", "README.md"), `**Sponsored by**\n\n${readme("sponsors", sponsors)}\n\n[${ask}](${PROD}${page})\n`],
      [join(SITE, "api", "index.html"), `<template id="sponsors"><p class="sponsors"><span>Sponsored by ${named}</span><a href="${page}">${ask}</a></p></template>`],
      [join(SITE, "support", "index.html"), `<h2 id="sponsoring">Sponsoring</h2>\n<p>Bitview is sponsored by ${named}. <a href="${page}">${ask}</a></p>`],
    ]);
  }

  const { USERS, USED_BY } = /** @type {typeof import("../website/assets/used-by/list.js")} */ (await import(join(ASSETS, "used-by", "list.js")));
  const users = sized("used-by", USERS, USERS.length < 3 && "fewer than three users, while the API page's line names two and others");
  if (users) {
    // /dev: each logo's shape in the page's ink (a mask, so one file reads on light and dark), its width from its
    // ratio, so nothing moves as it loads; the list twice for the strip's seamless loop, the copy hidden from readers
    // and from Tab; beside the label, the drift's pause (a toggle the page's script shows).
    const strip = (/** @type {boolean} */ copy) =>
      users.map(({ name, url, logo, mark, scale, ratio }) => {
        const to = `<li><a href="${escape(url)}"`, tab = copy ? ` tabindex="-1"` : "";
        if (!logo) return `${to}${tab}>${escape(name)}</a></li>`;
        const style = `--logo: url(/assets/used-by/${logo}); --scale: ${scale}; aspect-ratio: ${+ratio.toFixed(3)}`;
        const label = mark ? "" : ` aria-label="${escape(name)}"`;
        return `${to}${label}${tab}><span class="logo" style="${style}"></span>${mark ? escape(name) : ""}</a></li>`;
      }).join("");
    const [a, b] = users.map((user) => escape(user.name));
    write("used by", "used-by", [
      [join(REPO, "docs", "README.md"), `**${USED_BY}**\n\n${readme("used-by", users)}\n`],
      [join(SITE, "dev", "index.html"), `<div class="used-by" id="used-by"><div class="head"><p class="label" id="used-by-label">${USED_BY}</p><button class="pause" type="button" aria-pressed="false" aria-label="Pause the logos" hidden></button></div><div class="strip"><div class="track" style="--users: ${users.length}"><ul aria-labelledby="used-by-label">${strip(false)}</ul><ul aria-hidden="true">${strip(true)}</ul></div></div></div>`],
      [join(SITE, "api", "index.html"), `<template id="used-by"><p class="used-by"><a href="/dev/">Used by ${a}, ${b} and others →</a></p></template>`],
      // The sponsors page's wall: every user in the page's ink, a mark beside its name at one height, a wordmark alone
      // at its scale, a name without a logo as text.
      [join(SITE, "sponsors", "index.html"), `<p class="users-h" id="users-h">${USED_BY}</p>\n<ul class="users" aria-labelledby="users-h">${users.map(({ name, url, logo, mark, scale, ratio }) => {
        const to = `<li><a href="${escape(url)}"`;
        if (!logo) return `${to}><span>${escape(name)}</span></a></li>`;
        const style = `--logo: url(/assets/used-by/${logo}); --scale: ${mark ? 1 : scale}; aspect-ratio: ${+ratio.toFixed(3)}`;
        return `${to}${mark ? "" : ` aria-label="${escape(name)}"`}><span class="mark" style="${style}"></span>${mark ? `<span>${escape(name)}</span>` : ""}</a></li>`;
      }).join("")}</ul>`],
    ]);
  }
}

// ── Every page, read once: the front page (or its --page draft), every app's page and the 404 (a write below keeps its text current) ──

/** Absolute path → text. */
const sources = new Map();
for (const at of new Set([resolve(PAGE), join(SITE, "index.html"), join(SITE, "404.html"), ...pages.map((file) => join(SITE, file))]))
  if (existsSync(at)) sources.set(at, at === resolve(PAGE) ? html : readFileSync(at, "utf8"));
/** Whether a path is in the website folder (not in a sibling that starts with its name). */
const inSite = (/** @type {string} */ at) => at === SITE || at.startsWith(SITE + "/");
const label = (/** @type {string} */ at) => (inSite(at) ? relative(SITE, at) : at);

// ── Every file a page preloads, there (a font or module renamed would leave the hint asking for nothing) ──

for (const [at, page] of sources) {
  for (const { rel, href } of tags(page, "link"))
    if ((rel === "preload" || rel === "modulepreload") && href?.startsWith("/") && !existsSync(join(SITE, href.split("?")[0]))) problems.push(`${label(at)}: preloads ${href}, no such file`);
}
// ── Every face a page declares, against scripts/fallback-fonts.json (page-blocks.mjs writes them into the pages' fallback fonts) ──

const sha256 = new Map();
for (const [at, page] of sources) {
  const faces = pageFaces(page);
  for (const { file, key, cover } of faces) {
    if (!existsSync(join(SITE, file))) { problems.push(`${label(at)}: loads /${file}, no such file`); continue; }
    if (!sha256.has(file)) sha256.set(file, new Bun.CryptoHasher("sha256").update(readFileSync(join(SITE, file))).digest("hex"));
    if (!FALLBACKS.faces[key]) problems.push(`${label(at)}: declares ${key}, not in scripts/fallback-fonts.json: ${REMAKE}`);
    else if (FALLBACKS.fonts[file].sha256 !== sha256.get(file)) problems.push(`${label(at)}: loads ${file}, changed since scripts/fallback-fonts.json: ${REMAKE}`);
    else if (cover === undefined && FALLBACKS.faces[key].bands.length) problems.push(`${label(at)}: loads ${file} among its family's files as scripts/fallback-fonts.json doesn't hold: ${REMAKE}`);
  }
  // (A family's fallback faces hold nothing until the page's stacks name them, after the family.)
  const named = withoutFallbacks(page);
  for (const { family, key } of faces)
    if (FALLBACKS.faces[key]?.bands.length && !named.includes(`"${family} Fallback"`) && !problems.at(-1)?.includes(`"${family} Fallback"`))
      problems.push(`${label(at)}: loads ${family} and names no "${family} Fallback" in its font stacks`);
}

for (const [at, was] of sources) {
  const { page: now, problems: stopped } = withBlocks(was, at);
  problems.push(...stopped.map((what) => `${label(at)}: ${what}`));
  if (now === was) continue;
  if (check) problems.push(`${label(at)}: its inline blocks (${BLOCK_NAMES.join(", ")}) are stale: run bun scripts/home.mjs`);
  else (writeFileSync(at, now), sources.set(at, now), at === resolve(PAGE) && (html = now), console.log(`${label(at)}: inline blocks written`));
}
// ── Each page's sections at addresses of their own, /<page>/<name>/ (page-blocks.mjs's sectionsOf): its page info
// (page-info.json.gz beside it), the head the server writes at each, from the page's own head and headings: the
// section's heading (or, written live, its name in words), the words after it, the page's card; and the page's moved.txt,
// every address it had, each opening one of its own for good, so a shared link never 404s ──

const LISTED = '<meta name="routes" content="listed" />';
/** Markup as words. @param {string} markup @param {string} where */
const wordsOf = (markup, where) => plain(markup.replace(/<[^>]*>/g, " "), where);
/** A description's length at most: a search result's. A first sentence that fits, else cut at a word. @param {string} text */
const short = (text) => {
  const sentence = /^.{20,200}?[.?!](?=\s|$)/.exec(text)?.[0];
  return sentence ?? (text.length <= 200 ? text : `${text.slice(0, 200).replace(/\s+\S*$/, "")}…`);
};
/** Each sectioned page's address → its sections' names and the old addresses its moved.txt sends on. @type {Map<string, { names: Set<string>, moved: Set<string>, page: string }>} */
const sectioned = new Map();
for (const [at, page] of sources) {
  if (!inSite(at) || !at.endsWith("/index.html")) continue;
  /** @type {ReturnType<typeof sectionsOf>} */
  let sections;
  // (A page whose sections can't be read is said where its place block is written.)
  try { sections = sectionsOf(page); } catch { continue; }
  const where = label(at), folder = dirname(at), base = pageAddress(at), infoFile = join(folder, "page-info.json.gz"), movedFile = join(folder, "moved.txt");
  const wrong = (/** @type {string} */ what) => problems.push(`${where}: ${what}`);
  // (A page that had sections keeps its tag and page info with none now: the addresses it had open on through its
  // moved.txt, which the server reads only beside page info. One that lost its tag with them, its page info left with
  // no routes tag beside it, would stop bitviewd at start; a page whose app makes its addresses (Studio's, Miners')
  // has page info of its own.)
  if (!sections.length && !page.includes(LISTED)) {
    if (existsSync(infoFile) && !/<meta name="routes"/.test(page)) wrong(`has page-info.json.gz, from sections it had, and no routes tag: its head declares ${LISTED} again, and this run names the addresses it had for its moved.txt`);
    continue;
  }
  if (!page.includes(LISTED)) { wrong(`has sections, or had them, each at an address of its own, so its head declares ${LISTED}`); continue; }
  const head = /<!-- page-info-head -->([\s\S]*?)<!-- \/page-info-head -->/.exec(page)?.[1];
  if (!head || !page.includes("<!-- page-info-body --><!-- /page-info-body -->")) { wrong("has sections, or had them, so its head's title, description, canonical and og: words sit in a page-info-head slot, and its body has an empty page-info-body slot"); continue; }
  // (Served at /<page>/<name>/ too, a URL relative to the page's address would name a file under the section's.)
  const relativeUrls = [
    ...page.matchAll(/\s(?:src|href|poster|action)\s*=\s*["']([^"'#?$][^"']*)["']/gi),
    // (JSDoc's import() names a type, never a file fetched.)
    ...page.replace(/<!--[\s\S]*?-->|\/\*\*[\s\S]*?\*\//g, "").matchAll(/(?:\bimport\s*\(|\bfrom|\bimport|\bfetch\s*\(|\bnew\s+(?:Shared)?Worker\s*\()\s*["'`](\.{1,2}\/[^"'`]*)["'`]/g),
  ].map(([, url]) => url).filter((url) => !/^(?:\/|[a-z][a-z\d+.-]*:)/i.test(url));
  if (sections.length && relativeUrls.length) wrong(`names files relative to its address, which a section's address moves: ${[...new Set(relativeUrls)].join(", ")} (write them from the site's root)`);
  for (const { name } of sections) if (existsSync(join(folder, name))) wrong(`a section named ${name}, as a file or folder beside the page is: its address would be the file's`);
  const title = wordsOf(/<title>([^<]*)<\/title>/.exec(head)?.[1] ?? "", where), description = wordsOf(tags(head, "meta").find((tag) => tag.name === "description")?.content ?? "", where);
  const card = tags(page, "meta").find((tag) => tag.property === "og:image")?.content, name = title.replace(/ · Bitview$/, "");
  if (!title || !description || !card) { wrong("has sections, and its head no title, description or og:image for theirs"); continue; }
  const entry = pageInfoEntry.bind(null, base);
  const heads = sections.map(({ name: section, heading, after }) => {
    // (A heading written live is a number of the day: the section's name in words stays true.)
    const said = /data-say/.test(heading) ? "" : wordsOf(heading, where), written = said || section[0].toUpperCase() + section.slice(1).replaceAll("-", " ");
    const words = [...after.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)].filter(([, inside, text]) => !/data-say/.test(inside + text)).map(([, , text]) => wordsOf(text, where)).find((text) => text.length >= 20);
    return { section, title: `${written} · ${title}`, description: words ? short(words) : description };
  });
  // (Each section's card is its page's until a page styles one per section: the page's own card shows the page's top.)
  const info = JSON.stringify(Object.fromEntries([
    entry("/", title, description, `# ${name}\n\n${description}\n\n${heads.map(({ section, title }) => `- [${title.replace(/ · Bitview$/, "")}](${ORIGIN}${base}${section}/)`).join("\n")}\n`),
    ...heads.map(({ section, title, description }) => entry(`/${section}/`, title, description, `# ${title.replace(/ · Bitview$/, "")}\n\n${description}\n\n[${name}](${ORIGIN}${base})\n`, card)),
  ]));
  const now = new Set(Object.keys(JSON.parse(info)));
  /** @type {ReturnType<typeof movedOf>} */
  let rows;
  try { rows = movedOf(at); } catch (error) { wrong(/** @type {Error} */ (error).message); continue; }
  sectioned.set(base, { names: new Set(sections.map(({ name }) => name)), moved: new Set(rows.map(([from]) => from)), page });
  // (To an address whole, never a point in it: the address would keep a hash, which the browser scrolls to on a reload.)
  for (const [from, to] of rows) if (now.has(from) || !now.has(to)) wrong(`moved.txt: ${from} → ${to}: an old address that's still one, or a new one that isn't`);
  // (Every address it had, from its page info as last written: one gone stops the run until moved.txt says where it opens now.)
  const had = existsSync(infoFile) ? Object.keys(JSON.parse(gunzipSync(readFileSync(infoFile)).toString("utf8"))) : [];
  const gone = had.filter((address) => !now.has(address) && !rows.some(([from]) => from === address));
  if (gone.length) { wrong(`addresses it had and has no more: ${gone.map((address) => `${base}${address.slice(1)}`).join(", ")}. Add a line to ${relative(SITE, movedFile)} for each, the old address and where it opens now, tab-separated (/old/\t/new/, or / for the page): a shared link never 404s`); continue; }
  if (!existsSync(infoFile) || gunzipSync(readFileSync(infoFile)).toString("utf8") !== info) {
    if (check) wrong("page-info.json.gz isn't its sections now: run bun scripts/home.mjs");
    else (writeFileSync(infoFile, gzipSync(info, { level: 9 })), console.log(`${where}: page-info.json.gz written, ${sections.length} sections`));
  }
}
// Every link on the site to a sectioned page's part names one: a section, an address it had (moved.txt), or, a hash, a
// point of the page.
for (const [at, page] of sources)
  for (const { href } of tags(page, "a")) {
    const [, path, hash] = /^(?:https:\/\/bitview\.space)?(\/[^?#]*\/)(?:\?[^#]*)?(?:#(.*))?$/.exec(href ?? "") ?? [];
    let base = path, name;
    if (!sectioned.has(base)) [, base, name] = /^(.*\/)([^/]+)\/$/.exec(path ?? "") ?? [];
    const target = sectioned.get(base);
    if (!target) continue;
    if (name && !target.names.has(name) && !target.moved.has(`/${name}/`)) problems.push(`${label(at)}: links ${href}, no section of ${base}`);
    if (hash && !target.names.has(hash) && !target.moved.has(`/${hash}/`) && !new RegExp(`\\sid="${hash}"`).test(target.page)) problems.push(`${label(at)}: links ${href}, nothing on ${base}`);
  }
const folders = pages.map((file) => file.split("/")[0]).filter((name) => !name.startsWith("_"));
const UNLISTED = ["/ledger/"];
for (const href of UNLISTED) if ([...apps, ...dev, ...footer].includes(href)) problems.push(`${href}: on the front page and in UNLISTED (take it out of UNLISTED)`);
for (const name of folders)
  if (![...apps, ...dev, ...footer, ...UNLISTED].includes(`/${name}/`))
    problems.push(`/${name}/: a page not on the front page (add it to APPS or DEV, link it in the footer, add it to UNLISTED, or name its folder _${name} to keep it off)`);

// ── The stars on GitHub ──

// (How many have starred the repository, as GitHub says now, written into every page's count, a link's
// <b class="stars-count">: pages never ask GitHub themselves, so nothing waits on it, moves as it answers or fails, and no
// node tells it who reads them. Two figures and a "+", rounded down, so a count stays true as more star it. When GitHub
// doesn't answer it's a problem the run reports and fails on, and no count is written, stale or empty; never checked,
// as it moves on its own.)
/** A count as two figures and a "+", rounded down: 176 "170+", 1,234 "1.2k+", 47,321 "47k+", 1,250,000 "1.2M+". */
const atLeast = (/** @type {number} */ n) => {
  const power = n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0, value = n / 1000 ** power;
  const step = 10 ** (Math.floor(Math.log10(Math.max(value, 1))) - 1);
  return `${+(Math.floor(value / step + 1e-9) * step).toFixed(1)}${["", "k", "M"][power]}+`;
};
if (!check) {
  const url = "https://api.github.com/repos/bitcoinresearchkit/mono";
  const stars = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    .then(async (res) => (res.ok ? (await res.json())?.stargazers_count : Promise.reject(new Error(`answered ${res.status}`))))
    .then((n) => (typeof n === "number" ? n : Promise.reject(new Error("answered without a stargazers_count"))))
    .catch((/** @type {Error} */ error) => (problems.push(`the stars on GitHub: ${url}: ${error.message}; no page's count written`), null));
  if (stars !== null) {
    const shown = atLeast(stars), count = `<b class="stars-count">${shown}</b>`, written = [];
    for (const [at, was] of sources) {
      const now = was.replace(/<b class="stars-count">[^<]*<\/b>/g, count);
      if (now !== was) (writeFileSync(at, now), sources.set(at, now), written.push(label(at)), at === resolve(PAGE) && (html = now));
    }
    console.log(`The stars on GitHub: ${stars}, written as ${shown}${written.length ? ` into ${written.join(", ")}` : ", as every page has it"}`);
  }
}

// ── Every app's icon ──

// (Bitview's cube (assets/favicon/app-icon.svg) at 512 px, at the root, where iOS and link previews ask for it, and the
// manifest names it; the MCP server's too, MCP_ICON. Made with --pictures or --icons.)
const MCP_ICON = join(REPO, "crates", "bitview_server", "mcp", "logo.png");
/** The touch icons at the root, Bitview's own icon: iOS asks for the precomposed one first, then the other, and link
 * previews for either. */
const TOUCH_ICONS = ["apple-touch-icon.png", "apple-touch-icon-precomposed.png"];

// ── Each page's head: its address, and how a link to it previews ──

/** Every page's share card's making (assets/cards/NAME.jpg, made with --pictures; with the brand, not in the page's
 * folder, which a server route can shadow, as /api/ is the API's), by its folder: each app's in website/assets/cards.json,
 * and every other page whose og:image names its folder's card (a blog post's, assets/cards/blog/SLUG.jpg), a plain crop
 * of it as it opens. bitviewd makes its cards on demand by the same (`pages` in bitview_website's cards.rs); card.js's
 * `finish` says what `own` and `draws` mean. */
const CARDS = {
  ...Object.fromEntries(readdirSync(SITE, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(`${posix.sep}index.html`))
    .map((file) => file.slice(0, -`${posix.sep}index.html`.length))
    .filter((name) => readFileSync(join(SITE, name, "index.html"), "utf8").includes(`<meta property="og:image" content="${ORIGIN}/assets/cards/${name}.jpg"`))
    .map((name) => [name, { url: `/${name}/` }])),
  ...RECIPE.pages,
};
// (Every page served, not just the rows' (an unlisted draft's folder starts with "_"): its canonical address and its
// preview's its own on bitview.space, wherever it's served from (a mini's own host, someone's own server: one page, not
// copies); its preview named, described and pictured, the picture its card, shown large. Studio's and the Explorer's
// address is each place's, set as it opens, so theirs isn't checked.)
for (const href of folders.map((name) => `/${name}/`)) {
  const file = join(SITE, href, "index.html");
  const page = readFileSync(file, "utf8"), head = page.slice(0, page.indexOf("</head>")), url = `${ORIGIN}${href}`;
  const meta = Object.fromEntries(tags(head, "meta").map((tag) => [tag.property ?? tag.name, tag.content]));
  const wrong = (/** @type {string} */ what) => problems.push(`${href}: ${what}`);
  if (href !== "/studio/" && href !== "/explorer/") {
    if (tags(head, "link").find((tag) => tag.rel === "canonical")?.href !== url) wrong(`its canonical link isn't ${url}`);
    if (meta["og:url"] !== url) wrong(`its og:url isn't ${url}`);
  }
  for (const key of ["og:type", "og:site_name", "og:title", "og:description", "og:image:alt"]) if (!meta[key]) wrong(`no ${key}`);
  if (meta["twitter:card"] !== "summary_large_image") wrong("its twitter:card isn't summary_large_image");
  if (meta.robots?.includes("noindex")) wrong("a noindex robots meta on a listed page (a preview's: take it out)");
  if (meta["og:image:width"] !== `${RECIPE.width}` || meta["og:image:height"] !== `${RECIPE.height}` || meta["og:image:type"] !== "image/jpeg") wrong(`its og:image isn't said a ${RECIPE.width}×${RECIPE.height} JPEG`);
  const image = meta["og:image"]?.startsWith(`${ORIGIN}/`) ? join(SITE, meta["og:image"].slice(ORIGIN.length)) : null;
  const name = href.slice(1, -1);
  if (!(name in CARDS)) wrong("no card's making in CARDS");
  else if ("own" in CARDS[name] && !readdirSync(join(SITE, name)).some((file) => /\.(?:html|css)$/.test(file) && readFileSync(join(SITE, name, file), "utf8").includes("--card: own;")))
    wrong("its card is its own in CARDS, but no file of its says --card: own; under [data-card]");
  else if (image !== join(SITE, "assets", "cards", `${name}.jpg`)) wrong(`its og:image isn't its card, ${ORIGIN}/assets/cards/${name}.jpg`);
}

// ── `--card` is card mode's flag alone: a page colour of that name is taken over in its card (docs/share-cards.md) ──

for (const file of new Bun.Glob("**/*.{html,css,js}").scanSync(SITE)) {
  const text = readFileSync(join(SITE, file), "utf8");
  for (const [use] of text.matchAll(/--card:(?!\s*own\b)[^;}"\n]*|var\(--card\s*[,)]/g))
    problems.push(`${file}: ${use.trim()} uses --card, card mode's flag; give the page's own value another name (--surface)`);
}

// ── Every way into Studio a page has (this one's, and every other app's), in Studio's sitemap ──

const sitemap = new Set([...readFileSync(join(SITE, "studio", "sitemap.xml"), "utf8").matchAll(/<loc>[^<]*\/studio\/presets\/([^<]*)<\/loc>/g)].map(([, path]) => path));
const topics = [...html.matchAll(/\["([a-z0-9-]+)", "[^"]+", "#[0-9a-f]{6}"(?:, "([a-z0-9_]+)")?\]/g)];
// (Each address whole, to its quote, space, a sentence's comma or semicolon, or the view after its "#": a chart renamed by a
// suffix isn't taken for its former self; one made in the page from a template, as the topics' are, read from TOPICS
// instead.)
const studioPaths = [...new Set([
  ...[...sources.values()].flatMap((page) => [...page.matchAll(/\/studio\/presets\/([^"'`\s<>),;#]*)/g)].map(([, path]) => path)).filter((path) => !path.includes("${")),
  ...topics.map(([, slug]) => `${slug}/`),
])];
if (!topics.length) problems.push("No TOPICS rows found: the page changed? (this script reads them)");
for (const path of studioPaths) if (!sitemap.has(path)) problems.push(`/studio/presets/${path}: not in Studio's sitemap, exactly (a chart or section renamed?)`);

// ── The pool logos every page draws from (assets/pools/logos.js, written by crates/bitview_primitives/pools.sh), the folder's ──

{
  const { LOGOS, LIGHT } = await import(join(SITE, "assets", "pools", "logos.js"));
  const files = new Set(readdirSync(join(SITE, "assets", "pools")).filter((file) => file.endsWith(".svg")));
  const listed = new Set([...[...LOGOS].map((slug) => `${slug}.svg`), ...[...LIGHT].map((slug) => `${slug}.light.svg`)]);
  if (files.symmetricDifference(listed).size) problems.push("assets/pools/logos.js isn't the folder's logos: run crates/bitview_primitives/pools.sh");
}

// ── The sponsors page's data (website/sponsors/data.js) against the two lists, which its script takes on trust ──

{
  const { SPONSORS } = /** @type {typeof import("../website/assets/sponsors/list.js")} */ (await import(join(SITE, "assets", "sponsors", "list.js")));
  const { USERS } = /** @type {typeof import("../website/assets/used-by/list.js")} */ (await import(join(SITE, "assets", "used-by", "list.js")));
  const { END, GOAL, SUPPORT, TODAY, VOICES } = /** @type {typeof import("../website/sponsors/data.js")} */ (await import(join(SITE, "sponsors", "data.js")));
  const at = "website/sponsors/data.js", first = SUPPORT.find((s) => s.kind === "sponsor"), grantEnd = SUPPORT.findLast((s) => s.kind === "grant")?.to;
  if (!SPONSORS.find((s) => s.name === first?.who)?.logo) problems.push(`${at}: the first sponsor, ${first?.who}, isn't in assets/sponsors/list.js with a logo`);
  for (const s of SUPPORT) if (s.part && !GOAL.some((p) => p.name === s.part)) problems.push(`${at}: ${s.who} gives to ${s.part}, not a part of GOAL`);
  // (A voice's mark is its user's on the page's wall, which draws one for a user with a logo.)
  for (const v of VOICES) if (v.user && !USERS.find((u) => u.name === v.user)?.logo) problems.push(`${at}: the voice of ${v.who} names ${v.user}, not in assets/used-by/list.js with a logo`);
  // (The page sets this month before the month after the last grant, and the funding chart runs to END past both.)
  if (!grantEnd || TODAY > grantEnd || grantEnd >= END) problems.push(`${at}: this month, ${TODAY}, must be at most the last grant's end, ${grantEnd}, and that before END, ${END}`);
}

// ── Every series it draws, on the server ──

const ids = new Set([
  ...[...html.matchAll(/series: \[([^\]]*)\]/g)].flatMap(([, list]) => [...list.matchAll(/"([a-z0-9_]+)"/g)].map(([, id]) => id)),
  ...topics.flatMap(([, , id]) => (id ? [id] : [])),
  ...[...html.matchAll(/series=([a-z0-9_,]+)/g)].flatMap(([, list]) => list.split(",")),
]);
if (!ids.size) problems.push("No series found: the page changed? (this script reads its CHARTS, TOPICS and series= reads)");
const answers = await Promise.all([...ids].map((id) => fetch(`${SERVER}/api/series/${id}/month1?start=-1`, { signal: AbortSignal.timeout(10_000) }).then((r) => [id, r.status], () => [id, 0])));
if (answers.every(([, status]) => status === 0)) problems.push(`${SERVER} isn't answering: series unchecked (is it running?)`);
else for (const [id, status] of answers) if (status !== 200) problems.push(`series ${id}: the server answers ${status} (renamed?)`);

// ── Its pictures, made again from the apps ──

/** Each format's quality, Chromium's own encoders: the lowest that shows no loss at twice the density of a phone, in the
 * hardest pictures (Studio's gradients mottle at 30, Oracle's dark cells go muddy at 50 in a JPEG and 60 in a WebP). The
 * share cards stay JPEG (links to them are read by X, which takes no WebP); the pictures our own pages show are WebP. */
const QUALITY = { jpeg: RECIPE.quality, webp: 70 };

/** What a tile crops and covers, read from website/index.html's own tile CSS (measured by `tileGeometry`), and the two rules here that
 * aren't: the about sheet shows a cover at 16:9 (its `.shot`), so a 16:10 cover loses 5% of its height at each end; and a kept part's left
 * edge lies within `ALIGN` pt of the name's (it may not drift right of it any more than left). */
const ABOUT_ASPECT = 16 / 9, ALIGN = 2;

/** Each picture's making: its app's address (its screen's size, if not 1440×900), what's hidden ("text": a canvas's words, "scene":
 * everything but its canvas, and its tags), what's kept (`keep`: selectors for the page's own parts the picture shows, every other
 * element out of the layout, so a post's words, nav and rule never sit under a tile's name; each must match; the page is padded
 * above them to centre them between the about sheet's crop and the top of the tile's name, and the run fails if they don't fit
 * there or leave the sides a tile crops and the tile's name's side room), its screen's safe area left and right (`inset: true`: that
 * room, for a page that runs edge to edge, so its parts' left edge lines up with the name's at the narrowest tile), and where its
 * cover and its banner are cut, in its screen's points: [x, y, width, height] (a `keep` recipe has a cover only). A cover 960×600
 * and 720 wide (@720, the apps' grid's, from phones to a 1440 desk at 2×); a banner 1,900 wide and 2,880 (@2x).
 * @typedef {{ url: string, screen?: number[], hide?: "text" | "scene", keep?: string[], inset?: boolean, cover: number[], banner?: number[] }} Recipe */
/** @type {Record<string, Recipe>} */
const PICTURES = {
  studio: { url: "/studio/presets/holders/age-bands/compare/realized-cap-share", screen: [2600, 1150], cover: [682, 70, 1488, 930], banner: [270, 70, 1900, 930] },
  oracle: { url: "/oracle/", cover: [0, 228, 928, 580], banner: [0, 244, 1440, 628] },
  rate: { url: "/rate/", cover: [312, 196, 816, 510] },
  explorer: { url: "/explorer/", cover: [8, 60, 1344, 840] },
  globe: { url: "/globe/", hide: "text", cover: [166, 44, 720, 450], banner: [43, 64, 966, 450] },
  trail: { url: "/trail/", hide: "scene", cover: [230, 130, 960, 600], banner: [60, 80, 1360, 640] },
  stack: { url: "/stack/", cover: [192, 336, 640, 400], banner: [192, 341, 648, 300] },
  pendulum: { url: "/pendulum/", cover: [130, 60, 1088, 680] },
  bedrock: { url: "/bedrock/", cover: [660, 110, 768, 480] },
  bottoms: { url: "/bottoms/", cover: [44, 186, 992, 620] },
  midlines: { url: "/midlines/", screen: [736, 900], cover: [0, 192, 672, 420] },
  growth: { url: "/growth/", cover: [528, 190, 912, 570] },
  never: { url: "/never/", cover: [360, 366, 816, 510] },
  calendar: { url: "/calendar/", cover: [105, 100, 384, 240], banner: [105, 100, 863, 400] },
  miners: { url: "/miners/", cover: [68, 44, 960, 600] },
  exposed: { url: "/exposed/", cover: [142, 0, 1070, 669] },
  // The newest post's chart (the pane's layer; the stream opens on a month's divider), on the page's own narrow layout (under 900 px: its chart 190 pt tall).
  blog: { url: "/blog/", screen: [800, 900], inset: true, keep: [".stream > .month:first-child + .lead .plot > canvas[data-layer=pane]"], cover: [0, 0, 800, 500] },
};
if (onlyAt >= 0 && !(ONLY && (ONLY === "bitview" || Object.hasOwn(PICTURES, ONLY) || Object.hasOwn(CARDS, ONLY)))) throw new Error(`--only ${ONLY ?? ""}: not an app (${[...new Set(["bitview", ...Object.keys(PICTURES), ...Object.keys(CARDS)])].join(", ")})`);
const featured = [...(/const FEATURED = \[([^\]]*)\]/.exec(html)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map(([, id]) => id);
const appIds = [...(/const APPS = [^\[]*\[([\s\S]*?)\n      \]/.exec(html)?.[1] ?? "").matchAll(/id: "([a-z]+)"/g)].map(([, id]) => id);
for (const id of appIds) if (!(id in PICTURES)) problems.push(`${id}: no cover's making in PICTURES`);
for (const id of featured) if (!PICTURES[id]?.banner) problems.push(`${id}: featured, but no banner's making in PICTURES`);

// ── The first title, in the page itself: FEATURED's first, as its own page names it and as APPS says it ──

const first = featured[0], entry = new RegExp(`\\{ id: "${first}", kind: "([^"]*)", line: "([^"]*)", href: "([^"]*)"`).exec(html);
const shown = {
  name: plain(/id="bb-title"[^>]*>([^<]*)</.exec(html)?.[1] ?? "", "the billboard"),
  kind: /id="bb-kind">([^<]*)</.exec(html)?.[1],
  line: /id="bb-blurb">([^<]*)</.exec(html)?.[1],
  href: /id="bb-open" href="([^"]*)"/.exec(html)?.[1],
  picture: /<div class="art"[^>]*><img[^>]* src="\/assets\/home\/banners\/([a-z]+)\.webp"/.exec(html)?.[1],
};
if (!entry) problems.push(`FEATURED's first, ${first}: not in APPS as this script reads it`);
else {
  const want = { name: from[entry[3]]?.name, kind: entry[1], line: entry[2], href: entry[3], picture: first };
  for (const [key, value] of Object.entries(want)) if (shown[/** @type {keyof typeof shown} */ (key)] !== value) problems.push(`The billboard's first title in the page: its ${key} is ${JSON.stringify(shown[/** @type {keyof typeof shown} */ (key)])}, not ${JSON.stringify(value)} (${first}'s)`);
}

/** The share card's page: the app's banner full bleed, darkened left, where Bitview's mark, name and line sit. */
const SHARE_CARD = (/** @type {string} */ id) => `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Inter; src: url("/assets/fonts/InterVariable.woff2") format("woff2"); font-weight: 100 900; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #0d0c0b; }
  body { position: relative; font-family: Inter, sans-serif; color: #f6f3ee; -webkit-font-smoothing: antialiased; }
  img.art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 70% 0; }
  .shade { position: absolute; inset: 0; background: linear-gradient(to right, #0d0c0b 0, rgb(13 12 11 / 0.92) 34%, rgb(13 12 11 / 0.35) 62%, transparent 82%), linear-gradient(to top, rgb(13 12 11 / 0.7), transparent 40%); }
  .words { position: absolute; left: 72px; bottom: 76px; width: 560px; }
  .brand { display: flex; align-items: center; gap: 22px; font-size: 76px; font-weight: 750; letter-spacing: -0.04em; }
  .brand img { width: 68px; height: 79px; }
  p { margin: 22px 0 0; color: #d6cfc4; font-size: 28px; line-height: 1.35; letter-spacing: -0.01em; }
</style><img class="art" src="/assets/home/banners/${id}@2x.webp"><div class="shade"></div>
<div class="words"><div class="brand"><img src="/assets/logo/logo.svg">Bitview</div><p>Bitcoin's chain, read and measured: live apps, thousands of charts, and every series as data.</p></div>`;

// ── Its share card, named in its head ──

if (!/<meta property="og:image" content="https:\/\/bitview\.space\/assets\/home\/og\.jpg"/.test(html)) problems.push("The page's og:image isn't its share card, /assets/home/og.jpg");
if (!existsSync(join(SITE, "assets", "home", "og.jpg"))) problems.push("No share card, assets/home/og.jpg: run with --pictures");

if (pictures || icons) await makePictures();
// (Bitview's icon, the favicon, and every card, once any were made.)
for (const file of ["favicon.ico", ...TOUCH_ICONS]) if (!existsSync(join(SITE, file))) problems.push(`No ${file}: run with --icons`);
for (const name of Object.keys(CARDS)) if (!existsSync(join(SITE, "assets", "cards", `${name}.jpg`))) problems.push(`${name}: no card, assets/cards/${name}.jpg: run with --pictures --only ${name}`);

if (problems.length) {
  console.error(`${problems.length} to see to:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`In step: ${apps.length} apps and ${dev.length} developers' pages, ${studioPaths.length} ways into Studio, ${ids.size} series.`);

/** This checkout's website on a free port, the way bitviewd serves it (a folder's index.html; an app's own address with no
 * file, as /studio/presets/…, its nearest folder's page), and every other path (the API, /version) from DATA, prod unless
 * --data says. Pictures are this checkout's pages with the data readers see; SERVER's own node may be behind or at another
 * tip, and its numbers would be in every card. A worker's fetches are relative, so only an origin of its own can send them
 * there. An API answer that fails is said, the first of each page asking (it would be pictured failing). `own`: pages made
 * here (an icon, the share card), each at its path, on the site's origin for its files. */
function serveSite(/** @type {Map<string, string>} */ own) {
  /** The pages already said to be asking what fails. @type {Set<string>} */
  const failing = new Set();
  return Bun.serve({ port: 0, idleTimeout: 120, async fetch(req) {
    const { pathname, search } = new URL(req.url), path = decodeURIComponent(pathname);
    const made = own.get(path);
    if (made !== undefined) return new Response(made, { headers: { "content-type": "text/html; charset=utf-8" } });
    let file = resolve(SITE, "." + path);
    if (inSite(file) && !existsSync(file) && !path.startsWith("/api/") && !/\.[a-z0-9]+$/i.test(path))
      for (let dir = dirname(file); dir.startsWith(SITE + "/"); dir = dirname(dir)) if (existsSync(join(dir, "index.html"))) { file = dir; break; }
    if (inSite(file) && existsSync(file)) {
      if (statSync(file).isDirectory()) file = join(file, "index.html");
      if (existsSync(file)) return new Response(Bun.file(file));
    }
    const r = await fetch(DATA + pathname + search).catch((error) => new Response(error.message, { status: 502 }));
    const by = req.headers.get("referer")?.replace(/^https?:\/\/[^/]+/, "") ?? "?";
    if (!r.ok && pathname.startsWith("/api/") && !failing.has(by)) failing.add(by), problems.push(`${DATA} answers ${r.status} for ${pathname}${search}, asked by ${by}: its picture would show the page failing`);
    // (fetch hands the body decoded: its encoding and length go with it. A server's own address goes too: the pages'
    // client would go there from then on, past this proxy, its --data and its check.)
    const headers = new Headers(r.headers);
    headers.delete("content-encoding"), headers.delete("content-length"), headers.delete("bitview-origin");
    return new Response(r.body, { status: r.status, headers });
  } });
}

/** What a tile of the app `id` takes from and covers of a cover `[width, height]` points, as website/index.html lays it out from 360 px (the
 * narrowest a phone's) to a 1440 desk, in the page itself: `side`, the most, at any one tile width, that it takes from the cover's left
 * (what its fit crops, and the room its name keeps from its edge: cover points), and `nameTop`, the highest its name's top is, as a part
 * of the tile's height. */
async function tileGeometry(/** @type {string} */ port, /** @type {string} */ origin, /** @type {string} */ id, /** @type {number[]} */ [coverW, coverH]) {
  const home = await screen(port, `${origin}/`, [1440, 900], 1);
  try {
    let side = 0, nameTop = Infinity;
    for (let width = 360; width <= 1440; width += 6) {
      await home.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const read = await home.send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const tile = document.querySelector('a.tile[data-open="${id}"]'), name = tile?.querySelector(".name");
        if (!name) return done(null);
        const t = tile.getBoundingClientRect(), n = name.getBoundingClientRect();
        done([t.width, t.height, n.left - t.left, (n.top - t.top) / t.height]);
      })))` });
      if (!read.result.value) throw new Error(`no tile named ${id} at ${width} px`);
      const [tileW, tileH, room, top] = read.result.value, scale = Math.max(tileW / coverW, tileH / coverH);
      side = Math.max(side, (coverW - tileW / scale) / 2 + room / scale), nameTop = Math.min(nameTop, top);
    }
    return { side, nameTop };
  } finally {
    await home.close();
  }
}

/** The pictures: a Chromium, headless, each app's screen as a dark one with less motion, each picture cut from it at the
 * density its size needs. */
async function makePictures() {
  const binary = process.env.CHROMIUM ?? ["/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync);
  if (!binary) return void problems.push("No Chromium for --pictures or --icons: set CHROMIUM to one");
  // (Bitview's icon at 512 px, the favicon at 16, 32 and 48, clear around it, and the share card: pages of their own.)
  const icon = readFileSync(join(SITE, "assets", "favicon", "app-icon.svg"), "utf8").replace("<svg", '<svg width="512" height="512"');
  const favicon = readFileSync(join(SITE, "assets", "favicon", "favicon.svg"), "utf8"), sizes = [16, 32, 48];
  const own = new Map([
    ["/_pictures/icon.html", `<!doctype html><style>body { margin: 0 } svg { display: block }</style>${icon}`],
    ...sizes.map((size) => [`/_pictures/favicon-${size}.html`, `<!doctype html><style>html, body { margin: 0; background: transparent } svg { display: block }</style>${favicon.replace("<svg", `<svg width="${size}" height="${size}"`)}`]),
    ["/_pictures/share-card.html", SHARE_CARD(featured[0])],
  ]);
  const site = serveSite(/** @type {Map<string, string>} */ (own)), origin = String(site.url).replace(/\/$/, "");
  const profile = mkdtempSync(join(tmpdir(), "home-pictures-"));
  /** @type {ReturnType<typeof Bun.spawn> | null} */
  let browser = null;
  try {
    browser = Bun.spawn([binary, "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "about:blank"], { stderr: "ignore", stdout: "ignore" });
    let port = "";
    for (let tries = 0; !port && tries < 100; tries++) {
      await Bun.sleep(100);
      if (existsSync(join(profile, "DevToolsActivePort"))) port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    }
    if (!port) return void problems.push("The Chromium for --pictures didn't start");
    const out = join(SITE, "assets", "home");
    for (const [id, recipe] of Object.entries(pictures ? PICTURES : {})) {
      if (ONLY && id !== ONLY) continue;
      const wanted = /** @type {[string, number[], number][]} */ ([
        ...(appIds.includes(id) ? [[`covers/${id}.webp`, recipe.cover, 960], [`covers/${id}@720.webp`, recipe.cover, 720]] : []),
        ...(featured.includes(id) && "banner" in recipe ? [[`banners/${id}.webp`, recipe.banner, 1900], [`banners/${id}@2x.webp`, recipe.banner, 2880]] : []),
      ]);
      if (!wanted.length) continue;
      // (One screen at the density the largest cut needs.)
      const density = Math.max(...wanted.map(([, box, width]) => Math.ceil((width / box[2]) * 10) / 10), 1);
      // (A kept page: what its tiles crop from the cover's sides and cover with the name, as their CSS has them, for its safe area and its bounds.)
      const tile = recipe.keep ? await tileGeometry(port, origin, id, recipe.cover.slice(2)).catch((error) => (problems.push(`${id}'s tiles: ${error.message}`), null)) : null;
      if (recipe.keep && !tile) continue;
      // (An app that fails: said, its pictures kept as they were, the others made.)
      const tab = await screen(port, `${origin}${recipe.url}`, recipe.screen ?? [1440, 900], density, { hide: recipe.hide, keep: recipe.keep, inset: recipe.inset && tile ? Math.ceil(tile.side) : 0 }).catch((error) => (problems.push(`${id}'s pictures: ${error.message}`), null));
      if (!tab) continue;
      try {
        if (tile) {
          if (!tab.kept) throw new Error(`${id}'s keep named nothing it could measure`);
          const [x, y, w, h] = recipe.cover, measure = () => inDrawn(tab.send, `(${rectOf})(${JSON.stringify(recipe.keep)})`);
          // (The safe area widened by what hangs out of the page's column, so the parts' edge, not the column's, meets the name's.)
          await safeArea(tab.send, Math.ceil(tile.side + Math.max(0, tab.kept.column - tab.kept.left)));
          let kept = await measure();
          // (What's kept sits centred between the about sheet's crop at the top and the tile's name at the bottom, the page padded above it: a
          // page's top is as far up as a cut can go. Then measured again: what's checked is the page as it is shot.)
          const band = [y + (h - w / ABOUT_ASPECT) / 2, y + h * tile.nameTop];
          const pad = Math.max(0, Math.round(band[0] + (band[1] - band[0] - (kept.bottom - kept.top)) / 2 - kept.top));
          await inDrawn(tab.send, `void (document.documentElement.style.paddingTop = "${pad}px")`);
          kept = await measure();
          const { left, top, right, bottom } = kept, sides = [x + tile.side, x + w - tile.side];
          if (left < sides[0] || left > sides[0] + ALIGN || right > sides[1] || top < band[0] || bottom > band[1])
            throw new Error(`${id}'s kept parts (x ${Math.round(left)}–${Math.round(right)}, y ${Math.round(top)}–${Math.round(bottom)}) leave their room on the cover (left edge x ${sides[0].toFixed(1)}–${(sides[0] + ALIGN).toFixed(1)}, the tile's name's edge and a crop's; right edge by x ${sides[1].toFixed(1)}; y ${Math.round(band[0])}–${Math.round(band[1])}: the about sheet's crop at the top, the tile's name at the bottom): the page changed?`);
        }
        for (const [file, [x, y, w, h], width] of wanted) {
          const shot = await tab.send("Page.captureScreenshot", { format: "webp", quality: QUALITY.webp, clip: { x, y, width: w, height: h, scale: width / (w * density) } });
          writeFileSync(join(out, file), Buffer.from(shot.data, "base64"));
          console.log(`made ${file}`);
        }
      } catch (error) {
        problems.push(`${id}'s pictures: ${/** @type {Error} */ (error).message}`);
      } finally {
        await tab.close();
      }
    }
    // (Bitview's icon, at 512 px: a home screen's 180, a manifest's 512.)
    if (!ONLY || ONLY === "bitview") {
      const tab = await screen(port, `${origin}/_pictures/icon.html`, [512, 512], 1);
      try {
        const shot = await tab.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 512, height: 512, scale: 1 } });
        for (const file of [MCP_ICON, ...TOUCH_ICONS.map((icon) => join(SITE, icon))]) writeFileSync(file, Buffer.from(shot.data, "base64"));
        console.log(`made the MCP server's logo.png, ${TOUCH_ICONS.join(" and ")}`);
      } finally {
        await tab.close();
      }
    }
    // (The favicon at /favicon.ico, for what asks there rather than reading a page's: each size a PNG in one ICO.)
    if (!ONLY || ONLY === "bitview") {
      const pngs = [];
      for (const size of sizes) {
        const tab = await screen(port, `${origin}/_pictures/favicon-${size}.html`, [64, 64], 1);
        try {
          await tab.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
          pngs.push(Buffer.from((await tab.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: size, height: size, scale: 1 } })).data, "base64"));
        } finally {
          await tab.close();
        }
      }
      writeFileSync(join(SITE, "favicon.ico"), ico(sizes, pngs));
      console.log("made favicon.ico");
    }
    // (Every page's share card: its own screen, as it opens, finished by card.js as bitviewd's are. One that isn't made keeps its
    // old picture, and is said by name: its reason a problem, the run failing, the cards after it still made.)
    const shot = Object.entries(pictures ? CARDS : {}).filter(([name]) => !ONLY || name === ONLY), missed = [], started = performance.now();
    for (const [name, recipe] of shot) {
      try {
        // (Made all the same, to be seen: the run fails.)
        for (const word of await makeCard(port, origin, name, recipe)) problems.push(`${name}'s card: ${word}`);
        console.log(`made cards/${name}.jpg`);
      } catch (error) {
        missed.push(name);
        problems.push(`${name}'s card: ${/** @type {Error} */ (error).message}`);
      }
    }
    if (shot.length) console.log(`cards: ${shot.length - missed.length} of ${shot.length} made in ${((performance.now() - started) / 1000).toFixed(1)} s${missed.length ? `; NOT made, their old picture kept: ${missed.join(", ")}` : ""}`);
    // (The share card: the billboard's first picture, Bitview's mark and name over it, set as the page is.)
    if (!pictures || (ONLY && ONLY !== featured[0])) return;
    const card = await screen(port, `${origin}/_pictures/share-card.html`, [1200, 630], 2);
    try {
      const shot = await card.send("Page.captureScreenshot", { format: "jpeg", quality: QUALITY.jpeg, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 0.5 } });
      writeFileSync(join(out, "og.jpg"), Buffer.from(shot.data, "base64"));
      console.log("made og.jpg");
    } finally {
      await card.close();
    }
  } catch (error) {
    problems.push(`--pictures: ${/** @type {Error} */ (error).message}`);
  } finally {
    browser?.kill();
    await browser?.exited;
    await site.stop(true);
    rmSync(profile, { recursive: true, force: true });
  }
}

/** One page's share card made and written (assets/cards/NAME.jpg): its own screen as it opens, finished by card.js as bitviewd's are.
 * Returns the words of it that break the card's rules (it is written all the same, to be seen). Throws why it isn't made. */
async function makeCard(/** @type {string} */ port, /** @type {string} */ origin, /** @type {string} */ name, /** @type {{ url: string, draws?: string, own?: boolean }} */ recipe) {
  const tab = await screen(port, `${origin}${recipe.url}`, [RECIPE.width, RECIPE.height], RECIPE.density, { card: true });
  try {
    // (Its name: its folder's head's title, before " · Bitview".)
    const head = readFileSync(join(SITE, name, "index.html"), "utf8");
    const title = /<title>([^<]*?)(?: · Bitview)?<\/title>/.exec(head)?.[1] ?? "";
    const read = await tab.send("Runtime.evaluate", { expression: `import("/assets/card.js").then((card) => card.finish(${JSON.stringify(recipe)}, ${JSON.stringify(title)}))`, awaitPromise: true, returnByValue: true });
    if (read.exceptionDetails) throw new Error(`its finish failed: ${thrownBy(read.exceptionDetails)}`);
    const { jpeg, own, broken = [] } = read.result.value;
    if (own === false) throw new Error("its page's card style isn't on (no --card: own under [data-card]), so it would be the plain crop: not made");
    if ("draws" in recipe && !String(jpeg).startsWith("data:image/jpeg;base64,")) throw new Error(`wasn't drawn: it isn't a JPEG (${String(jpeg).slice(0, 32)})`);
    const data = jpeg ? jpeg.slice(jpeg.indexOf(",") + 1) : (await tab.send("Page.captureScreenshot", { format: "jpeg", quality: RECIPE.quality, clip: { x: 0, y: 0, width: RECIPE.width, height: RECIPE.height, scale: 1 / RECIPE.density } })).data;
    const file = join(SITE, "assets", "cards", `${name}.jpg`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, "base64"));
    return broken;
  } finally {
    await tab.close();
  }
}

/** An ICO of PNGs, one a size (each square): its header, a directory entry each (256 px said as 0), then the PNGs. */
function ico(/** @type {number[]} */ sizes, /** @type {Buffer[]} */ pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach((png, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(sizes[i] % 256, at);
    head.writeUInt8(sizes[i] % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pngs]);
}

/** In a page: every element out of its layout (`display: none`) but those `selectors` name, what's in them and what they sit in (the
 * pseudo-elements of those: the page's own rules and rails, gone too), so what a cover shows is only what it keeps, and a page whose parts
 * change (a longer headline, a new post) can't put words where the cover's tile lays its name. Runs in the page. */
function keepOnly(/** @type {string[]} */ selectors) {
  const kept = selectors.flatMap((selector) => {
    const found = [...document.querySelectorAll(selector)];
    if (!found.length) throw new Error(`keep ${selector} matches nothing`);
    return found;
  });
  const around = new Set(kept.flatMap((element) => { const up = []; for (let a = element.parentElement; a; a = a.parentElement) up.push(a); return up; }));
  for (const element of document.body.querySelectorAll("*")) if (!around.has(element) && !kept.some((k) => k.contains(element))) /** @type {HTMLElement} */ (element).style.display = "none";
  for (const element of around) /** @type {HTMLElement} */ (element).dataset.coverFrame = "";
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[data-cover-frame]::before, [data-cover-frame]::after { content: none !important }" }));
}

/** In a page: the box round what `selectors` name, as the page is scrolled (its page's points), and `column`, the left of the content box
 * of the nearest element round them all (where they'd sit but for what hangs out of it). Runs in the page. */
function rectOf(/** @type {string[]} */ selectors) {
  const found = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
  const boxes = found.map((element) => element.getBoundingClientRect());
  let around = found[0].parentElement;
  while (around && !found.every((element) => around?.contains(element))) around = around.parentElement;
  if (!around) throw new Error("what's kept has no element round it");
  const style = getComputedStyle(around);
  return {
    left: Math.min(...boxes.map((b) => b.left)) + scrollX, top: Math.min(...boxes.map((b) => b.top)) + scrollY,
    right: Math.max(...boxes.map((b) => b.right)) + scrollX, bottom: Math.max(...boxes.map((b) => b.bottom)) + scrollY,
    column: around.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) + scrollX,
  };
}

/** `px` points of safe area, left and right, in the tab whose commands `send` is (a Chromium from 136 on). */
function safeArea(/** @type {(method: string, params?: object) => Promise<any>} */ send, /** @type {number} */ px) {
  return send("Emulation.setSafeAreaInsetsOverride", { insets: { left: px, right: px } }).catch((error) => { throw new Error(`${error.message} (a safe-area inset needs a Chromium 136 or newer)`); });
}

/** What `expression` gives in the tab whose commands `send` is, once its page is drawn again (a layout change redraws a canvas); a throw fails. */
async function inDrawn(/** @type {(method: string, params?: object) => Promise<any>} */ send, /** @type {string} */ expression) {
  const done = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `import("/assets/card.js").then((card) => card.drawn()).then(() => ${expression})` });
  if (done.exceptionDetails) throw new Error(thrownBy(done.exceptionDetails));
  return done.result.value;
}

/** What a page threw, as the inspector says it (`Runtime.exceptionThrown`, or a failed evaluate): its description, or the value thrown if it
 * wasn't an Error, and where. */
function thrownBy(/** @type {{ exception?: { description?: string, value?: unknown }, text: string, url?: string, lineNumber?: number }} */ { exception, text, url, lineNumber }) {
  return `${exception?.description ?? (exception && "value" in exception ? JSON.stringify(exception.value) : text)}${url ? ` (${url}:${(lineNumber ?? 0) + 1})` : ""}`;
}

/** A promise that rejects with what `error` makes after `ms`; its timer holds nothing open (a pending Bun.sleep keeps a finished run alive for its whole length). */
function giveUp(/** @type {number} */ ms, /** @type {() => Error} */ error) {
  return new Promise((_, no) => setTimeout(() => no(error()), ms).unref());
}

/** A page in a new tab, as a phone-free desk sees it, dark, less motion; its words or all but its scene hidden (a
 * canvas's, `hide`; a page's own parts, `keep`: the elements those selectors name, and what's in them, kept, every other
 * one out of the layout, and `kept`, where they ended up, handed back; a selector that names nothing fails), and
 * `inset` points of safe area (what a phone's notch or a tile's crop leaves, left and right: a Chromium from 136 on). Handed
 * over as it's drawn, a frame later: loaded, then its root without `data-drawing` (which a page that builds after it
 * loads has from its markup until all it shows is final, as the network's quiet doesn't see what a worker reads or a
 * page computes; one without it is drawn as it loads), then its fonts in. One not there after a minute, or five seconds after it threw, fails, loudly, with what it threw. */
async function screen(/** @type {string} */ port, /** @type {string} */ url, /** @type {number[]} */ [width, height], /** @type {number} */ density, /** @type {{ hide?: string, keep?: string[], inset?: number, card?: boolean }} */ { hide, keep, inset, card = false } = {}) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const close = () => (ws.close(), fetch(`http://127.0.0.1:${port}/json/close/${target.id}`));
  // (A target made is closed again if anything after it fails: the browser keeps no tab of a failed run.)
  try {
    const deadline = (/** @type {Promise<any>} */ promise, /** @type {string} */ what, ms = 30_000) => Promise.race([promise, giveUp(ms, () => new Error(`${what}: no answer in ${ms / 1000} s`))]);
    await deadline(new Promise((ok, no) => (ws.addEventListener("open", ok, { once: true }), ws.addEventListener("error", () => no(new Error("its inspector refused")), { once: true }))), "its inspector");
    let id = 0;
    /** Each command waiting: its answer's and its failure's. @type {Map<number, [(value: any) => void, (error: Error) => void]>} */
    const waiting = new Map();
    const loaded = Promise.withResolvers(), crashed = Promise.withResolvers();
    /** What the page threw, uncaught, as it built (a section's draw that throws leaves its page never drawn). @type {string[]} */
    const thrown = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)), pending = message.id && waiting.get(message.id);
      if (message.method === "Page.loadEventFired") loaded.resolve(undefined);
      if (message.method === "Runtime.exceptionThrown") {
        thrown.push(thrownBy(message.params.exceptionDetails).split("\n")[0]);
        crashed.resolve(undefined);
      }
      if (!pending) return;
      waiting.delete(message.id);
      if (message.error) pending[1](new Error(message.error.message));
      else pending[0](message.result ?? {});
    });
    ws.addEventListener("close", () => {
      for (const [, [, no]] of waiting) no(new Error(`${url}: its inspector closed`));
      waiting.clear();
    });
    const send = (/** @type {string} */ method, params = {}, ms = 30_000) => deadline(new Promise((ok, no) => {
      waiting.set(++id, [ok, no]);
      ws.send(JSON.stringify({ id, method, params }));
    }), method, ms);
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: density, mobile: false });
    await send("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
    if (inset) await safeArea(send, inset);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: card ? RECIPE.theme : "dark" }, { name: "prefers-reduced-motion", value: "reduce" }] });
    await send("Page.enable");
    await send("Runtime.enable");
    // (A canvas's words: not drawn; a scene's tags, its rounded boxes, too.)
    if (hide) await send("Page.addScriptToEvaluateOnNewDocument", { source: `const P = CanvasRenderingContext2D.prototype; P.fillText = P.strokeText = ${hide === "scene" ? "P.roundRect = " : ""}function () {};` });
    // (A card: data-card on its root as the parser makes it, before the page's first script or paint.)
    if (card) await send("Page.addScriptToEvaluateOnNewDocument", { source: RECIPE.mark });
    const went = await send("Page.navigate", { url });
    if (went.errorText) throw new Error(`${url}: ${went.errorText}`);
    // (Drawn within DRAW_LIMIT, or said why not: a page that threw has DRAW_GRACE, from its load, to draw anyway, then is named with what it threw.)
    let stage = "load";
    const why = (/** @type {string} */ what) => new Error(`${url}: ${what}${thrown.length ? `; its page threw: ${thrown[0]}${thrown.length > 1 ? ` (and ${thrown.length - 1} more)` : ""}` : ""}`);
    const drawn = await Promise.race([
      loaded.promise.then(() => (stage = "draw", send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `import("/assets/card.js").then(async (card) => {
      ${hide === "scene" ? `await card.drawn(); for (const e of document.querySelectorAll("body *")) e.style.visibility = "hidden"; for (const c of document.querySelectorAll("canvas")) c.style.visibility = "visible";` : ""}
      await card.drawn();
      ${keep ? `(${keepOnly})(${JSON.stringify(keep)}); await card.drawn(); return (${rectOf})(${JSON.stringify(keep)});` : ""}
    })` }, DRAW_LIMIT + 1000))),
      giveUp(DRAW_LIMIT, () => why(`not drawn in ${DRAW_LIMIT / 1000} s (${stage === "load" ? "its load never finished" : "its drawn check never finished"})`)),
      Promise.all([loaded.promise, crashed.promise]).then(() => giveUp(DRAW_GRACE, () => why(`not drawn ${DRAW_GRACE / 1000} s after it threw`))),
    ]);
    if (drawn.exceptionDetails) throw why(`its drawn check failed: ${thrownBy(drawn.exceptionDetails)}`);
    return { send, close, kept: /** @type {{ left: number, top: number, right: number, bottom: number } | undefined} */ (drawn.result.value) };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}
