// The blog, from its posts: one file each, website/blog/<slug>/index.html, whose <article> carries everything known
// about it. Parked until the owner picks the look: for now it reads every post, checks each number it quotes against
// the server, writes each post's head and the Atom feed. The index pages, the sitemap's lastmod and the X panels come
// with the look.
//
//   bun scripts/blog.mjs [server]          checks every post's numbers, then writes the heads and website/blog/feed.xml
//   bun scripts/blog.mjs --check [server]  fails if a number, a head or the feed isn't what it'd be now
//
// A post, in HTML's own elements (a new post or an update touches this one file):
//
//   <article data-kind="article">                 article or daily
//   <h1>Title</h1>
//   <time datetime="2026-12-12" class="published">Dec 12, 2026</time>
//   <p class="summary">One or two sentences.</p>
//   <ul class="updates"><li><time datetime="2026-12-14">Dec 14</time> What changed.</li></ul>   newest first
//   …the post…
//
// "Since written" reads from the published date; an update never moves it. In the post, <data value-of="id@YYYY-MM-DD"
// format="pct"> is a served series' value at a day, and "id@YYYY-MM-DD..YYYY-MM-DD" its change between two days; its
// text must be the value as that format writes it (website/blog/format.js), or the run fails saying what it should
// read. <bitview-chart series="id id…" from=… mark=… format=…> is a chart of served series; its text is the claim the
// chart makes. A <!-- TODO-FACT: … --> is listed on each run.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format, parseValueOf } from "../website/blog/format.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const BLOG = join(REPO, "website", "blog");
const ORIGIN = "https://bitview.space";
const args = process.argv.slice(2), check = args.includes("--check");
const SERVER = args.find((arg) => !arg.startsWith("--")) ?? ORIGIN;
const KINDS = ["article", "daily"];
const DAY = /^\d{4}-\d\d-\d\d$/;

/** What's wrong, all of it, said at the end. @type {string[]} */
const problems = [];

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (/** @type {string} */ html) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/**
 * A post, read from its file's <article>.
 * @param {string} slug
 */
function read(slug) {
  const path = `website/blog/${slug}/index.html`, html = readFileSync(join(REPO, path), "utf8");
  const one = (/** @type {string} */ what, /** @type {RegExp} */ re) => {
    const found = [...html.matchAll(re)];
    if (found.length !== 1) throw new Error(`${path}: ${found.length ? "more than one" : "no"} ${what}`);
    return found[0];
  };
  const kind = one('<article data-kind="…">', /<article data-kind="([^"]*)">/g)[1];
  const title = plain(one("<h1>", /<h1>([\s\S]*?)<\/h1>/g)[1]);
  const published = one('<time datetime="…" class="published">', /<time datetime="([^"]*)" class="published">/g)[1];
  const summary = plain(one('<p class="summary">', /<p class="summary">([\s\S]*?)<\/p>/g)[1]);
  const updates = [...one('<ul class="updates">', /<ul class="updates">([\s\S]*?)<\/ul>/g)[1].matchAll(/<li>\s*<time datetime="([^"]*)">[\s\S]*?<\/time>([\s\S]*?)<\/li>/g)]
    .map(([, date, note]) => ({ date, note: plain(note) }));
  const wrong = (/** @type {string} */ what) => problems.push(`${path}: ${what}`);
  if (!KINDS.includes(kind)) wrong(`kind "${kind}" isn't one of ${KINDS.join(", ")}`);
  if (!DAY.test(published)) wrong(`published "${published}" isn't YYYY-MM-DD`);
  for (const [i, u] of updates.entries()) {
    if (!DAY.test(u.date) || u.date < published) wrong(`update "${u.date}" isn't a YYYY-MM-DD on or after ${published}`);
    if (i && u.date > updates[i - 1].date) wrong(`updates aren't newest first (${u.date} after ${updates[i - 1].date})`);
    if (!u.note) wrong(`update ${u.date} says nothing`);
  }
  return { slug, path, html, kind, title, published, summary, updates, updated: updates[0]?.date ?? published };
}

const posts = readdirSync(BLOG, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(BLOG, entry.name, "index.html")))
  .map((entry) => read(entry.name))
  .sort((a, b) => b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug));

/** A file as it should read now: written, or under --check a problem. @param {string} path @param {string} text */
function put(path, text) {
  const file = join(REPO, path);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") === text) return;
  if (check) problems.push(`${path} isn't the posts now: run bun scripts/blog.mjs`);
  else (writeFileSync(file, text), console.log(`${path} written`));
}

// ── Every number a post quotes, against the server ──

/** A served series' answer at day1 from `start`. @param {string} id @param {number} [start] @param {number} [end] */
async function get(id, start = 0, end) {
  const url = `${SERVER}/api/series/${id}/day1?start=${start}${end === undefined ? "" : `&end=${end}`}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
/** The day1 position of each date, from the server's date series. */
const days = new Map(/** @type {string[]} */ ((await get("date")).data).map((date, i) => [date, i]));
/** @type {Map<string, Promise<number>>} */
const values = new Map();
/** A series' value at a day, once per series and day. @param {string} id @param {string} date */
const at = (id, date) => {
  const key = `${id}@${date}`;
  if (!values.has(key)) {
    const i = days.get(date);
    if (i === undefined) throw new Error(`${key}: no such day on ${SERVER}`);
    values.set(key, get(id, i, i + 1).then(({ data: [v] }) => {
      if (typeof v !== "number") throw new Error(`${key}: no value on ${SERVER}`);
      return v;
    }));
  }
  return /** @type {Promise<number>} */ (values.get(key));
};

for (const post of posts) {
  for (const [, todo] of post.html.matchAll(/<!-- TODO-FACT: ([\s\S]*?) -->/g)) console.log(`${post.path}: TODO-FACT ${todo}`);
  for (const [whole, spec, fmt, text] of post.html.matchAll(/<data value-of="([^"]*)" format="([^"]*)">([^<]*)<\/data>/g)) {
    try {
      const { id, from, to } = parseValueOf(spec);
      const v = to ? (await at(id, to)) - (await at(id, from)) : await at(id, from);
      const should = format(fmt)(v);
      if (text !== should) problems.push(`${post.path}: ${whole} should read "${should}"`);
    } catch (error) {
      problems.push(`${post.path}: ${whole}: ${/** @type {Error} */ (error).message}`);
    }
  }
  const malformed = post.html.match(/<data\b(?![^>]*value-of="[^"]*" format="[^"]*">)[^>]*>/g);
  if (malformed) problems.push(`${post.path}: ${malformed.join(", ")}: a <data> is written <data value-of="…" format="…">`);
}

// ── Each post's head, from its article (the look's stylesheet and scripts join it once picked) ──

for (const p of posts) {
  if (!/<head>[\s\S]*?<\/head>/.test(p.html)) { problems.push(`${p.path}: no <head>…</head> to write`); continue; }
  const url = `${ORIGIN}/blog/${p.slug}/`;
  put(p.path, p.html.replace(/<head>[\s\S]*?<\/head>/, `<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${escape(p.title)} · Bitview</title>
<meta name="description" content="${escape(p.summary)}" />
<link rel="canonical" href="${url}" />
<link rel="alternate" type="application/atom+xml" title="Bitview blog" href="/blog/feed.xml" />
<meta property="og:type" content="article" />
<meta property="og:title" content="${escape(p.title)}" />
<meta property="og:description" content="${escape(p.summary)}" />
<meta property="og:url" content="${url}" />
<meta property="article:published_time" content="${p.published}" />
<meta property="article:modified_time" content="${p.updated}" />
</head>`));
}

// ── The feed (Atom): every post, its kind a category, updated by its latest update ──

const stamp = (/** @type {string} */ date) => `${date}T00:00:00Z`;
put("website/blog/feed.xml", `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>Bitview blog</title>
<subtitle>What's new or unusual on the Bitcoin chain, every number a live series.</subtitle>
<id>${ORIGIN}/blog/</id>
<link rel="alternate" type="text/html" href="${ORIGIN}/blog/" />
<link rel="self" type="application/atom+xml" href="${ORIGIN}/blog/feed.xml" />
<updated>${stamp(posts.map((p) => p.updated).sort().at(-1) ?? "1970-01-01")}</updated>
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

if (problems.length) {
  console.error(problems.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
}
console.log(`${posts.length} posts, every number as the server reads it`);
