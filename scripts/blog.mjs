// The blog, from its posts (blog/posts/<date>-<slug>.html: a front block, then the post as HTML). Parked until the
// owner picks the look: for now it reads every post, checks each number it quotes against the server, and writes the
// feed. The pages and X panels come once the look is picked.
//
//   bun scripts/blog.mjs [server]          checks every post's numbers, then writes website/blog/feed.xml
//   bun scripts/blog.mjs --check [server]  fails if a number or the feed isn't what it'd be now
//
// A post's front block is an HTML comment of "key: value" lines: kind (article or note), title, date (YYYY-MM-DD) and
// tldr. In the post, <data value-of="id@YYYY-MM-DD" format="pct"> is a served series' value at a day, and
// "id@YYYY-MM-DD..YYYY-MM-DD" its change between two days; its text must be the value as that format writes it
// (website/blog/format.js), or the run fails saying what it should read. <bitview-chart series="id id…" from=… mark=…
// format=…> is a chart of served series. A <!-- TODO-FACT: … --> is listed on each run.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format, parseValueOf } from "../website/blog/format.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = join(REPO, "blog", "posts"), OUT = join(REPO, "website", "blog");
const ORIGIN = "https://bitview.space";
const args = process.argv.slice(2), check = args.includes("--check");
const SERVER = args.find((arg) => !arg.startsWith("--")) ?? ORIGIN;
const KINDS = ["article", "note"];

/** What's wrong, all of it, said at the end. @type {string[]} */
const problems = [];

/**
 * A post read from its file: its front block's fields, its slug and its HTML.
 * @param {string} file
 */
function read(file) {
  const name = /^(\d{4}-\d\d-\d\d)-([a-z0-9-]+)\.html$/.exec(file);
  if (!name) throw new Error(`blog/posts/${file}: not named <YYYY-MM-DD>-<slug>.html`);
  const text = readFileSync(join(POSTS, file), "utf8"), front = /^<!--\n([\s\S]*?)\n-->\n/.exec(text);
  if (!front) throw new Error(`blog/posts/${file}: no front block (an HTML comment of "key: value" lines) at its top`);
  const fields = Object.fromEntries(front[1].split("\n").map((line) => {
    const at = line.indexOf(": ");
    if (at < 0) throw new Error(`blog/posts/${file}: front block line "${line}" isn't "key: value"`);
    return [line.slice(0, at), line.slice(at + 2).trim()];
  }));
  const wrong = (/** @type {string} */ what) => problems.push(`blog/posts/${file}: ${what}`);
  for (const key of ["kind", "title", "date", "tldr"]) if (!fields[key]) wrong(`no ${key} in its front block`);
  if (fields.kind && !KINDS.includes(fields.kind)) wrong(`kind "${fields.kind}" isn't one of ${KINDS.join(", ")}`);
  if (fields.date !== name[1]) wrong(`its front block's date ${fields.date} isn't its name's ${name[1]}`);
  return { file, slug: name[2], ...fields, html: text.slice(front[0].length) };
}

const files = readdirSync(POSTS).filter((file) => file.endsWith(".html")).sort().reverse();
const posts = files.map(read);
for (const [slug, n] of Object.entries(Object.groupBy(posts, (p) => p.slug))) if ((n?.length ?? 0) > 1) problems.push(`slug "${slug}": ${n?.length} posts share it`);

// ── Every number a post quotes, against the server ──

/** The day1 position of each date, from the server's date series. */
const days = new Map(/** @type {string[]} */ ((await get("date")).data).map((date, i) => [date, i]));
/** @type {Map<string, Promise<number>>} */
const values = new Map();
/** A served series' answer at day1 from `start`. @param {string} id @param {number} [start] @param {number} [end] */
async function get(id, start = 0, end) {
  const url = `${SERVER}/api/series/${id}/day1?start=${start}${end === undefined ? "" : `&end=${end}`}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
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
  for (const [, todo] of post.html.matchAll(/<!-- TODO-FACT: ([\s\S]*?) -->/g)) console.log(`${post.file}: TODO-FACT ${todo}`);
  for (const [whole, spec, fmt, text] of post.html.matchAll(/<data value-of="([^"]*)" format="([^"]*)">([^<]*)<\/data>/g)) {
    try {
      const { id, from, to } = parseValueOf(spec);
      const v = to ? (await at(id, to)) - (await at(id, from)) : await at(id, from);
      const should = format(fmt)(v);
      if (text !== should) problems.push(`blog/posts/${post.file}: ${whole} should read "${should}"`);
    } catch (error) {
      problems.push(`blog/posts/${post.file}: ${whole}: ${/** @type {Error} */ (error).message}`);
    }
  }
  const malformed = post.html.match(/<data\b(?![^>]*value-of="[^"]*" format="[^"]*">)[^>]*>/g);
  if (malformed) problems.push(`blog/posts/${post.file}: ${malformed.join(", ")}: a <data> is written <data value-of="…" format="…">`);
}

// ── The feed (RSS 2.0) ──

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rfc822 = (/** @type {string} */ date) => new Date(`${date}T00:00:00Z`).toUTCString().replace("GMT", "+0000");
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Bitview blog</title>
<link>${ORIGIN}/blog/</link>
<atom:link href="${ORIGIN}/blog/feed.xml" rel="self" type="application/rss+xml" />
<description>What's new or unusual on the Bitcoin chain, every number a live series.</description>
<language>en</language>
${posts.length ? `<lastBuildDate>${rfc822(posts[0].date)}</lastBuildDate>\n` : ""}${posts.map((p) => `<item>
<title>${escape(p.title)}</title>
<link>${ORIGIN}/blog/${p.slug}/</link>
<guid isPermaLink="true">${ORIGIN}/blog/${p.slug}/</guid>
<pubDate>${rfc822(p.date)}</pubDate>
<description>${escape(p.tldr)}</description>
</item>
`).join("")}</channel>
</rss>
`;
const FEED = join(OUT, "feed.xml");
if ((existsSync(FEED) ? readFileSync(FEED, "utf8") : "") !== feed) {
  if (check) problems.push("website/blog/feed.xml isn't the posts now: run bun scripts/blog.mjs");
  else (writeFileSync(FEED, feed), console.log(`website/blog/feed.xml written: ${posts.length} posts`));
}

if (problems.length) {
  console.error(problems.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
}
console.log(`${posts.length} posts, every number as the server reads it`);
