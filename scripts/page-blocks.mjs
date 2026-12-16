// The blocks home.mjs and blog.mjs keep written into every page, inline: its fallback fonts, the craft rules, the motion
// curves, the reader's place kept while it builds, the launch tag's app, `answered`, and the modules it loads, preloaded,
// each between its own markers.
// One builder (`withBlocks`), so a page written by either is as the other would leave it. home.mjs writes them into every
// page and checks them; blog.mjs writes them into the pages it makes.
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(REPO, "website");

/** A tag's attributes, as HTML reads them: in any order, quoted either way or not at all. */
const attributes = (/** @type {string} */ tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(([, key, a, b, c]) => [key.toLowerCase(), a ?? b ?? c]));
/** The page's tags of a name, each its attributes. */
export const tags = (/** @type {string} */ page, /** @type {string} */ name) => [...page.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "gi"))].map(([, inside]) => attributes(inside));
/** A page's launch tag (the script of /assets/launch/launch.js, on a line of its own): its attributes, its indent, and
 * where its line ends. */
export const launchOf = (/** @type {string} */ page) => {
  for (const line of page.matchAll(/^( *)<script\b([^>]*)><\/script>\n/gm)) {
    const tag = attributes(line[2]);
    if (tag.src?.includes("/launch.js")) return { tag, indent: line[1], end: /** @type {number} */ (line.index) + line[0].length };
  }
};
// ── Metric-matched local faces, kept inline while the web fonts load ──

// (scripts/fallback-fonts.py measures every face the pages declare (a font file with its weights, stretches and style)
// into scripts/fallback-fonts.json; this writes each page's faces' bands into it as "<family> Fallback" faces, and fails
// while a page declares a face the table doesn't hold as it is now.)
export const FALLBACKS = JSON.parse(readFileSync(join(REPO, "scripts", "fallback-fonts.json"), "utf8"));
export const REMAKE = "run uv run scripts/fallback-fonts.py";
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
export const withoutFallbacks = (/** @type {string} */ page) => withSheets(page).join("\n").replace(/\/\* fallback fonts \*\/[\s\S]*\/\* \/fallback fonts \*\//, "");
/** A page's faces, each with the characters its fallback may hold: once the web fonts load, a family's fallback is
 * left only what its files lack, and where a stack passes on from it to another web family, that family should draw
 * them, so the fallback claims the family's own characters (undefined when the table lacks them); elsewhere all. */
export const pageFaces = (/** @type {string} */ page) => {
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
// ── The craft rules every page has (balanced headings, pretty text, equal-width digits, a place kept while it builds), inline like the fallback fonts: no request ──

// (`html body` is more specific than any page's `body { font: … }`, which resets font-variant-numeric, so the digits rule
// wins wherever it sits; an element's own `font:` shorthand resets it again, and ui-checks' digits check finds those.)
// (The controls rule has no comment in the page, whose first load is budgeted in bytes: Safari's long press selects a control's
// words and opens Copy and Look Up, on an iPad over Bedrock's Supply button, and a rule on each page was one more to forget.
// Zero specificity, so a page's own `user-select: text` wins. Prefixed because no iOS Safari takes plain `user-select`, and
// macOS Safari only from 27.3: MDN browser-compat-data, css.properties.user-select.)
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
      :where(button, [role="button"], [role="tab"], [role="slider"], [role="switch"], summary, select) {
        -webkit-user-select: none;
        user-select: none;
      }
      /* While a page builds (data-drawing on its root, until what it reads is drawn), the place put back on a reload or a
         Back holds by the pixel: what lands above it a moment later would carry it down the page through scroll anchoring,
         and the built page is laid out as the one the reader left, so the same pixel is the same place. */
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

// (The browser's own restore can't keep it: it puts the place back once, early, while the page is still short of the rows
// that land later, and it never waits for a view a page draws again after a step Back. So the page restores it itself
// (`scrollRestoration = "manual"`, which history entries the page makes inherit), kept in one store: sessionStorage under the
// entry's key, which a reload and a Back keep (WebKit's Back to a page it loads again can hand the page no history state,
// measured in 2046042d5). The key is the Navigation API's, else (Firefox ESR, which Mullvad Browser is built on) one in the
// entry's state. Where storage is refused, the place goes in the entry's state too, with the browser's restore left on for
// the Back that state misses: a reload on a growing page still lands where the reader was. Pages make entries and redraw
// on a Back through `entryPlace`. Not the Navigation API's intercept({ scroll: "manual" }) and scroll(): it restores once,
// when told, so a page growing after would still need the hold, and Firefox ESR has no Navigation API.)
const placeKept = `<!-- place -->
    <script>
      // Written into the page by home.mjs. The page puts the reader's place back itself, kept for each history entry as a
      // scroll ends and as the page is hidden. While it builds it holds that place (else the section its address names) on
      // each change of its size, until the reader moves or the page, built, has stood still.
      {
        // (Storage refused, as Chromium does when site data is blocked: the place is kept in the entry's own state, and the
        // browser's own restore stays on beside the hold, for a Back WebKit gives no state at first.)
        let store;
        try { store = sessionStorage; history.scrollRestoration = "manual"; } catch {}
        const root = document.documentElement, building = () => root.hasAttribute("data-drawing"), nav = window.navigation;
        const newKey = () => String(Math.random()), keyInState = !store || !nav;
        const entryKey = () => (!keyInState && nav.currentEntry?.key) || history.state?.placeKey || (history.replaceState({ ...history.state, placeKey: newKey() }, ""), history.state.placeKey);
        // (The entry last arrived at, not the one current when hidden: WebKit hides a page a Back leaves with the next one current.)
        let key = entryKey(), heldAt, holding, quiet;
        const kept = () => { const n = store ? store.getItem("place " + key) : history.state?.place; return n == null ? undefined : +n; };
        const keep = (top) => (store ? store.setItem("place " + key, top) : history.state?.place === top || history.replaceState({ ...history.state, place: top }, ""));
        const aim = () => (heldAt === undefined ? document.querySelector(":target")?.scrollIntoView({ behavior: "instant" }) : scrollTo({ top: heldAt, behavior: "instant" }));
        const release = () => { holding?.abort(); holding = undefined; sized.disconnect(); clearTimeout(quiet); };
        // (Let go once built and a second at its place with no change of size, or 30 s short of it: a read that's slow.)
        const settle = () => { clearTimeout(quiet); quiet = setTimeout(() => (building() ? settle() : release()), heldAt === undefined || Math.abs(scrollY - heldAt) < 1 ? 1000 : 30_000); };
        const sized = new ResizeObserver(() => (aim(), settle()));
        const hold = (at) => {
          release();
          heldAt = at;
          if (at === undefined && !location.hash) return;
          holding = new AbortController();
          for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, release, { passive: true, signal: holding.signal });
          sized.observe(root);
        };
        // (A link to the address the page has, or to the section it names already, replaces its entry and keeps its key and
        // state: the place kept is the replaced one's.)
        const forget = () => (store ? store.removeItem("place " + key) : history.replaceState({ ...history.state, place: undefined }, ""));
        if (nav?.activation?.navigationType === "replace") forget();
        hold(kept());
        // An entry arrived at, by a step or a link of the page's own (popstate is fired for both): its place, else its section,
        // else its top (nothing kept: it was never scrolled). Held while the page builds; else put back once, in the frame after
        // its listeners drew it, as the browser would, so a page's own frame after that still wins (choice.js).
        addEventListener("popstate", () => {
          // (The same key: a replace, as above. A step always arrives at another entry.)
          const left = key;
          key = entryKey();
          if (key === left) forget();
          const at = kept() ?? (location.hash ? undefined : 0);
          if (building()) return hold(at);
          heldAt = at;
          requestAnimationFrame(aim);
        });
        // (Shown again from the back-forward cache: held too, so the scroll end iOS fires then, reading 0 for a moment, keeps nothing.)
        addEventListener("pageshow", (event) => event.persisted && hold(kept()));
        // (Not while it holds: what it holds is the place. Nor hidden while it builds: WebKit hides it after failing its cancelled
        // reads; nor, storage refused, into the next entry's state, current in WebKit's hide above.)
        addEventListener("scrollend", () => holding || keep(scrollY));
        document.addEventListener("visibilitychange", () => document.hidden && !holding && !building() && (store || history.state?.placeKey === key) && keep(scrollY));
        window.entryPlace = {
          // An entry the page makes (at url, else the address it has) that starts at the place top, pushed, or with replace the
          // current one, its state kept, and state added.
          start(url, top, { replace = false, state = {} } = {}) {
            // (The entry left keeps where the reader is: a scroll stopped by the page's end can end with no scrollend.)
            if (!replace && !holding) keep(scrollY);
            release();
            // (Storage refused, the place goes in the state the one write makes.)
            history[replace ? "replaceState" : "pushState"]({ ...(replace && history.state), ...state, ...(keyInState && !replace && { placeKey: newKey() }), ...(!store && { place: top }) }, "", url);
            key = entryKey();
            store?.setItem("place " + key, top);
          },
          // A step Back to a view the page draws again, called from its popstate listener: the page is building again, held at
          // the entry's place as on a first build until the page takes data-drawing off. The place, 0 for an entry never
          // scrolled, or undefined for the section its address names.
          back() {
            hold(heldAt);
            if (heldAt !== undefined) root.setAttribute("data-drawing", "");
            return heldAt;
          },
        };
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

// ── Every module the page loads before its scripts run, preloaded in its head ──

// (The browser finds a page's modules one level of imports a round trip: on a slow link /exposed/'s 45 took five, 2.4 s
// before its first read. Listed in the head, they're asked for at once. Static imports only, so nothing is asked for that
// the page wouldn't load anyway: an import() loads when it's called. A page that calls one at once names that module in
// a modulepreload link of its own, and the block lists what it imports. At low priority, so over HTTP/2 the browser holds
// them while what the first paint waits on loads: at their own, a blog post's first paint came 0.5 s later and Studio's
// 1.7 s; low, as soon as before, which costs /exposed/'s first number 0.3 s of the 1.1 s they gain it. HTTP/1.1 has no
// priority, so there they share the line with it: on a 3G iPhone Studio's first paint went 4.8 -> 9.7 s, its chart no
// sooner; over HTTP/2 the same phone drew its chart 12.7 -> 8.6 s, first paint unchanged.)
const transpiler = new Bun.Transpiler({ loader: "js" });
/** A site file as a page or module names it: from the site's root, or from the folder of `from`, its own file. An
 * import's specifier must start with /, ./ or ../ (a bare name is refused by the browser); a tag's URL may be any
 * relative one. @param {string} name @param {string} from @param {boolean} imported */
const siteFile = (name, from, imported) => {
  const where = `${relative(SITE, from)} names ${name}`;
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(name)) throw new Error(`${where}: not a site file`);
  if (imported && !/^\.{0,2}\//.test(name)) throw new Error(`${where}: a bare name, which the browser refuses: write ./${name} or /…/${name}`);
  // (A query or hash names another module than the file, which the list, made of files, would miss.)
  if (/[?#]/.test(name)) throw new Error(`${where}: a module named with a query or hash`);
  return name.startsWith("/") ? join(SITE, name) : resolve(dirname(from), name);
};
/** The page's own modulepreload links (outside its modules block): the modules it calls import() for at once. */
const ownPreloads = (/** @type {string} */ page, /** @type {string} */ file) =>
  tags(page.replace(/<!-- modules -->[\s\S]*?<!-- \/modules -->/, ""), "link").filter(({ rel }) => rel === "modulepreload").map(({ href }) => {
    if (!href) throw new Error("has a modulepreload link with no href");
    return siteFile(href, file, false);
  });
/**
 * The site's modules loaded from `roots` before they run, roots first, then what those import statically, and so on, in
 * the order the browser finds them, each once, by path from the site's root.
 * @param {string[]} roots files
 */
const loaded = (roots) => {
  const found = new Set(roots);
  // (A Set iterated while it grows: each module's imports after every module found before it.)
  for (const at of found) {
    let text;
    try { text = readFileSync(at, "utf8"); }
    catch (error) { throw new Error(`loads ${relative(SITE, at)}: ${/** @type {Error} */ (error).message}`); }
    for (const { path, kind } of transpiler.scanImports(text)) if (kind === "import-statement") found.add(siteFile(path, at, true));
  }
  const outside = [...found].find((at) => !at.startsWith(SITE + "/"));
  if (outside) throw new Error(`loads ${outside}: not a site file`);
  return [...found].map((at) => `/${relative(SITE, at)}`);
};
/** The modules the page's module scripts name: each script tag's own (`src`), and what an inline one imports. */
const scriptRoots = (/** @type {string} */ page, /** @type {string} */ file) => {
  /** @type {string[]} */
  const tagged = [], imported = [];
  for (const [, inside, body] of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const { type, src } = attributes(inside);
    if (type !== "module") continue;
    if (src) tagged.push(siteFile(src, file, false));
    else for (const { path, kind } of transpiler.scanImports(body)) if (kind === "import-statement") imported.push(siteFile(path, file, true));
  }
  return { tagged, imported };
};
/** The page's modules block: what its module scripts and its own links' modules load, but a script tag's own module (the
 * browser finds the tag itself, and a low preload would hold it at low) and those links'. Null if none. A link of the
 * page's own for a module its scripts load would be a second list of it: an error. */
const modulesBlock = (/** @type {string} */ page, /** @type {string} */ file) => {
  const { tagged, imported } = scriptRoots(page, file), own = ownPreloads(page, file), path = (/** @type {string} */ at) => `/${relative(SITE, at)}`;
  const reached = loaded([...tagged, ...imported]), twice = own.map(path).find((href) => reached.includes(href));
  if (twice) throw new Error(`preloads ${twice} itself, which its scripts load: delete that link (its script tag or its modules block asks for it)`);
  const named = new Set([...tagged, ...own].map(path));
  const listed = [...new Set([...reached, ...loaded(own)])].filter((href) => !named.has(href));
  return listed.length ? [`<!-- modules -->`, ...listed.map((href) => `<link rel="modulepreload" fetchpriority="low" href="${href}" />`), `<!-- /modules -->`].join("\n    ") : null;
};

// ── The blocks home.mjs and blog.mjs write into pages ──

// (Each its markers (a CSS comment unless said), its text for the page (null: nothing to write there), whether a page
// without it takes it, and where it goes then (null: nowhere to). Each replaced whole wherever its markers are, so a
// page holds exactly one opening marker and one closing marker after it, or the run stops at it rather than cut what
// lies between.)
const atFirstStyle = (/** @type {string} */ page, /** @type {string} */ block) => (/<style>/.test(page) ? page.replace(/<style>\n?/, (tag) => `${tag}      ${block}\n`) : null);
// (A page that builds after it loads, unless it keeps its own place: Studio's gallery's.)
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
  {
    // (In the head after what the first paint waits on (its stylesheets, fonts and launch block), else the charset, and as
    // early as that: the browser asks for what it has read of the page, and at the head's end, past /exposed/'s 800 lines
    // of style, the first number came 0.1 s later. Past launch.js, which WebKit's parser waits on before it reads a link
    // past it: one small script's round trip, measured in Studio's numbers above, against holding launch.js behind them.)
    name: "modules", marks: ["<!-- modules -->", "<!-- /modules -->"], text: modulesBlock, wanted: (/** @type {string} */ page, /** @type {string} */ file) => modulesBlock(page, file) !== null,
    place: (/** @type {string} */ page, /** @type {string} */ block) => {
      const after = [...page.slice(0, page.indexOf("</head>")).matchAll(/^ *(?:<!-- \/launch -->|<meta charset="utf-8" \/>|<link\b([^>]*)>)\n/gm)]
        .filter(([, link]) => { if (link === undefined) return true; const { rel, as } = attributes(link); return rel === "stylesheet" || (rel === "preload" && as === "font"); }).at(-1);
      if (!after) return null;
      const end = /** @type {number} */ (after.index) + after[0].length;
      return page.slice(0, end) + `    ${block}\n` + page.slice(end);
    },
  },
];

/** The names of the blocks, in the order they're written. */
export const BLOCK_NAMES = BLOCKS.map(({ name }) => name);

/**
 * A page with every block it holds or takes written as it is now, and what stopped one.
 * @param {string} page
 * @param {string} file its path, which the names in it start from
 * @returns {{ page: string, problems: string[] }}
 */
export function withBlocks(page, file) {
  /** @type {string[]} */
  const problems = [];
  let now = page;
  for (const { name, marks: [open, close] = [`/* ${name} */`, `/* /${name} */`], text, wanted, place } of BLOCKS) {
    const from = now.indexOf(open), to = now.indexOf(close);
    let block, wants;
    try {
      block = text(now, file);
      wants = wanted(now, file);
    }
    catch (error) { problems.push(`its ${name}: ${/** @type {Error} */ (error).message}`); continue; }
    if (from < 0 && to < 0) {
      if (wants) now = (block !== null && place(now, block)) || (problems.push(`nowhere to write its ${name}`), now);
    } else if (from < 0 || to < from || now.split(open).length !== 2 || now.split(close).length !== 2) {
      problems.push(`needs exactly one "${open}" and one "${close}" after it`);
    } else if (block === null) problems.push(`holds "${open}" with nothing to write there`);
    else now = now.slice(0, from) + block + now.slice(to + close.length);
  }
  // (choice.js starts the entries it makes through the place block's `entryPlace`: a page that imports it where the block isn't written throws at its first choice.)
  if (/import\(\s*["'][^"']*assets\/lines\/choice\.js["']/.test(now) && !keepsPlace(now)) problems.push(`imports assets/lines/choice.js, which needs the place block this page gets none of`);
  return { page: now, problems };
}
