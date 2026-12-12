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
// -precomposed twin, the installed app's, and the MCP server's) and the favicon at /favicon.ico; and every page's share card (assets/cards/NAME.jpg, as CARDS makes it). Each
// page's head checked as a link to it previews and a search engine reads it, the sitemap (sitemap.xml) written from
// the rows, every preloaded file there, fallback fonts kept inline in every page that uses them and the craft rules (balanced headings, pretty text, equal-width digits, a place kept while it builds) in every page, the motion curves in every page that moves on one, the reader's place put right once built in every page that builds after it loads, answered() (a fetch given up when no answer begins) in every page that holds its markers, and the stars on GitHub written into every page that counts them. Run it after changing an app, and
// before a release:
//
//   bun scripts/home.mjs [server]              writes FROM_APPS and Bottoms' stored ranking (by the server's data), then checks
//   bun scripts/home.mjs --check [server]      fails if FROM_APPS isn't what it'd be now, the stored ranking reads other
//                                                than the code makes it of that server's data to its day, or a check fails
//   bun scripts/home.mjs --pictures [server]   also makes its pictures again (a Chromium: CHROMIUM=path, if not found), shot from this checkout's pages with bitview.space's data (server serves only the series check); an API answer that fails, fails the run
//   ... --pictures --data URL                    shot with that server's data instead (a page reading what bitview.space doesn't serve yet)
//   bun scripts/home.mjs --icons [server]      also makes Bitview's icon and the favicon again, its pictures left
//   ... --page FILE                              another page than website/index.html (a draft of it)
//   ... --pictures --only ID                     that app's pictures and card alone (a new app's), the front
//                                                page's share card too if it's its picture
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CARD as CARD_RULE } from "../website/assets/card.js";
import { told as bottomsTold, weekOf } from "../website/bottoms/study.js";
import { told as midlinesTold, described } from "../website/midlines/study.js";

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
/** A tag's attributes, as HTML reads them: in any order, quoted either way or not at all. */
const attributes = (/** @type {string} */ tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(([, key, a, b, c]) => [key.toLowerCase(), a ?? b ?? c]));
/** The page's tags of a name, each its attributes. */
const tags = (/** @type {string} */ page, /** @type {string} */ name) => [...page.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "gi"))].map(([, inside]) => attributes(inside));
/** A page's launch tag (the script of /assets/launch/launch.js, on a line of its own): its attributes, its indent, and
 * where its line ends. */
const launchOf = (/** @type {string} */ page) => {
  for (const line of page.matchAll(/^( *)<script\b([^>]*)><\/script>\n/gm)) {
    const tag = attributes(line[2]);
    if (tag.src?.includes("/launch.js")) return { tag, indent: line[1], end: /** @type {number} */ (line.index) + line[0].length };
  }
};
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
// Miners keeps a profile for (miners/pools.json: its keys that are pool slugs, as the page reads them); Studio's places in
// its own, studio/sitemap.xml ──

const ORIGIN = "https://bitview.space";
const SITEMAP = join(SITE, "sitemap.xml");
const poolPages = Object.keys(JSON.parse(readFileSync(join(SITE, "miners", "pools.json"), "utf8"))).filter((slug) => /^[a-z0-9]+$/.test(slug) && slug !== "unknown").map((slug) => `/miners/${slug}/`);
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
}

// ── Every app on it ──

// (An app: a folder of the repository's with a page, its name not starting with "_", an unlisted one's.)
const git = Bun.spawnSync(["git", "ls-files", "*/index.html"], { cwd: SITE });
if (git.exitCode !== 0) problems.push(`git ls-files failed (${new TextDecoder().decode(git.stderr).trim()}): the apps on the front page unchecked`);
// (Every page git knows, but one deleted and not yet committed as such.)
const pages = new TextDecoder().decode(git.stdout).split("\n").filter((file) => file && existsSync(join(SITE, file)));

// ── Every page, read once: the front page (or its --page draft), every app's page and the 404 (a write below keeps its text current) ──

/** Absolute path → text. */
const sources = new Map();
for (const at of new Set([resolve(PAGE), join(SITE, "index.html"), join(SITE, "404.html"), ...pages.map((file) => join(SITE, file))]))
  if (existsSync(at)) sources.set(at, at === resolve(PAGE) ? html : readFileSync(at, "utf8"));
const label = (/** @type {string} */ at) => (at.startsWith(SITE) ? relative(SITE, at) : at);

// ── Every file a page preloads, there (a font or module renamed would leave the hint asking for nothing) ──

for (const [at, page] of sources)
  for (const { rel, href } of tags(page, "link"))
    if ((rel === "preload" || rel === "modulepreload") && href?.startsWith("/") && !existsSync(join(SITE, href.split("?")[0]))) problems.push(`${label(at)}: preloads ${href}, no such file`);
// ── Metric-matched local faces, kept inline while the web fonts load ──

// (scripts/fallback-fonts.py measures every face the pages declare (a font file with its weights, stretches and style)
// into scripts/fallback-fonts.json; this writes each page's faces' bands into it as "<family> Fallback" faces, and fails
// while a page declares a face the table doesn't hold as it is now.)
const FALLBACKS = JSON.parse(readFileSync(join(REPO, "scripts", "fallback-fonts.json"), "utf8"));
const REMAKE = "run uv run scripts/fallback-fonts.py";
/** A page's text and its own stylesheets'. */
const withSheets = (/** @type {string} */ page) => [page, ...tags(page, "link").filter(({ rel, href }) => rel === "stylesheet" && href?.startsWith("/")).map(({ href }) => readFileSync(join(SITE, href.split("?")[0]), "utf8"))];
/** The @font-face rules a page and its own stylesheets declare that load a font file: family, file, table key, and the
 * descriptors as the key has them (a rule without font-weight draws the weights its file holds, as the table has them). */
const declaredFaces = (/** @type {string} */ page) =>
  withSheets(page).flatMap((text) => [...text.matchAll(/@font-face\s*{([^}]*)}/g)].flatMap(([, rule]) => {
      const file = /url\("?\/([^")]+\.woff2)/.exec(rule)?.[1];
      if (!file) return [];
      const value = (/** @type {string} */ name, /** @type {string} */ normal) => new RegExp(`${name}:\\s*([^;]+);`).exec(rule)?.[1].trim() ?? normal;
      const numbers = (/** @type {string} */ text) => { const n = [...text.matchAll(/[\d.]+/g)].map(([x]) => parseFloat(x)); return [n[0], n.at(-1)]; };
      const declared = value("font-weight", ""), weight = declared ? numbers(declared.replace("normal", "400").replace("bold", "700")) : FALLBACKS.fonts[file]?.weights ?? [], stretch = numbers(value("font-stretch", "100%").replace("normal", "100%")), style = value("font-style", "normal");
      return [{ family: value("font-family", "").replace(/^["']|["']$/g, ""), file, key: [file, ...weight, ...stretch, style].join(" "), stretched: stretch.join() !== "100,100", style }];
    }));
/** A page's text with its fallback faces left out: what names them. */
const withoutFallbacks = (/** @type {string} */ page) => withSheets(page).join("\n").replace(/\/\* fallback fonts \*\/[\s\S]*\/\* \/fallback fonts \*\//, "");
/** A page's faces, each with the characters its fallback may hold: once the web fonts load, a family's fallback is
 * left only what its files lack, and where a stack passes on from it to another web family, that family should draw
 * them, so the fallback claims the family's own characters (undefined when the table lacks them); elsewhere all. */
const pageFaces = (/** @type {string} */ page) => {
  const faces = declaredFaces(page), text = withoutFallbacks(page), families = new Set(faces.map(({ family }) => family));
  const unquote = (/** @type {string} */ name) => name.trim().replace(/^["']|["']$/g, "");
  const passesOn = (/** @type {string} */ family) => [...text.matchAll(new RegExp(`"${RegExp.escape(family)} Fallback",([^;]*)`, "g"))].some(([, rest]) =>
    rest.replace(/var\((--[\w-]+)\)/g, (_, name) => new RegExp(`${name}:([^;]*);`).exec(text)?.[1] ?? "").split(",").some((name) => unquote(name) !== family && families.has(unquote(name))));
  return faces.map((face) => {
    const files = [...new Set(faces.filter(({ family }) => family === face.family).map(({ file }) => file))].sort().join(" ");
    return { ...face, cover: passesOn(face.family) ? FALLBACKS.cover[`${face.file} in ${files}`] : null };
  });
};
const span = (/** @type {number[]} */ [a, b], unit = "") => (a === b ? `${a}${unit}` : `${a}${unit} ${b}${unit}`);
const percent = (/** @type {number} */ x) => `${(x * 100).toFixed(2)}%`;
/** The page's fallback faces (in each band, the digits' face after its letters', so it draws the digits), null if none. */
const fallbackFonts = (/** @type {string} */ page) => {
  const seen = new Set(), rules = [];
  for (const { family, key, stretched, style, cover } of pageFaces(page)) {
    const face = FALLBACKS.faces[key], descriptors = [family, ...key.split(" ").slice(1)].join();
    // (One file per face: Studio's first-paint cut of Inter, beside its core one, adds none.)
    if (!face?.bands.length || seen.has(descriptors)) continue;
    seen.add(descriptors);
    const [ascent, descent, lineGap] = face.vertical;
    for (const band of face.bands)
      for (const [size, range] of [[band.size, cover], ...(band.digits ? [[band.digits, "U+30-39"]] : [])])
        rules.push([
          `@font-face {`,
          `  font-family: "${family} Fallback";`,
          `  src: ${band.local.map((/** @type {string} */ name) => `local("${name}")`).join(", ")};`,
          `  font-weight: ${span(band.weight)};`,
          ...(stretched ? [`  font-stretch: ${span(band.stretch, "%")};`] : []),
          ...(style === "normal" ? [] : [`  font-style: ${style};`]),
          ...(range ? [`  unicode-range: ${range};`] : []),
          `  size-adjust: ${percent(size)};`,
          `  ascent-override: ${percent(ascent / size)};`,
          `  descent-override: ${percent(descent / size)};`,
          `  line-gap-override: ${percent(lineGap / size)};`,
          `}`,
        ].join("\n"));
  }
  if (!rules.length) return null;
  return [
    `/* fallback fonts */`,
    `/* Written by home.mjs from scripts/fallback-fonts.json: local faces given each web face's room while it loads, digits their own. */`,
    ...rules,
    `/* /fallback fonts */`,
  ].join("\n").replaceAll("\n", "\n      ");
};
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

// ── The craft rules every page has (balanced headings, pretty text, equal-width digits, a place kept while it builds), inline like the fallback fonts: no request ──

// (`html body` is more specific than any page's `body { font: … }`, which resets font-variant-numeric, so the digits rule
// wins wherever it sits; an element's own `font:` shorthand resets it again, and ui-checks' digits check finds those.)
const craftRules = `/* craft rules */
      /* Written into every page by home.mjs: headings balance their lines and text pretties its last, so no one-word last
         lines (zero specificity, a page's own text-wrap wins); digits are equal width, so a number that changes never
         shifts what sits beside it (a face without equal-width digits, like Instrument Serif, can't: its box is fixed). */
      :where(h1, h2, h3, h4, h5, h6) {
        text-wrap: balance;
      }
      :where(p, li, dd, blockquote, figcaption) {
        text-wrap: pretty;
      }
      html body {
        font-variant-numeric: tabular-nums;
      }
      /* While a page builds (data-drawing on its root, until what it reads is drawn), the place the browser put back on
         a reload or a Back holds by the pixel: what lands above it a moment later would carry it down the page through
         scroll anchoring, and the built page is laid out as the one the reader left, so the same pixel is the same place. */
      html[data-drawing] {
        overflow-anchor: none;
      }
      /* /craft rules */`;
// ── The fetch with a limit on an answer beginning, inline in the pages that call it: a module of its own cost a request ──

// (A page that calls it holds the block's two markers in its module script.)
const answeredFetch = `/* answered */
      /* Written into the page by home.mjs, so it costs no request. fetch, limited only until the answer begins, so a slow
         link's body is never cut off. A caller's signal ends either part. */
      /** @param {string} url @param {RequestInit & { limit?: number }} [init] */
      async function answered(url, { signal, limit = 30_000, ...init } = {}) {
        const late = new AbortController(), timer = setTimeout(() => late.abort(), limit);
        const joined = signal ? AbortSignal.any([signal, late.signal]) : late.signal;
        // https://bugs.webkit.org/show_bug.cgi?id=329251: remove once Safari ships 325360@main.
        joined.addEventListener("abort", () => {});
        try {
          return await fetch(url, { ...init, signal: joined });
        } catch (error) {
          // Told by the signal: browsers name an aborted fetch differently.
          throw late.signal.aborted ? new Error("This server didn't answer in time.") : error;
        } finally {
          clearTimeout(timer);
        }
      }
      /* /answered */`;
// ── The reader's place, or the section a link names, kept on a page that builds after it loads, inline in each one (data-drawing on its root) ──

// (The browser puts the place back once, while the page is still short of the rows that land later, and stops at the
// load event: a place past the page's first height comes back cut short. Kept in the entry's history state, the
// browser's own restore keeps everything else: same-page steps, a page from the back-forward cache.)
const placeKept = `<!-- place -->
    <script>
      // Written into the page by home.mjs. While the page builds it stays on its place: where the reader was, on a reload
      // or a Back, else the section its address names. What lands above would push that down the page: the page goes with
      // it before the frame is painted, until the reader moves.
      {
        const root = document.documentElement, building = () => root.hasAttribute("data-drawing");
        let place = history.state?.place, moved = false;
        const stay = new ResizeObserver(() => (place === undefined ? document.querySelector(":target")?.scrollIntoView({ behavior: "instant" }) : scrollTo({ top: place, behavior: "instant" })));
        stay.observe(root);
        for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, () => ((moved = true), stay.disconnect()), { passive: true });
        // (A link of the page's own, followed while it builds.)
        addEventListener("hashchange", () => building() && ((place = undefined), stay.observe(root)));
        // (A frame after it's built: the last to land is laid out in the frame that says so.)
        new MutationObserver(() => building() || requestAnimationFrame(() => stay.disconnect())).observe(root, { attributeFilter: ["data-drawing"] });
        const keep = () => history.state?.place !== scrollY && history.replaceState({ ...history.state, place: scrollY }, "");
        // (Kept as each scroll ends: a reload drops what pagehide writes in Chromium and Firefox; pagehide for a scroll
        // still moving. While it builds, only the reader's own scrolls: not the browser's restore, cut short by the short
        // page, nor where the page is at pagehide, which WebKit fires after failing its cancelled reads.)
        addEventListener("scrollend", () => (!building() || moved) && keep());
        addEventListener("pagehide", () => !building() && keep());
      }
    </script>
    <!-- /place -->`;
// ── The motion curves, each in the pages that move on it ──

const CURVES = {
  // Entering, leaving or answering.
  "--ease-out": "cubic-bezier(0.23, 1, 0.32, 1)",
  // Moving on screen.
  "--ease-in-out": "cubic-bezier(0.77, 0, 0.175, 1)",
  // A sheet on a screen's edge.
  "--ease-drawer": "cubic-bezier(0.32, 0.72, 0, 1)",
};
/** The curves the page's style or script names, null if none. */
const motionCurves = (/** @type {string} */ page) => {
  const used = Object.entries(CURVES).filter(([name]) => page.includes(`var(${name})`) || page.includes(`"${name}"`));
  return used.length ? [`/* motion curves */`, `:root {`, ...used.map(([name, curve]) => `  ${name}: ${curve};`), `}`, `/* /motion curves */`].join("\n      ") : null;
};

// ── Each launch tag's app, written after it as plain HTML ──

// (One app, Bitview, whichever page it's added from: its manifest (manifest.webmanifest, which names it and its icon
// for every browser and opens it at home), the name iOS's home screen gives it, else the page's title, and
// apple-mobile-web-app-capable, without which iOS keeps no launch image and an installed app opens white.)
const launchApp = (/** @type {string} */ page) => {
  const launch = launchOf(page);
  if (!launch) return null;
  return [`<!-- launch -->`, `<link rel="manifest" href="/manifest.webmanifest" />`, `<meta name="apple-mobile-web-app-title" content="Bitview" />`, `<meta name="apple-mobile-web-app-capable" content="yes" />`, `<!-- /launch -->`].join(`\n${launch.indent}`);
};

// ── The blocks home.mjs keeps written into pages ──

// (Each its markers (a CSS comment unless said), its text for the page (null: nothing to write there), whether a page
// without it takes it, and where it goes then (null: nowhere to). Each replaced whole wherever its markers are, so a
// page holds exactly one opening marker and one closing marker after it, or the run stops at it rather than cut what
// lies between.)
const atFirstStyle = (/** @type {string} */ page, /** @type {string} */ block) => (/<style>/.test(page) ? page.replace(/<style>\n?/, (tag) => `${tag}      ${block}\n`) : null);
// (A page that builds after it loads, unless it keeps its own place: Studio's gallery's, in the same history.state.place.)
const keepsPlace = (/** @type {string} */ page) => /<html[^>]*\sdata-drawing[\s>]/.test(page) && !/<html[^>]*\sdata-own-place[\s>]/.test(page);
const BLOCKS = [
  { name: "fallback fonts", text: fallbackFonts, wanted: (/** @type {string} */ page) => fallbackFonts(page) !== null, place: atFirstStyle },
  { name: "craft rules", text: () => craftRules, wanted: () => true, place: atFirstStyle },
  { name: "motion curves", text: motionCurves, wanted: (/** @type {string} */ page) => motionCurves(page) !== null, place: atFirstStyle },
  { name: "answered", text: () => answeredFetch, wanted: () => false, place: atFirstStyle },
  {
    name: "place", marks: ["<!-- place -->", "<!-- /place -->"], text: (/** @type {string} */ page) => (keepsPlace(page) ? placeKept : null), wanted: keepsPlace,
    place: (/** @type {string} */ page, /** @type {string} */ block) => (/\n {2}<\/head>/.test(page) ? page.replace(/\n {2}<\/head>/, `\n    ${block}\n  </head>`) : null),
  },
  {
    name: "launch", marks: ["<!-- launch -->", "<!-- /launch -->"], text: launchApp, wanted: (/** @type {string} */ page) => !!launchOf(page),
    place: (/** @type {string} */ page, /** @type {string} */ block) => {
      const { indent, end } = /** @type {NonNullable<ReturnType<typeof launchOf>>} */ (launchOf(page));
      return page.slice(0, end) + indent + block + "\n" + page.slice(end);
    },
  },
];
for (const [at, was] of sources) {
  let now = was;
  for (const { name, marks: [open, close] = [`/* ${name} */`, `/* /${name} */`], text, wanted, place } of BLOCKS) {
    const from = now.indexOf(open), to = now.indexOf(close), block = text(now, at);
    if (from < 0 && to < 0) {
      if (wanted(now)) now = (block !== null && place(now, block)) || (problems.push(`${label(at)}: nowhere to write its ${name}`), now);
    } else if (from < 0 || to < from || now.split(open).length !== 2 || now.split(close).length !== 2) {
      problems.push(`${label(at)}: needs exactly one "${open}" and one "${close}" after it`);
    } else if (block === null) problems.push(`${label(at)}: holds "${open}" with nothing to write there`);
    else now = now.slice(0, from) + block + now.slice(to + close.length);
  }
  if (now === was) continue;
  if (check) problems.push(`${label(at)}: its inline blocks (${BLOCKS.map(({ name }) => name).join(", ")}) are stale: run bun scripts/home.mjs`);
  else (writeFileSync(at, now), sources.set(at, now), at === resolve(PAGE) && (html = now), console.log(`${label(at)}: inline blocks written`));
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
// node tells it who reads them. Two figures and a "+", rounded down, so a count stays true as more star it. Left as it
// is when GitHub doesn't answer; never checked, as it moves on its own.)
/** A count as two figures and a "+", rounded down: 176 "170+", 1,234 "1.2k+", 47,321 "47k+", 1,250,000 "1.2M+". */
const atLeast = (/** @type {number} */ n) => {
  const power = n >= 1e6 ? 2 : n >= 1e3 ? 1 : 0, value = n / 1000 ** power;
  const step = 10 ** (Math.floor(Math.log10(Math.max(value, 1))) - 1);
  return `${+(Math.floor(value / step + 1e-9) * step).toFixed(1)}${["", "k", "M"][power]}+`;
};
if (!check) {
  const repo = await fetch("https://api.github.com/repos/bitcoinresearchkit/mono", { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (typeof repo?.stargazers_count !== "number") console.log("The stars on GitHub: GitHub didn't answer, every page's count left as it is");
  else {
    const count = `<b class="stars-count">${atLeast(repo.stargazers_count)}</b>`, written = [];
    for (const [at, was] of sources) {
      const now = was.replace(/<b class="stars-count">[^<]*<\/b>/g, count);
      if (now !== was) (writeFileSync(at, now), sources.set(at, now), written.push(label(at)), at === resolve(PAGE) && (html = now));
    }
    console.log(`The stars on GitHub: ${repo.stargazers_count}, written as ${atLeast(repo.stargazers_count)}${written.length ? ` into ${written.join(", ")}` : ", as every page has it"}`);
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

/** The day a card's numbers were read, in its mark where they change: today, as "11 Dec 2026". */
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date());

/** On a card whose page styles it: whether its style is on, then each word it breaks CARD_RULE with (its element, its
 * size, where; or its name missing; website/assets/card.js says what a card must be), read in the page as a card's 1200 px; then Bitview's
 * mark in its top right corner, as every card has it. Canvas text isn't read here (a canvas keeps no words): it's seen
 * on the sheet. */
const CARD = (/** @type {number} */ width, /** @type {string} */ page) => `(async () => {
  const k = 1200 / ${width}, { TEXT, HEADLINE, EDGE: [ex, ey], BAND: [bw, bh] } = ${JSON.stringify(CARD_RULE)}, H = innerHeight * k;
  if (getComputedStyle(document.documentElement).getPropertyValue("--card").trim() !== "own") return { own: false };
  // (Bitview's mark, dated where the page says its numbers change (--card-dated: yes), drawn first: no word may sit under
  // it. Over all of it, on a canvas of its own as large as the card is shot.)
  const { drawMark } = await import("/assets/card.js"), canvas = document.createElement("canvas");
  canvas.width = 1200 * 2, canvas.height = H * 2;
  Object.assign(canvas.style, { position: "fixed", inset: 0, width: "100vw", height: "100vh", zIndex: 2147483647, pointerEvents: "none" });
  const dated = getComputedStyle(document.documentElement).getPropertyValue("--card-dated").trim() === "yes";
  const mark = await drawMark(canvas.getContext("2d"), 2, dated ? ${JSON.stringify(DATE)} : undefined);
  const name = (e) => e.id ? "#" + e.id : e.tagName.toLowerCase() + (e.classList.length ? "." + [...e.classList].join(".") : "") + (e.parentElement && !e.id ? " in " + name(e.parentElement) : "");
  // (Its name, as its head's title gives it before " · Bitview" (a page may retitle itself as it runs), at least HEADLINE.)
  const page = ${JSON.stringify(page)}, named = new RegExp("\\\\b" + RegExp.escape(page) + "\\\\b", "i"), broken = [];
  let titled = false;
  // (Seen: its box cut by every box above it that clips; clipped to nothing, as our visually hidden words are, unseen.)
  const seen = (e, rect) => {
    let [l, t, r, b] = [rect.left, rect.top, rect.right, rect.bottom];
    for (let at = e; at && at !== document.documentElement; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.clipPath.startsWith("inset(50%")) return null;
      if (at === e || style.overflowX === "visible" && style.overflowY === "visible") continue;
      const box = at.getBoundingClientRect();
      [l, t, r, b] = [Math.max(l, box.left), Math.max(t, box.top), Math.min(r, box.right), Math.min(b, box.bottom)];
    }
    return r - l >= 2 && b - t >= 2 ? { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t } : null;
  };
  const look = (e, box, size, what) => {
    const rect = seen(e, box);
    if (!rect || !rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 || rect.left * k >= 1200 || rect.top * k >= H) return;
    const at = [rect.left * k, rect.top * k, rect.right * k, rect.bottom * k].map(Math.round), px = Math.round(size * k * 10) / 10;
    if (px >= HEADLINE && named.test(what)) titled = true;
    if (px < TEXT) broken.push(\`\${name(e)} "\${what.slice(0, 24)}": \${px} px, under \${TEXT}\`);
    if (at[0] < ex || at[1] < ey || at[2] > 1200 - ex || at[3] > H - ey) broken.push(\`\${name(e)} "\${what.slice(0, 24)}": at \${at.join(" ")}, within \${ex}×\${ey} of a side\`);
    if (at[0] < mark.right && at[2] > mark.left && at[1] < mark.bottom && at[3] > mark.top) broken.push(\`\${name(e)} "\${what.slice(0, 24)}": at \${at.join(" ")}, under Bitview's mark\`);
    if (at[0] < bw && at[3] > H - bh) broken.push(\`\${name(e)} "\${what.slice(0, 24)}": at \${at.join(" ")}, in the bottom left \${bw}×\${bh}, where X lays its title\`);
  };
  for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walk.nextNode(); ) {
    const text = walk.currentNode, e = text.parentElement, what = text.data.trim();
    if (!what || !e?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest("svg title, svg desc, script, style")) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    const scale = e instanceof SVGElement ? e.getScreenCTM()?.a ?? 1 : 1;
    look(e, range.getBoundingClientRect(), parseFloat(getComputedStyle(e).fontSize) * scale, what);
  }
  const measure = new OffscreenCanvas(1, 1).getContext("2d");
  for (const e of document.body.querySelectorAll("*")) for (const side of ["::before", "::after"]) {
    const style = getComputedStyle(e, side), what = style.content.replace(/^"|"$/g, "");
    if (style.content === "none" || style.content === "normal" || !/[\\p{L}\\p{N}]/u.test(what) && !style.content.startsWith("attr(") || !e.checkVisibility({ visibilityProperty: true })) continue;
    // (A pseudo-element has no box of its own to read: its line, at the top of its element's for ::before, the bottom for
    // ::after, from the element's start as wide as its words measure in its font.)
    const box = e.getBoundingClientRect(), line = Math.min(box.height, parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2);
    measure.font = style.font;
    const wide = Math.min(box.width, measure.measureText(what).width + (parseFloat(style.letterSpacing) || 0) * what.length);
    look(e, new DOMRect(box.x + (parseFloat(style.marginLeft) || 0), side === "::before" ? box.y : box.bottom - line, wide, line), parseFloat(style.fontSize), what + side);
  }
  if (!titled) broken.push(\`its name, "\${page}": not in words of \${HEADLINE} px or more\`);
  document.documentElement.append(canvas);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return { own: true, broken };
})()`;

/** Every page's share card's making (assets/cards/NAME.jpg, 1200×630, made with --pictures; with the brand, not in
 * the page's folder, which a server route can shadow, as /api/ is the API's): its address, its
 * screen's size if not 1200×630 (drawn at twice the density, the card shrunk to fit). Shot with data-card on its root. One that's `own` styles its own card under it (its name and its signature, large enough to read at a feed's
 * 506 wide, its controls and its own brand off, the top right corner clear) and says so with `--card: own` there: Bitview's
 * mark goes in that corner, the same on every card, and a card whose page didn't say so fails rather than be the plain
 * crop. (`own` goes once every card is its page's own.) One that `draws` its card hands it over whole, drawn by the page's
 * own code to card.js's rules: that expression, a JPEG's data URL (Studio's is the one studio.card makes for any chart). */
const CARDS = {
  studio: { url: "/studio/presets/holders/age-bands/compare/realized-cap-share", draws: `studio.card(location.href, { date: ${JSON.stringify(DATE)} })` },
  oracle: { url: "/oracle/", own: true },
  rate: { url: "/rate/", own: true },
  explorer: { url: "/explorer/", own: true },
  globe: { url: "/globe/", own: true },
  trail: { url: "/trail/" },
  stack: { url: "/stack/", own: true },
  compass: { url: "/compass/", own: true },
  bedrock: { url: "/bedrock/", own: true },
  bottoms: { url: "/bottoms/" },
  midlines: { url: "/midlines/", own: true },
  growth: { url: "/growth/" },
  never: { url: "/never/" },
  calendar: { url: "/calendar/", own: true },
  miners: { url: "/miners/" },
  exposed: { url: "/exposed/", own: true },
  catalog: { url: "/catalog/?series=hashrate", own: true },
  logs: { url: "/logs/", own: true },
  api: { url: "/api/", own: true },
  changes: { url: "/changes/", own: true },
  dev: { url: "/dev/" },
  brk: { url: "/brk/" },
  benchmarks: { url: "/benchmarks/" },
  ledger: { url: "/ledger/", own: true },
  sponsors: { url: "/sponsors/", own: true },
  support: { url: "/support/", own: true },
  terms: { url: "/terms/", own: true },
  privacy: { url: "/privacy/", own: true },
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
  if (meta["og:image:width"] !== "1200" || meta["og:image:height"] !== "630") wrong("its og:image isn't said 1200×630");
  const image = meta["og:image"]?.startsWith(`${ORIGIN}/`) ? join(SITE, meta["og:image"].slice(ORIGIN.length)) : null;
  const name = href.slice(1, -1);
  if (!(name in CARDS)) wrong("no card's making in CARDS");
  else if ("own" in CARDS[name] && !readdirSync(join(SITE, name)).some((file) => /\.(?:html|css)$/.test(file) && readFileSync(join(SITE, name, file), "utf8").includes("--card: own;")))
    wrong("its card is its own in CARDS, but no file of its says --card: own; under [data-card]");
  else if (image !== join(SITE, "assets", "cards", `${name}.jpg`)) wrong(`its og:image isn't its card, ${ORIGIN}/assets/cards/${name}.jpg`);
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
      [join(SITE, "support", "index.html"), `<h2 id="sponsors">Sponsoring</h2>\n<p>Bitview is sponsored by ${named}. <a href="${page}">${ask}</a></p>`],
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
      [join(SITE, "api", "index.html"), `<template id="used-by"><p class="used-by"><a href="/dev/#used-by">Used by ${a}, ${b} and others →</a></p></template>`],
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
const QUALITY = { jpeg: 60, webp: 70 };

/** Each picture's making: its app's address (its screen's size, if not 1440×900), what's hidden
 * ("text": a canvas's words, "scene": everything but its canvas, and its tags), and where its cover and its banner are
 * cut, in its screen's points: [x, y, width, height]. A cover 960×600 and 720 wide (@720, the apps' grid's, from
 * phones to a 1440 desk at 2×); a banner 1,900 wide and 2,880 (@2x). */
const PICTURES = {
  studio: { url: "/studio/presets/holders/age-bands/compare/realized-cap-share", screen: [2600, 1150], cover: [682, 70, 1488, 930], banner: [270, 70, 1900, 930] },
  oracle: { url: "/oracle/", cover: [0, 228, 928, 580], banner: [0, 244, 1440, 628] },
  rate: { url: "/rate/", cover: [312, 196, 816, 510] },
  explorer: { url: "/explorer/", cover: [8, 60, 1344, 840] },
  globe: { url: "/globe/", hide: "text", cover: [166, 44, 720, 450], banner: [43, 64, 966, 450] },
  trail: { url: "/trail/", hide: "scene", cover: [230, 130, 960, 600], banner: [60, 80, 1360, 640] },
  stack: { url: "/stack/", cover: [192, 336, 640, 400], banner: [192, 341, 648, 300] },
  compass: { url: "/compass/", cover: [130, 60, 1088, 680] },
  bedrock: { url: "/bedrock/", cover: [660, 110, 768, 480] },
  bottoms: { url: "/bottoms/", cover: [44, 186, 992, 620] },
  midlines: { url: "/midlines/", screen: [736, 900], cover: [0, 192, 672, 420] },
  growth: { url: "/growth/", cover: [528, 190, 912, 570] },
  never: { url: "/never/", cover: [360, 366, 816, 510] },
  calendar: { url: "/calendar/", cover: [105, 100, 384, 240], banner: [105, 100, 863, 400] },
  miners: { url: "/miners/", cover: [68, 44, 960, 600] },
  exposed: { url: "/exposed/", cover: [142, 0, 1070, 669] },
};
if (onlyAt >= 0 && !(ONLY && (ONLY === "bitview" || Object.hasOwn(PICTURES, ONLY) || Object.hasOwn(CARDS, ONLY)))) throw new Error(`--only ${ONLY ?? ""}: not an app (${[...new Set(["bitview", ...Object.keys(PICTURES), ...Object.keys(CARDS)])].join(", ")})`);
const featured = [...(/const FEATURED = \[([^\]]*)\]/.exec(html)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map(([, id]) => id);
const appIds = [...(/const APPS = [^\[]*\[([\s\S]*?)\n      \]/.exec(html)?.[1] ?? "").matchAll(/id: "([a-z]+)"/g)].map(([, id]) => id);
for (const id of appIds) if (!(id in PICTURES)) problems.push(`${id}: no cover's making in PICTURES`);
for (const id of featured) if (!(/** @type {any} */ (PICTURES)[id]?.banner)) problems.push(`${id}: featured, but no banner's making in PICTURES`);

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
    if (file.startsWith(SITE) && !existsSync(file) && !path.startsWith("/api/") && !/\.[a-z0-9]+$/i.test(path))
      for (let dir = dirname(file); dir.startsWith(SITE + "/"); dir = dirname(dir)) if (existsSync(join(dir, "index.html"))) { file = dir; break; }
    if (file.startsWith(SITE) && existsSync(file)) {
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
      // (An app that fails: said, its pictures kept as they were, the others made.)
      const tab = await screen(port, `${origin}${recipe.url}`, recipe.screen ?? [1440, 900], density, /** @type {any} */ (recipe).hide).catch((error) => (problems.push(`${id}'s pictures: ${error.message}`), null));
      if (!tab) continue;
      try {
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
    // (Every page's share card: its own screen, as it opens.)
    for (const [name, recipe] of Object.entries(pictures ? CARDS : {})) {
      if (ONLY && name !== ONLY) continue;
      const [width, height] = /** @type {any} */ (recipe).screen ?? [1200, 630];
      const tab = await screen(port, `${origin}${recipe.url}`, [width, height], 2, undefined, true).catch((error) => (problems.push(`${name}'s card: ${error.message}`), null));
      if (!tab) continue;
      try {
        if ("draws" in recipe) {
          const drawn = await tab.send("Runtime.evaluate", { expression: recipe.draws, awaitPromise: true, returnByValue: true });
          const url = String(drawn.result?.value ?? ""), why = drawn.exceptionDetails ? drawn.exceptionDetails.exception?.description ?? drawn.exceptionDetails.text : url.startsWith("data:image/jpeg;base64,") ? "" : `it isn't a JPEG (${url.slice(0, 32)})`;
          if (why) problems.push(`${name}'s card wasn't drawn: ${why}`);
          else writeFileSync(join(SITE, "assets", "cards", `${name}.jpg`), Buffer.from(url.slice(url.indexOf(",") + 1), "base64")), console.log(`made cards/${name}.jpg`);
          continue;
        }
        if ("own" in recipe) {
          // (Its name: its folder's head's title, before " · Bitview".)
          const head = readFileSync(join(SITE, /^\/[^/?#]*/.exec(recipe.url)?.[0] ?? "", "index.html"), "utf8");
          const title = plain(/<title>([^<]*?)(?: · Bitview)?<\/title>/.exec(head)?.[1] ?? "", `${name}'s title`);
          const read = await tab.send("Runtime.evaluate", { expression: CARD(width, title), awaitPromise: true, returnByValue: true });
          if (read.exceptionDetails) throw new Error(`its check failed: ${read.exceptionDetails.exception?.description ?? read.exceptionDetails.text}`);
          const { own, broken } = read.result.value;
          if (!own) {
            problems.push(`${name}'s card: its page's card style isn't on (no --card: own under [data-card]), so it would be the plain crop: not made`);
            continue;
          }
          // (Made all the same, to be seen: the run fails.)
          for (const word of broken) problems.push(`${name}'s card: ${word}`);
        }
        const shot = await tab.send("Page.captureScreenshot", { format: "jpeg", quality: QUALITY.jpeg, clip: { x: 0, y: 0, width, height, scale: 1200 / width / 2 } });
        writeFileSync(join(SITE, "assets", "cards", `${name}.jpg`), Buffer.from(shot.data, "base64"));
        console.log(`made cards/${name}.jpg`);
      } finally {
        await tab.close();
      }
    }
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

/** A page in a new tab, as a phone-free desk sees it, dark, less motion; its words or all but its scene hidden. Handed
 * over as it's drawn, a frame later: loaded, then its root without `data-drawing` (which a page that builds after it
 * loads has from its markup until all it shows is final, as the network's quiet doesn't see what a worker reads or a
 * page computes; one without it is drawn as it loads), then its fonts in. One not there after a minute fails, loudly. */
async function screen(/** @type {string} */ port, /** @type {string} */ url, /** @type {number[]} */ [width, height], /** @type {number} */ density, /** @type {string | undefined} */ hide = undefined, /** @type {boolean} */ card = false) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const deadline = (/** @type {Promise<any>} */ promise, /** @type {string} */ what, ms = 30_000) => Promise.race([promise, Bun.sleep(ms).then(() => Promise.reject(new Error(`${what}: no answer in ${ms / 1000} s`)))]);
  await deadline(new Promise((ok, no) => (ws.addEventListener("open", ok, { once: true }), ws.addEventListener("error", () => no(new Error("its inspector refused")), { once: true }))), "its inspector");
  let id = 0;
  /** Each command waiting: its answer's and its failure's. @type {Map<number, [(value: any) => void, (error: Error) => void]>} */
  const waiting = new Map();
  const loaded = Promise.withResolvers();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)), pending = message.id && waiting.get(message.id);
    if (message.method === "Page.loadEventFired") loaded.resolve(undefined);
    if (!pending) return;
    waiting.delete(message.id);
    if (message.error) pending[1](new Error(message.error.message));
    else pending[0](message.result ?? {});
  });
  ws.addEventListener("close", () => {
    for (const [, [, no]] of waiting) no(new Error("its inspector closed"));
    waiting.clear();
  });
  const send = (/** @type {string} */ method, params = {}, ms = 30_000) => deadline(new Promise((ok, no) => {
    waiting.set(++id, [ok, no]);
    ws.send(JSON.stringify({ id, method, params }));
  }), method, ms);
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: density, mobile: false });
  await send("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }, { name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.enable");
  // (A canvas's words: not drawn; a scene's tags, its rounded boxes, too.)
  if (hide) await send("Page.addScriptToEvaluateOnNewDocument", { source: `const P = CanvasRenderingContext2D.prototype; P.fillText = P.strokeText = ${hide === "scene" ? "P.roundRect = " : ""}function () {};` });
  // (A card: data-card on its root as the parser makes it, before the page's first script or paint: the root doesn't
  // exist yet when this runs.)
  if (card) await send("Page.addScriptToEvaluateOnNewDocument", { source: `new MutationObserver((_, seen) => document.documentElement && (document.documentElement.dataset.card = "", seen.disconnect())).observe(document, { childList: true });` });
  const went = await send("Page.navigate", { url });
  if (went.errorText) throw new Error(`${url}: ${went.errorText}`);
  const drawn = await deadline(loaded.promise.then(() => send("Runtime.evaluate", { awaitPromise: true, expression: `(async () => {
    const root = document.documentElement;
    if (root.hasAttribute("data-drawing")) await new Promise((done) => new MutationObserver((_, seen) => root.hasAttribute("data-drawing") || (seen.disconnect(), done())).observe(root, { attributeFilter: ["data-drawing"] }));
    await document.fonts.ready;
    ${hide === "scene" ? `for (const e of document.querySelectorAll("body *")) e.style.visibility = "hidden"; for (const c of document.querySelectorAll("canvas")) c.style.visibility = "visible";` : ""}
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  })()` }, 61_000)), `${url}: not drawn (still loading?)`, 60_000);
  if (drawn.exceptionDetails) throw new Error(`${url}: its drawn check failed: ${drawn.exceptionDetails.exception?.description ?? drawn.exceptionDetails.text}`);
  return { send, close: () => (ws.close(), fetch(`http://127.0.0.1:${port}/json/close/${target.id}`)) };
}
