// The blog, from its posts: one file each, blog/posts/<slug>.html, whose <article> carries everything known about it.
// From the posts alone this checks every number they quote against the server, then writes everything else:
//
//   website/blog/<slug>/index.html   the article page: its head (title, description from the summary, canonical, og and
//                                    twitter tags, published and modified times), the post laid out, drawn by blog.js
//   website/blog/<slug>/panel.html   its X panel (480×600): the lead chart as written on its day, from the chain's start
//   website/blog/index.html          the index, newest first
//   website/blog/feed.xml            the Atom feed
//   website/blog/sitemap.xml         every blog address with its lastmod (robots.txt names it)
//
//   bun scripts/blog.mjs [server]          checks every post's numbers, then writes the pages
//   bun scripts/blog.mjs --check [server]  fails if a number or a page isn't what it'd be now
//
// Each page's inline <style> is home.mjs's (its fallback faces and craft rules, written into every page): kept as found,
// so run bun scripts/home.mjs after a new post.
//
// A post, in HTML's own elements (a new post or an update touches this one file):
//
//   <article data-kind="article">                 article or daily
//   <h1>Title</h1>
//   <time datetime="2026-12-12" class="published" data-block="979805">Dec 12, 2026</time>   the day and the block it was written at
//   <p class="summary">One or two sentences.</p>
//   <ul class="updates"><li><time datetime="2026-12-14">Dec 14</time> What changed.</li></ul>   newest first
//   <bitview-chart …>…</bitview-chart>            the lead chart, first
//   …the post: <p>, <h2> (each starts a part), <bitview-chart>…
//   </article>
//
// "Since written" reads from the published date and the lead chart's claim; an update never moves it. In the post,
// <data value-of="id@YYYY-MM-DD" format="pct"> is a served series' value at a day, and "id@YYYY-MM-DD..YYYY-MM-DD" its
// change between two days, "id@YYYY-MM-DD..YYYY-MM-DD~9" the median of its 9-day changes ending on each day of that span
// (days closed before the post's); at the published day it's the value at the post's block, as written (that day was still running); its text must be the value as that format writes it (website/blog/format.js), or the run
// fails saying what it should read. <bitview-chart series="id id…" from="YYYY-MM-DD" format="pct" label="…"> is a chart
// of served series; its text is the claim the chart makes. The lead chart's claim writes its first series' value on the
// published day (the panel's headline and end tag, and where "since written" starts); its `called` is what that line
// calls the series ("the share"); its `note`, a change the post writes, is said at the right edge where it ends, a
// leader down to where it starts; its `closeup`, a day, adds a second panel of the same line from that day. The summary
// is the page's description: 155 characters at most.
// A <!-- TODO-FACT: … --> is listed on each run.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format, parseValueOf, written } from "../website/blog/format.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = join(REPO, "blog", "posts"), BLOG = join(REPO, "website", "blog");
const ORIGIN = "https://bitview.space";
const args = process.argv.slice(2), check = args.includes("--check");
const SERVER = args.find((arg) => !arg.startsWith("--")) ?? ORIGIN;
const KINDS = ["article", "daily"];
const DAY = /^\d{4}-\d\d-\d\d$/;
const ABOUT = "What's new or unusual on the Bitcoin chain, every number a live series.";
/** Words a minute, for the meta line's reading time. */
const PACE = 230;

/** What's wrong, all of it, said at the end. @type {string[]} */
const problems = [];

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** HTML's text, its entities read once (escape writes them again). @param {string} html */
const plain = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** "Dec 12, 2026", or "Dec 12" without its year. @param {string} date @param {boolean} [year] */
const day1 = (date, year = true) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }), timeZone: "UTC" });
/** A tag's attributes. @param {string} tag */
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));

/**
 * A post, read from its file's <article>.
 * @param {string} file
 */
function read(file) {
  const path = `blog/posts/${file}`, html = readFileSync(join(REPO, path), "utf8"), slug = file.slice(0, -".html".length);
  const wrong = (/** @type {string} */ what) => problems.push(`${path}: ${what}`);
  const m = /^<article data-kind="([^"]*)">\s*<h1>([\s\S]*?)<\/h1>\s*<time datetime="([^"]*)" class="published" data-block="(\d+)">([^<]*)<\/time>\s*<p class="summary">([\s\S]*?)<\/p>\s*<ul class="updates">([\s\S]*?)<\/ul>([\s\S]*)<\/article>\s*$/.exec(html);
  if (!m) throw new Error(`${path}: not <article data-kind>, <h1>, <time class="published" data-block>, <p class="summary">, <ul class="updates">, the post, </article>`);
  const [, kind, h1, published, blockText, publishedText, summary, list, body] = m, block = Number(blockText);
  const updates = [...list.matchAll(/<li>\s*<time datetime="([^"]*)">([^<]*)<\/time>([\s\S]*?)<\/li>/g)].map(([, date, text, note]) => ({ date, text, note: plain(note) }));
  // (The summary is the page's description, which search shows cut past about 155 characters.)
  if (plain(summary).length > 155) wrong(`the summary is ${plain(summary).length} characters; a description is cut past 155`);
  if (!/^[a-z0-9-]+$/.test(slug)) wrong(`its name "${slug}" isn't an address (a-z, 0-9, -)`);
  if (!KINDS.includes(kind)) wrong(`kind "${kind}" isn't one of ${KINDS.join(", ")}`);
  if (!DAY.test(published)) wrong(`published "${published}" isn't YYYY-MM-DD`);
  else if (publishedText !== day1(published)) wrong(`<time class="published"> should read "${day1(published)}"`);
  for (const [i, u] of updates.entries()) {
    if (!DAY.test(u.date) || u.date < published) wrong(`update "${u.date}" isn't a YYYY-MM-DD on or after ${published}`);
    else if (u.text !== day1(u.date, false)) wrong(`update ${u.date}'s <time> should read "${day1(u.date, false)}"`);
    if (i && u.date > updates[i - 1].date) wrong(`updates aren't newest first (${u.date} after ${updates[i - 1].date})`);
    if (!u.note) wrong(`update ${u.date} says nothing`);
  }
  for (const [, said] of body.matchAll(/\bblock ([\d,]+)/g)) if (said !== block.toLocaleString("en-US")) wrong(`the post says block ${said}, but it was written at block ${block.toLocaleString("en-US")}`);
  // (Its blocks, each a top-level element; nothing else but space and comments between them.)
  const blocks = [...body.matchAll(/<([a-z][\w-]*)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map(([whole, tag, attrs, inner]) => ({ whole, tag, attrs: attributes(attrs), inner }));
  const left = blocks.reduce((rest, b) => rest.replace(b.whole, ""), body).replace(/<!--[\s\S]*?-->/g, "").trim();
  if (left) wrong(`text outside a block: "${left.slice(0, 60)}"`);
  const lead = blocks[0];
  if (lead?.tag !== "bitview-chart") throw new Error(`${path}: the post doesn't start with its lead <bitview-chart>`);
  const id = lead.attrs.series?.split(" ")[0] ?? "";
  const claim = /<data value-of="([^"]*)" format="([^"]*)">([^<]*)<\/data>/.exec(lead.inner);
  if (claim?.[1] !== `${id}@${published}`) wrong(`the lead chart's claim doesn't write ${id}@${published}`);
  if (!lead.attrs.called) wrong("the lead chart has no called (what \"since written\" calls its series)");
  const datas = new Map([...body.matchAll(/<data value-of="([^"]*)" format="([^"]*)">([^<]*)<\/data>/g)].map(([, spec, fmt, text]) => [spec, { fmt, text }]));
  let note = null;
  if (lead.attrs.note) {
    const said = datas.get(lead.attrs.note), { from, to, span } = parseValueOf(lead.attrs.note);
    if (!said || !to || span) wrong(`the lead chart's note "${lead.attrs.note}" isn't a change the post writes`);
    else {
      const v = written(said.text), size = Math.abs(v), days = (Date.parse(to) - Date.parse(from)) / 864e5;
      // (Short as the axis writes it, the unit kept: −834k BTC.)
      const short = said.fmt.endsWith("btc") ? `${v < 0 ? "−" : "+"}${size >= 1e6 ? `${+(size / 1e6).toFixed(2)}M` : `${Math.round(size / 1e3)}k`} BTC` : said.text;
      note = { from, day: to, text: `${short} in ${days} days` };
    }
  }
  return {
    slug, path, html, kind, title: plain(h1), published, block, summary: plain(summary), updates, updated: updates[0]?.date ?? published, blocks,
    lead: { ...lead.attrs, id, then: claim ? written(claim[3]) : NaN, thenText: claim?.[3] ?? "", claim: lead.inner, note },
    minutes: Math.ceil(plain(body).split(" ").length / PACE),
  };
}

const posts = readdirSync(POSTS).filter((file) => file.endsWith(".html")).map(read)
  .sort((a, b) => b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug));
const slugs = new Set(posts.map((p) => p.slug));
for (const entry of readdirSync(BLOG, { withFileTypes: true }))
  if (entry.isDirectory() && !slugs.has(entry.name)) problems.push(`website/blog/${entry.name}/: no post blog/posts/${entry.name}.html (a post taken away? delete its folder)`);

/** A file as it should read now: written, or under --check a problem. @param {string} path @param {string} text */
function put(path, text) {
  const file = join(REPO, path);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") === text) return;
  if (check) problems.push(`${path} isn't the posts now: run bun scripts/blog.mjs`);
  else (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, text), console.log(`${path} written`));
}
/**
 * What home.mjs writes into a page, as it left it: its inline <style> (fallback faces, craft rules; empty for a new
 * page) and its place-keeping script (it writes one into a page that builds, data-drawing on its root), or nothing.
 * @param {string} path
 */
const homeBlocks = (path) => {
  const page = existsSync(join(REPO, path)) ? readFileSync(join(REPO, path), "utf8") : "";
  const place = /\n {4}<!-- place -->[\s\S]*?<!-- \/place -->/.exec(page)?.[0] ?? "";
  return { style: /<style>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? "\n    ", place };
};

// ── Every number a post quotes, against the server ──

/** A served series' answer by `index` (day1 or height) from `start`. @param {string} id @param {number} [start] @param {number} [end] @param {string} [index] */
async function get(id, start = 0, end, index = "day1") {
  const url = `${SERVER}/api/series/${id}/${index}?start=${start}${end === undefined ? "" : `&end=${end}`}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
/** The day1 position of each date, from the server's date series; its last day is still running. */
const dates = /** @type {string[]} */ ((await get("date")).data), days = new Map(dates.map((date, i) => [date, i])), running = dates.at(-1);
/** @type {Map<string, Promise<number>>} */
const values = new Map();
/**
 * A series' value at a day's close, or at a block when given (a post's own day, still running when it was written), once each.
 * @param {string} id @param {string} date @param {number} [block]
 */
const at = (id, date, block) => {
  const key = `${id}@${date}${block === undefined ? "" : `#${block}`}`;
  if (!values.has(key)) {
    const i = days.get(date);
    if (i === undefined) throw new Error(`${key}: no such day on ${SERVER}`);
    if (block === undefined && date === running) throw new Error(`${key}: ${date} is still running on ${SERVER}; a post quotes closed days, or its own block`);
    values.set(key, (block === undefined ? get(id, i, i + 1) : get(id, block, block + 1, "height")).then(({ data: [v] }) => {
      if (typeof v !== "number") throw new Error(`${key}: no value on ${SERVER}`);
      return v;
    }));
  }
  return /** @type {Promise<number>} */ (values.get(key));
};

/**
 * A series' `span`-day changes, one ending on each day from `from` to `to`: their median, or with `least` the least of
 * them, said with the day its window ends.
 * @param {string} id @param {string} from @param {string} to @param {number} span @param {boolean} least
 */
async function windows(id, from, to, span, least) {
  const a = days.get(from), b = days.get(to), spec = `${id}@${from}..${to}~${span}${least ? "min" : ""}`;
  if (a === undefined || b === undefined || a < span) throw new Error(`${spec}: no such days on ${SERVER}`);
  const { data } = await get(id, a - span, b + 1);
  if (data.length !== b + 1 - (a - span) || data.some((/** @type {unknown} */ v) => typeof v !== "number")) throw new Error(`${spec}: a day without a value on ${SERVER}`);
  const changes = data.slice(span).map((/** @type {number} */ v, /** @type {number} */ i) => ({ v: v - data[i], end: dates[a + i] }));
  if (least) {
    const low = changes.reduce((x, y) => (y.v < x.v ? y : x));
    console.log(`${spec}: the largest fall is ${Math.round(low.v).toLocaleString("en-US")}, in the window ending ${low.end}`);
    return low.v;
  }
  const sorted = changes.map((c) => c.v).sort((x, y) => x - y), n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

for (const post of posts) {
  // (The block is in its published day, as the server bins blocks into days: from that day's first block to the next's.)
  const i = days.get(post.published), first = i === undefined ? [] : (await get("first_height", i, i + 2)).data;
  if (!(first[0] <= post.block && !(first[1] <= post.block))) problems.push(`${post.path}: block ${post.block} isn't in ${post.published} (its blocks: ${first[0]} to ${first[1] === undefined ? "now" : first[1] - 1})`);
  /** @param {string} id @param {string} date */
  const asWritten = (id, date) => at(id, date, date === post.published ? post.block : undefined);
  for (const [, todo] of post.html.matchAll(/<!-- TODO-FACT: ([\s\S]*?) -->/g)) console.log(`${post.path}: TODO-FACT ${todo}`);
  for (const [whole, spec, fmt, text] of post.html.matchAll(/<data value-of="([^"]*)" format="([^"]*)">([^<]*)<\/data>/g)) {
    try {
      const { id, from, to, span, least } = parseValueOf(spec);
      if (span && /** @type {string} */ (to) >= post.published) throw new Error(`its windows' days must have closed before ${post.published}`);
      const v = span ? await windows(id, from, /** @type {string} */ (to), span, least) : to ? (await asWritten(id, to)) - (await asWritten(id, from)) : await asWritten(id, from);
      const should = format(fmt)(v);
      if (text !== should) problems.push(`${post.path}: ${whole} should read "${should}"`);
    } catch (error) {
      problems.push(`${post.path}: ${whole}: ${/** @type {Error} */ (error).message}`);
    }
  }
  // (Since written counts from the value at the post's block, not as rounded in its text.)
  post.lead.then = await at(post.lead.id, post.published, post.block);
  const malformed = post.html.match(/<data\b(?![^>]*value-of="[^"]*" format="[^"]*">)[^>]*>/g);
  if (malformed) problems.push(`${post.path}: ${malformed.join(", ")}: a <data> is written <data value-of="…" format="…">`);
}

// ── The pages ──

/** @typedef {ReturnType<typeof read>} Post */

/**
 * A page's head: what it is, how a link to it previews, its faces and style. `image`: its share card, 1200×630.
 * @param {{ path: string, title: string, description: string, url: string, type: "article" | "website", image: string, alt: string, post?: Post }} page
 */
const head = ({ path, title, description, url, type, image, alt, post }) => `<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#101114" media="(prefers-color-scheme: dark)" />
    <title>${escape(title)} · Bitview</title>
    <meta name="description" content="${escape(description)}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" type="application/atom+xml" title="Bitview blog" href="/blog/feed.xml" />
    <meta property="og:type" content="${type}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:site_name" content="Bitview" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:alt" content="${escape(alt)}" />
    <meta name="twitter:card" content="summary_large_image" />
${post ? `    <meta property="article:published_time" content="${post.published}" />
    <meta property="article:modified_time" content="${post.updated}" />
` : ""}    <link rel="icon" type="image/svg+xml" href="/assets/favicon/favicon.svg" />
    <link rel="modulepreload" href="/modules/bitview-client/core.js" />
    <link rel="modulepreload" href="/modules/bitview-charts/index.js" />
    <link rel="preload" href="/assets/fonts/Literata.blog.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/assets/fonts/Fraunces.blog.woff2" as="font" type="font/woff2" crossorigin />
${post ? `    <link rel="preload" href="/assets/fonts/Literata-Italic.blog.woff2" as="font" type="font/woff2" crossorigin />
` : ""}    <link rel="stylesheet" href="/blog/style.css" />
    <style>${homeBlocks(path).style}</style>${homeBlocks(path).place}
  </head>`;

const masthead = (/** @type {boolean} */ onIndex) => `<header><a href="/"><img src="/assets/logo/logo.svg" alt="" />Bitview</a><a class="blog" href="/blog/"${onIndex ? ' aria-current="page"' : ""}>Blog</a></header>`;

/**
 * A chart's figure, as blog.js draws it: its claim (unless `bare`), its plot, its label; its lead-chart note when it has one.
 * @param {Record<string, string>} attrs @param {string} claim @param {{ bare?: boolean, from?: boolean, note?: { from: string, day: string, text: string } | null }} [how]
 */
const figure = (attrs, claim, { bare = false, from = true, note = null } = {}) => {
  const data = { series: attrs.series, ...(from && attrs.from && { from: attrs.from }), format: attrs.format, ...(note && { note: note.text, "note-from": note.from, "note-day": note.day }) };
  const label = escape(attrs.label ?? "");
  return `<figure class="chart" ${Object.entries(data).map(([key, value]) => `data-${key}="${escape(value ?? "")}"`).join(" ")}>${bare || !claim ? "" : `<p class="claim">${claim}</p>`}<div class="plot" role="img" aria-label="${label}"></div>${bare ? "" : `<figcaption>${label}</figcaption>`}</figure>`;
};
/** A chart's close-up: the same line from its `closeup` day, beside it on a wide screen, under it on a phone. @param {Record<string, string>} attrs */
const closeup = (attrs) => attrs.closeup ? `<figure class="chart closeup" data-series="${escape(attrs.series)}" data-from="${attrs.closeup}" data-format="${escape(attrs.format)}"><div class="plot" role="img" aria-label="${escape(attrs.label ?? "")}, since ${day1(attrs.closeup, false)}"></div><figcaption>The same, closer: since ${day1(attrs.closeup, false)}</figcaption></figure>` : "";
const footer = `<footer><p><a href="/blog/feed.xml">Feed</a> · <a href="/">Bitview</a>, open source: code MIT, data CC&nbsp;BY&nbsp;4.0</p></footer>`;
/** The room a "since written" line's live words take once read, held hidden till then so nothing under them moves
 * (so written as blog.js writes them, its non-breaking spaces too, to break where they will). @param {string} words */
const later = (words) => `<span class="now">${words}</span>`;
/** The value a post's lead chart claims on its day, as written, a number tied to its chart. @param {Post} p */
const thenValue = (p) => `<data value-of="${p.lead.id}@${p.published}" format="${p.lead.format}">${p.lead.thenText}</data>`;
const kindName = (/** @type {string} */ kind) => kind[0].toUpperCase() + kind.slice(1);
const updateLine = (/** @type {{ date: string, note: string }} */ u, /** @type {number} */ i) => `<p class="update"${i ? "" : ' id="update"'}><time datetime="${u.date}">Updated ${day1(u.date, false)}</time>: ${escape(u.note)}</p>`;
const cardOf = (/** @type {Post} */ p) => `${ORIGIN}/assets/cards/blog/${p.slug}.jpg`;

for (const p of posts) {
  const path = `website/blog/${p.slug}/index.html`, url = `${ORIGIN}/blog/${p.slug}/`;
  // (Its parts: the lead, then one per <h2>; in each its heading, its chart, then its words.)
  /** @type {{ heading: string, chart: string, words: string[] }[]} */
  const parts = [{ heading: "", chart: "", words: [] }];
  for (const [i, b] of p.blocks.entries()) {
    if (b.tag === "h2") parts.push({ heading: b.whole, chart: "", words: [] });
    else if (b.tag === "bitview-chart" && !parts.at(-1)?.chart) {
      /** @type {any} */ (parts.at(-1)).chart = i ? figure(b.attrs, b.inner) : `<div class="pair">${figure(b.attrs, "", { note: p.lead.note })}${closeup(b.attrs)}</div>`
        + `<p class="since" data-id="${p.lead.id}" data-format="${p.lead.format}" data-then="${p.lead.then}">When this was written, at block ${p.block.toLocaleString("en-US")} on ${day1(p.published, false)}, ${escape(p.lead.called)} stood at ${thenValue(p)}.${later(` It is <b>${p.lead.thenText}</b> now, at the line's end (${day1(p.published, false).replace(" ", "&nbsp;")} so far), down by 0.0 points.`)}</p>`;
    } else if (b.tag === "bitview-chart") throw new Error(`${p.path}: two charts in one part (an <h2> between them makes two)`);
    else parts.at(-1)?.words.push(b.whole);
  }
  parts.at(-1)?.words.push(...p.updates.map(updateLine));
  const meta = [`<time datetime="${p.published}">${day1(p.published)}</time>`, kindName(p.kind), `${p.minutes} min`, ...(p.updates.length ? [`<a class="to-update" href="#update">Updated ${day1(p.updated, false)}</a>`] : [])].join(" · ");
  put(path, `<!doctype html>
<html lang="en" data-drawing>
  ${head({ path, title: p.title, description: p.summary, url, type: "article", image: cardOf(p), alt: p.lead.label, post: p })}
  <body>
    <div class="page">
      ${masthead(false)}
      <main>
        <div class="top"><p class="meta">${meta}</p><h1>${escape(p.title)}</h1></div>
        <article id="post">
${parts.map((part) => `          <section class="part">${part.heading}${part.chart}<div class="words">${part.words.join("")}</div></section>\n`).join("")}        </article>
        <p class="ids">Every chart above is drawn live from served series; underlined numbers point the chart above them at their day.</p>
      </main>
      ${footer}
    </div>
    <script type="module">
      import { article } from "/blog/blog.js";
      await article();
    </script>
  </body>
</html>
`);

  // (The X panel: the post as written on its day, from the chain's start, ending there at the written values.)
  put(`website/blog/${p.slug}/panel.html`, `<!doctype html>
<html lang="en" data-drawing>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=480" />
    <meta name="robots" content="noindex" />
    <title>Panel: ${escape(p.title)} · Bitview</title>
    <link rel="preload" href="/assets/fonts/Literata.blog.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/assets/fonts/Fraunces.blog.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/blog/style.css" />${homeBlocks(`website/blog/${p.slug}/panel.html`).place}
  </head>
  <body>
    <div class="x" data-date="${p.published}">${figure(p.lead, p.lead.claim, { from: false, note: p.lead.note }).replace("</figure>", `<p class="foot"><span>${day1(p.published)}</span><span class="brand"><img src="/assets/logo/logo.svg" alt="" />bitview.space</span></p></figure>`)}</div>
    <script type="module">
      import { panel } from "/blog/blog.js";
      await panel();
    </script>
  </body>
</html>
`);
}

// ── The index: newest first, the newest with its lead chart, the others with a word-sized line of it ──

const indexPath = "website/blog/index.html";
put(indexPath, `<!doctype html>
<html lang="en" data-drawing>
  ${head({ path: indexPath, title: "Blog", description: ABOUT, url: `${ORIGIN}/blog/`, type: "website", image: `${ORIGIN}/assets/cards/blog.jpg`, alt: "Bitview's blog: what the chain did, and what it did since" })}
  <body>
    <div class="page index">
      ${masthead(true)}
      <main>
        <h1>What the chain did, and what it did since</h1>
        <ul class="stream">
${posts.map((p, i) => `          <li${i ? "" : ' class="lead"'} data-from="${p.lead.from ?? ""}"><p class="meta"><time datetime="${p.published}">${day1(p.published)}</time> · ${kindName(p.kind)}</p><h2><a class="t" href="/blog/${p.slug}/">${escape(p.title)}</a></h2>${p.updates.slice(0, 1).map(updateLine).join("").replace(' id="update"', "")}${i ? '<span class="spark"></span>' : figure(p.lead, "", { bare: true, note: p.lead.note })}<p class="then" data-id="${p.lead.id}" data-format="${p.lead.format}" data-then="${p.lead.then}">Written ${day1(p.published, false)} at ${i ? `<b>${p.lead.thenText}</b>` : thenValue(p)}${later(`; now <b>${p.lead.thenText}</b> (${day1(p.published, false).replace(" ", "&nbsp;")} so far), −0.0 pt.`)}</p></li>\n`).join("")}        </ul>
      </main>
      ${footer}
    </div>
    <script type="module">
      import { index } from "/blog/blog.js";
      await index();
    </script>
  </body>
</html>
`);

// ── The feed (Atom): every post, its kind a category, updated by its latest update ──

const stamp = (/** @type {string} */ date) => `${date}T00:00:00Z`;
const latest = posts.map((p) => p.updated).sort().at(-1) ?? "1970-01-01";
put("website/blog/feed.xml", `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>Bitview blog</title>
<subtitle>${escape(ABOUT)}</subtitle>
<id>${ORIGIN}/blog/</id>
<link rel="alternate" type="text/html" href="${ORIGIN}/blog/" />
<link rel="self" type="application/atom+xml" href="${ORIGIN}/blog/feed.xml" />
<updated>${stamp(latest)}</updated>
<author><name>Bitview</name></author>
${posts.map((p) => `<entry>
<title>${escape(p.title)}</title>
<id>${ORIGIN}/blog/${p.slug}/</id>
<link rel="alternate" type="text/html" href="${ORIGIN}/blog/${p.slug}/" />
<published>${stamp(p.published)}</published>
<updated>${stamp(p.updated)}</updated>
<category term="${p.kind}" />
<summary>${escape(p.summary)}${p.updates.map((u) => ` Updated ${u.date}: ${escape(u.note)}`).join("")}</summary>
</entry>
`).join("")}</feed>
`);

// ── The sitemap: the index (changed with its newest update) and every post, each at its latest update ──

put("website/blog/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${ORIGIN}/blog/</loc><lastmod>${latest}</lastmod></url>
${posts.map((p) => `<url><loc>${ORIGIN}/blog/${p.slug}/</loc><lastmod>${p.updated}</lastmod></url>\n`).join("")}</urlset>
`);

// (Each post's share card is made by the share-card pipeline, not here; said while one is missing.)
for (const p of posts) if (!existsSync(join(REPO, "website", cardOf(p).slice(ORIGIN.length)))) console.log(`${p.slug}: no share card yet at ${cardOf(p).slice(ORIGIN.length)} (its og:image)`);

if (problems.length) {
  console.error(problems.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
}
console.log(`${posts.length} posts, every number as the server reads it`);
