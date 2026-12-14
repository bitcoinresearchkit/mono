// The blog, from its posts: one file each, blog/posts/<slug>.html, whose <article> carries everything known about it.
// From the posts alone this checks every number they quote against the server, then writes everything else:
//
//   website/blog/<slug>/index.html   the post's page: its head (title, description from its summary, canonical, og and
//                                    twitter tags, published and modified times), the post laid out, drawn by blog.js
//   website/blog/<slug>/panel.html   its X panel (480×600), where its lead chart makes a claim: the lead chart as
//                                    written on its day, from the chain's start
//   website/blog/index.html          the index, newest first, a divider at each month
//   website/blog/feed.xml            the Atom feed
//   website/blog/sitemap.xml         every blog address with its lastmod (robots.txt names it)
//
//   bun scripts/blog.mjs [server]          checks every post's numbers, then writes the pages
//   bun scripts/blog.mjs --check [server]  fails if a number or a page isn't what it'd be now
//   bun scripts/blog.mjs --check --only SLUG [server]   that post alone: its numbers and its page (a post's release
//                                          check on its first server, before that server serves it)
//
// Each page's inline blocks (its fallback faces, the craft rules, the place kept while it builds) are page-blocks.mjs's,
// the builder home.mjs checks every page by: a page is written as home.mjs would leave it.
//
// A post, one kind, in HTML's own elements (a new post or an update touches this one file):
//
//   <article>                                     or <article data-x="<X id>">, once its X post is out
//   <h1>Title</h1>
//   <time datetime="2026-12-12" class="published">Dec 12, 2026</time>   the day it was written at the close of
//   <p class="summary">The short version.</p>     SHORT characters at most: the one source of every short use (the
//                                                 top of the post, its X post's text, its description, the feed's
//                                                 summary); every number in it, or in the title, is one its body writes
//   <ul class="updates"><li><time datetime="2026-12-14">Dec 14</time> What changed.</li></ul>   once updated, newest first
//   <bitview-chart …>…</bitview-chart>            the lead chart, first
//   …the body: <p>, <h2> (each starts a part, its chart if any right after it), <bitview-chart>…
//   </article>
//
// In the post, <data value-of="id@YYYY-MM-DD" format="pct"> is a served series' value at a day, and
// "id@YYYY-MM-DD..YYYY-MM-DD" its change between two days, "id@YYYY-MM-DD..YYYY-MM-DD~9" the median of its 9-day changes
// ending on each day of that span (days closed before the post's); every day a post quotes, its own too, has closed; its
// text must be the value as that format writes it (website/blog/format.js), or the run fails saying what it should
// read. A number written without <data> is its day's, checked before its release, never again.
// <bitview-chart series="id id…" from="YYYY-MM-DD" format="pct" label="…"> is a chart of served series; its text is
// the claim the chart makes; its `names`, one a series split by "|", name each line at its end (a chart of two or more
// lines has them, so no colour needs a key). A lead chart that makes a claim writes its first series' value on the
// published day: the page's figure, the panel's headline and end tag, and where "since written" starts (an update never
// moves it); its `note`, a change the post writes, is said at the right edge where it ends, a leader down to where it
// starts.
// A post is read as HTML reads it (Bun's HTMLRewriter): a comment is never published or checked, and a
// <!-- TODO-FACT: … --> is listed on each run. Its entities are &amp; &lt; &gt; &quot; &#39;; any other character is
// written as itself. Every element that has an end tag is closed by it (the reader takes no end tag as implied: a <p>
// left open would take in what follows). A <data>'s text is read as text, so <0.1% may be written as &lt;0.1% or as is.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHANGES, FORMATS, ID, ISO_DAY, LINES, dated, format, parseValueOf, sinceNow, written } from "../website/blog/format.js";
import { NUMBER } from "./post-format.mjs";
import { withBlocks } from "./page-blocks.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = join(REPO, "blog", "posts"), BLOG = join(REPO, "website", "blog");
const ORIGIN = "https://bitview.space";
const args = process.argv.slice(2), check = args.includes("--check"), onlyAt = args.indexOf("--only"), only = onlyAt < 0 ? null : args[onlyAt + 1];
if (onlyAt >= 0 && (!check || !only)) throw new Error("--only SLUG goes with --check: bun scripts/blog.mjs --check --only SLUG [server]");
/** Whether a post is checked on this run: every one, or the one --only names. @param {{ slug: string }} post */
const mine = (post) => !only || post.slug === only;
if (!process.versions.bun) (console.error("scripts/blog.mjs runs on bun (it reads posts with Bun's HTMLRewriter): bun scripts/blog.mjs"), process.exit(1));
const SERVER = args.find((arg, i) => !arg.startsWith("--") && (onlyAt < 0 || i !== onlyAt + 1)) ?? ORIGIN;
/** Whether a date is a day, YYYY-MM-DD. @param {string | undefined} date */
const isDay = (date) => DAY_ID.test(date ?? "") && new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) === date;
/** The attributes a <bitview-chart> takes (the lead's also `note`). */
const CHART = ["series", "from", "format", "label", "names"];
/** A line's name, at most this many characters: it fits beside its line on the narrowest plot (362px, a 382px phone's). */
const NAME = 28;
/** The longest a summary runs: an X post's text before X folds it behind "Show more" (its link after it). */
const SHORT = 200;
const SERIES_ID = new RegExp(`^${ID}$`);
const DAY_ID = new RegExp(`^${ISO_DAY}$`);
const ABOUT = "What's new or unusual on the Bitcoin chain, every number a live series.";
/** Words a minute, for the meta line's reading time. */
const PACE = 230;

/** What's wrong, all of it, said at the end. @type {string[]} */
const problems = [];

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Text with its entities read once (escape writes them again). @param {string} text */
const unescape = (text) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** HTML's text as it reads: its text alone, entities read, HTML's whitespace (not a no-break space) one space. @param {string} html */
const plain = (html) => {
  let text = "";
  new HTMLRewriter().onDocument({ text(chunk) { text += chunk.text; } }).transform(html);
  return unescape(text).replace(/[\t\n\f\r ]+/g, " ").trim();
};
/** Where HTML starts a tag (or a comment): a "<" before a letter, "/", "!" or "?"; any other "<" is text. */
const TAG = /<[a-zA-Z/!?]/;
/** "Dec 12, 2026", or "Dec 12" without its year. @param {string} date @param {boolean} [year] */
const day1 = (date, year = true) => dated(Date.parse(`${date}T00:00:00Z`), year);
/** A mark `elements` puts around the `i`th element it finds: before it (<), around its content ([ ]), after it (>). @param {number} i @param {string} at */
const mark = (i, at) => `\uE000${i}${at}\uE000`;
const MARKS = /\uE000\d+[<[\]>]\uE000/g;
/**
 * An element as HTML reads it: its tag; its attributes, entities read, as a list as written (a repeat too) and by name;
 * its whole and inner HTML as written; whether its end tag closed it (one without content needs none).
 * @typedef {{ tag: string, attributeList: [string, string][], attrs: Record<string, string>, whole: string, inner: string, closed: boolean }} ElementRead
 */
/**
 * Every element `selector` finds in `html`, in source order, as HTML reads it (Bun's HTMLRewriter); and `rest`, `html`
 * without them. (Marks, as HTMLRewriter tells no element's place in the source; and the pages are written from the post
 * as written, which a tree read back would have to write again.)
 * @param {string} html @param {string} selector @returns {{ list: ElementRead[], rest: string }}
 */
function elements(html, selector) {
  /** @type {{ tag: string, attributeList: [string, string][], content: boolean, closed: boolean }[]} */
  const found = [];
  const marked = new HTMLRewriter().on(selector, {
    element(el) {
      const i = found.length, raw = { html: true }, one = { tag: el.tagName, attributeList: /** @type {[string, string][]} */ ([...el.attributes].map(([name, value]) => [name, unescape(value)])), content: el.canHaveContent, closed: !el.canHaveContent };
      found.push(one);
      el.before(mark(i, "<"), raw), el.after(mark(i, ">"), raw);
      // (An open element's end comes with the next end tag of an element it's in, or never, at the file's end. `el` is
      // gone by its end tag: its tag is read from `one`.)
      if (el.canHaveContent) el.prepend(mark(i, "["), raw), el.append(mark(i, "]"), raw), el.onEndTag((end) => void (one.closed = end.name === one.tag));
    },
  }).transform(html);
  // (An element open at the file's end gets no mark after it: it runs to the end, as it takes in all that follows.)
  const between = (/** @type {string} */ a, /** @type {string} */ b) => marked.slice(marked.indexOf(a) + a.length, marked.includes(b) ? marked.indexOf(b) : undefined).replace(MARKS, "");
  return {
    list: found.map(({ tag, attributeList, content, closed }, i) => ({ tag, attributeList, attrs: Object.fromEntries(attributeList), closed, whole: between(mark(i, "<"), mark(i, ">")), inner: content ? between(mark(i, "["), mark(i, "]")) : "" })),
    rest: marked.replace(/\uE000(\d+)<\uE000[\s\S]*?\uE000\1>\uE000/g, "").replace(MARKS, ""),
  };
}
/** An HTML fragment's top-level elements, and its text outside them. @param {string} html */
const children = (html) => {
  const { list, rest } = elements(`<x-root>${html}</x-root>`, "x-root > *");
  return { list, rest: rest.slice("<x-root>".length, -"</x-root>".length) };
};

/**
 * A post's updates, newest first, each a day on or after `published`.
 * @param {ElementRead} list its <ul class="updates"> @param {string} published @param {(what: string) => void} wrong
 */
function readUpdates(list, published, wrong) {
  const items = children(list.inner);
  if (items.rest.trim()) wrong(`text in the updates outside an <li>: "${items.rest.trim().slice(0, 60)}"`);
  /** @type {{ date: string, text: string, note: string }[]} */
  const updates = [];
  for (const li of items.list) {
    const [stamp] = children(li.inner).list, inner = li.inner.trimStart();
    if (li.tag !== "li" || stamp?.tag !== "time" || !inner.startsWith(stamp.whole)) wrong(`an update isn't <li><time datetime="YYYY-MM-DD">…</time> what changed</li>: "${plain(li.whole).slice(0, 60)}"`);
    else updates.push({ date: stamp.attrs.datetime ?? "", text: stamp.inner, note: plain(inner.slice(stamp.whole.length)) });
  }
  for (const [i, u] of updates.entries()) {
    if (!isDay(u.date) || u.date < published) wrong(`update "${u.date}" isn't a day, YYYY-MM-DD, on or after ${published}`);
    else if (u.text !== day1(u.date, false)) wrong(`update ${u.date}'s <time> should read "${day1(u.date, false)}"`);
    if (i && u.date > updates[i - 1].date) wrong(`updates aren't newest first (${u.date} after ${updates[i - 1].date})`);
    if (!u.note) wrong(`update ${u.date} says nothing`);
  }
  return updates;
}

/**
 * Every attribute the page reads from a chart, checked here so a chart that passes draws.
 * @param {ElementRead[]} charts @param {ElementRead | undefined} lead the one that may take a `note` @param {(what: string) => void} wrong
 */
function checkCharts(charts, lead, wrong) {
for (const b of charts) {
  const { series, format: fmt, label, names } = b.attrs, ids = series?.split(" ") ?? [], said = names?.split("|") ?? [], attributeNames = b.attributeList.map(([name]) => name);
  const chart = (/** @type {string} */ what) => wrong(`the chart of ${series ?? "no series"}: ${what}`);
  for (const name of new Set(attributeNames.filter((name, j) => attributeNames.indexOf(name) !== j))) chart(`${name}="…" is written twice`);
  for (const name of Object.keys(b.attrs)) if (!CHART.includes(name) && !(b === lead && name === "note")) chart(`no attribute "${name}" ${name === "note" ? "but on the lead chart" : `(a chart takes ${CHART.join(", ")}; the lead also note)`}`);
  if (!series?.trim() || ids.some((id) => !SERIES_ID.test(id))) chart(`series="${series ?? ""}" isn't one or more ids split by a space`);
  if (!Object.hasOwn(FORMATS, fmt ?? "")) chart(`format="${fmt ?? ""}" isn't one of ${Object.keys(FORMATS).join(", ")}`);
  if (b.attrs.from !== undefined && !isDay(b.attrs.from)) chart(`from="${b.attrs.from}" isn't a day, YYYY-MM-DD`);
  if (!label?.trim()) chart(`it needs a label="…" (its caption and accessible name)`);
  if (ids.length > LINES.length) chart(`it draws ${ids.length} lines; a chart has colours for ${LINES.length}`);
  if ((ids.length > 1 || names !== undefined) && (said.length !== ids.length || said.some((name) => !name.trim())))
    chart(`it needs names="…|…", one a line (it has ${names === undefined ? "none" : `"${names}"`})`);
  for (const name of said) if (name.length > NAME) chart(`the name "${name}" is ${name.length} characters; a name fits beside its line on a phone at ${NAME}`);
}
}

/** A post's X post, the one its own words went out in. @param {string} id */
const onX = (id) => `https://x.com/_bitview_/status/${id}`;
/** Every number a text writes, as posts write one (post-format.mjs). @param {string} text */
const numbers = (text) => [...text.matchAll(new RegExp(NUMBER, "g"))].map(([n]) => n);

/**
 * A post, read from its file's <article>; null, with what's wrong said, when it can't be read as one.
 * @param {string} file
 */
function read(file) {
  const path = `blog/posts/${file}`, source = readFileSync(join(REPO, path), "utf8"), slug = file.slice(0, -".html".length);
  const wrong = (/** @type {string} */ what) => problems.push(`${path}: ${what}`);
  if (source.includes("\uE000")) return wrong("it holds U+E000, the character the reader marks elements with"), null;
  // (Comments gone once, here: nothing after reads one.)
  /** @type {string[]} */
  const todos = [];
  const html = new HTMLRewriter().onDocument({
    comments(c) {
      const todo = /^\s*TODO-FACT:\s*([\s\S]*?)\s*$/.exec(c.text);
      if (todo) todos.push(todo[1]);
      c.remove();
    },
  }).transform(source);
  for (const entity of new Set(html.match(/&(?!(?:amp|lt|gt|quot|#39);)[^\s&;<]*;?/g)))
    wrong(entity.endsWith(";") ? `"${entity}": write the character itself (a post reads &amp; &lt; &gt; &quot; &#39; only)` : `"${entity}": an & is written &amp;`);
  // (Read wrong past an open element: what follows would be in it.)
  const open = elements(html, "*").list.filter((e) => !e.closed);
  for (const e of open) wrong(`a <${e.tag}> has no </${e.tag}> (the reader takes no end tag as implied: it would take in what follows): "${plain(e.inner).slice(0, 40)}…"`);
  if (open.length) return null;
  const top = children(html), [article] = top.list;
  if (top.list.length !== 1 || article.tag !== "article" || top.rest.trim()) return wrong("the file isn't one <article> and nothing else"), null;
  const { "data-x": x = "", ...odd } = article.attrs;
  if (Object.keys(odd).length || (article.attrs["data-x"] !== undefined && !/^\d+$/.test(x))) wrong(`<article ${article.attributeList.map(([k, v]) => `${k}="${v}"`).join(" ")}>: an <article> takes data-x="<X id>" alone, its X post's`);
  const { list: blocks, rest } = children(article.inner), [h1, time, summary, fourth] = blocks;
  const list = fourth?.tag === "ul" && fourth.attrs.class === "updates" ? fourth : null;
  if (rest.trim()) wrong(`text outside a block: "${rest.trim().slice(0, 60)}"`);
  if (h1?.tag !== "h1" || time?.tag !== "time" || time.attrs.class !== "published" || summary?.tag !== "p" || summary.attrs.class !== "summary")
    return wrong(`it doesn't start <h1>, <time class="published">, <p class="summary">`), null;
  const published = time.attrs.datetime ?? "", title = plain(h1.inner), short = plain(summary.inner);
  if (!/^[a-z0-9-]+$/.test(slug)) wrong(`its name "${slug}" isn't an address (a-z, 0-9, -)`);
  if (elements(h1.inner, "*").list.length) wrong("its <h1> is its title: text alone");
  if (!isDay(published)) wrong(`published "${published}" isn't a day, YYYY-MM-DD`);
  else if (time.inner !== day1(published)) wrong(`<time class="published"> should read "${day1(published)}"`);
  const updates = list ? readUpdates(list, published, wrong) : [];
  // (Every number anywhere in it, title, summary and updates too, checked against the server later; its text as read.)
  const data = (/** @type {ElementRead} */ d) => ({ whole: d.whole, spec: d.attrs["value-of"] ?? "", fmt: d.attrs.format ?? "", text: unescape(d.inner) });
  const dataElements = elements(html, "data").list, datas = dataElements.map(data);
  for (const d of dataElements)
    if (d.attributeList.map(([name]) => name).sort().join(" ") !== "format value-of" || TAG.test(d.inner)) wrong(`${d.whole}: a <data> is written <data value-of="…" format="…">its number</data>`);
  // (Its blocks, each a top-level element after the summary and any updates: the body, the lead chart first.)
  const post = blocks.slice(list ? 4 : 3), lead = post[0], led = lead?.tag === "bitview-chart";
  // (The summary is its short version: whole in an X post above its link, and nothing the body doesn't say. A number
  // in it, or in the title, is one the body after the lead chart writes, as written: the lead's claim repeats the
  // summary, so it can't vouch for it.)
  if (short.length > SHORT) wrong(`the summary is ${short.length} characters; an X post folds it past ${SHORT}`);
  const said = new Set(numbers(plain(post.slice(1).map((b) => b.whole).join(" "))));
  for (const [where, text] of [["title", title], ["summary", short]]) {
    const unsaid = numbers(text).filter((n) => !said.has(n));
    if (unsaid.length) wrong(`its ${where} writes ${unsaid.join(", ")}, which its body doesn't: a short version says what the post says`);
  }
  if (!led) wrong("the post doesn't start with its lead <bitview-chart>");
  const charts = post.filter((b) => b.tag === "bitview-chart");
  if (elements(html, "bitview-chart").list.length !== charts.length) wrong("a <bitview-chart> inside another element (a chart is a block of its own)");
  // (Its parts: the lead, then one per <h2>; at most one chart each, right after the <h2>, as the page sets it.)
  for (const [i, b] of post.entries()) if (i && b.tag === "bitview-chart" && post[i - 1].tag !== "h2") wrong(`the chart of ${b.attrs.series}: a chart comes right after its part's <h2> (one a part)`);
  checkCharts(charts, lead, wrong);
  if (!led) return null;
  const id = lead.attrs.series?.split(" ")[0] ?? "";
  // (A lead chart's claim, where it makes one: its first series' value on the published day, the page's figure.)
  const [first] = elements(lead.inner, "data").list, claim = first && data(first);
  if (lead.inner.trim() && claim?.spec !== `${id}@${published}`) wrong(`the lead chart's claim doesn't write ${id}@${published}`);
  // (Its figure and since line write the claim as the chart's format, and say the change since in its change format.)
  else if (claim && lead.attrs.format !== undefined && claim.fmt !== lead.attrs.format) wrong(`the lead chart's claim is format="${claim.fmt}", its chart format="${lead.attrs.format}"`);
  else if (claim) {
    // (The panel ends its line at the claim as written, read back.)
    try { written(claim.text); } catch (error) { wrong(`the lead chart's claim: ${/** @type {Error} */ (error).message}`); }
    if (Object.hasOwn(FORMATS, lead.attrs.format ?? "") && !Object.hasOwn(CHANGES, lead.attrs.format)) wrong(`the lead chart's format "${lead.attrs.format}" has no change format; a lead with a claim is one of ${Object.keys(CHANGES).join(", ")}`);
  }
  let note = null;
  if (lead.attrs.note) try {
    const said = datas.find((d) => d.spec === lead.attrs.note), { from, to, span } = parseValueOf(lead.attrs.note);
    if (!said || !to || span) throw new Error("it isn't a change the post writes");
    // (Drawn from its start day: a day before the chart's first has nowhere to stand.)
    if (lead.attrs.from && from < lead.attrs.from) throw new Error(`it starts before the chart's from="${lead.attrs.from}"`);
    const v = written(said.text), size = Math.abs(v), days = (Date.parse(to) - Date.parse(from)) / 864e5;
    if (!v) throw new Error(`it writes no change (${said.text})`);
    // (Short as the axis writes it, the unit kept: −834k BTC.)
    const short = said.fmt.endsWith("btc") ? `${v < 0 ? "−" : "+"}${size >= 1e6 ? `${+(size / 1e6).toFixed(2)}M` : `${Math.round(size / 1e3)}k`} BTC` : said.text;
    note = { from, day: to, text: `${short} in ${days} day${days === 1 ? "" : "s"}` };
  } catch (error) {
    wrong(`the lead chart's note "${lead.attrs.note}": ${/** @type {Error} */ (error).message}`);
  }
  return {
    slug, path, todos, datas, x, title, published, summary: summary.inner, short, updates, updated: updates[0]?.date ?? published, blocks: post,
    lead: { ...lead.attrs, id, then: NaN, thenText: claim?.text ?? "", claim: claim ? lead.inner : "", note },
    minutes: Math.ceil(plain(post.map((b) => b.whole).join(" ")).split(" ").length / PACE),
  };
}

/** Fails the run with every problem, if there's one. */
const stopOnProblems = () => {
  if (!problems.length) return;
  console.error(problems.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
};

const posts = readdirSync(POSTS).filter((file) => file.endsWith(".html")).map(read).filter((post) => post !== null)
  .sort((a, b) => b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug));
/** @typedef {NonNullable<ReturnType<typeof read>>} Post */
// (A post read wrong isn't checked or written: its pages would be written from what it doesn't say.)
stopOnProblems();
// (A post's folder holds its page, and its panel where its lead chart makes a claim: anything else is left behind.)
const own = new Map(posts.map((p) => [p.slug, new Set(["index.html", ...(p.lead.claim ? ["panel.html"] : [])])]));
for (const entry of readdirSync(BLOG, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const files = own.get(entry.name);
  if (!files) problems.push(`website/blog/${entry.name}/: no post blog/posts/${entry.name}.html (a post taken away? delete its folder)`);
  else for (const f of readdirSync(join(BLOG, entry.name)).filter((f) => !files.has(f))) problems.push(`website/blog/${entry.name}/${f}: no page of its post's (delete it)`);
}

/** A file as it should read now: written, or under --check a problem. An index.html (the pages home.mjs keeps blocks in; not a panel) has them written first. @param {string} path @param {string} text */
function put(path, text) {
  if (only && !path.startsWith(`website/blog/${only}/`)) return;
  if (path.endsWith("/index.html")) {
    const { page, problems: stopped } = withBlocks(text);
    problems.push(...stopped.map((what) => `${path}: ${what}`));
    text = page;
  }
  const file = join(REPO, path);
  if ((existsSync(file) ? readFileSync(file, "utf8") : "") === text) return;
  if (check) problems.push(`${path} isn't the posts now: run bun scripts/blog.mjs`);
  else (mkdirSync(dirname(file), { recursive: true }), writeFileSync(file, text), console.log(`${path} written`));
}

// ── Every number a post quotes, against the server ──

/** A served series' answer by `index` (day1, hour1, height…) from `start`, a position or a day. @param {string} id @param {number | string} [start] @param {number} [end] @param {string} [index] */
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
 * A series' value at a day's close, once each.
 * @param {string} id @param {string} date
 */
const at = (id, date) => {
  const key = `${id}@${date}`;
  if (!values.has(key)) {
    const i = days.get(date);
    if (i === undefined) throw new Error(`${key}: no such day on ${SERVER}`);
    if (date === running) throw new Error(`${key}: ${date} is still running on ${SERVER}; a post quotes closed days only`);
    values.set(key, get(id, i, i + 1).then(({ data: [v] }) => {
      if (typeof v !== "number") throw new Error(`${key}: no value on ${SERVER}`);
      return v;
    }));
  }
  return /** @type {Promise<number>} */ (values.get(key));
};

/** @type {Map<string, Promise<unknown>>} */
const servedIds = new Map();
/** A series served by day, asked once each; else an error naming it. @param {string} id */
const served = (id) => servedIds.get(id) ?? servedIds.set(id, get(id, 0, 1)).get(id);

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

if (only && !posts.some(mine)) problems.push(`--only ${only}: no post blog/posts/${only}.html`);
for (const post of posts.filter(mine)) {
  for (const todo of post.todos) console.log(`${post.path}: TODO-FACT ${todo}`);
  for (const { whole, spec, fmt, text } of post.datas) {
    try {
      const { id, from, to, span, least } = parseValueOf(spec);
      if (span && /** @type {string} */ (to) >= post.published) throw new Error(`its windows' days must have closed before ${post.published}`);
      const v = span ? await windows(id, from, /** @type {string} */ (to), span, least) : to ? (await at(id, to)) - (await at(id, from)) : await at(id, from);
      const should = format(fmt)(v);
      if (text !== should) problems.push(`${post.path}: ${whole} should read "${should}"`);
    } catch (error) {
      problems.push(`${post.path}: ${whole}: ${/** @type {Error} */ (error).message}`);
    }
  }
  // (Each chart's series served by day, and its first day a served one.)
  for (const b of post.blocks.filter((b) => b.tag === "bitview-chart")) {
    if (b.attrs.from && !days.has(b.attrs.from)) problems.push(`${post.path}: the chart of ${b.attrs.series}: from="${b.attrs.from}" isn't a day on ${SERVER}`);
    await Promise.all(b.attrs.series.split(" ").map((id) => served(id).catch((/** @type {Error} */ error) => problems.push(`${post.path}: the chart of ${b.attrs.series}: ${error.message}`))));
  }
  // (Since written counts from the value at the published day's close, not as rounded in its text.)
  if (post.lead.claim) try {
    post.lead.then = await at(post.lead.id, post.published);
  } catch (error) {
    problems.push(`${post.path}: the lead chart's claim: ${/** @type {Error} */ (error).message}`);
  }
}
// (No page is written while a number is wrong: its pages would say what the server doesn't.)
stopOnProblems();

// ── The pages ──

/**
 * A page's head: what it is, how a link to it previews, its faces and style. `image`: its share card, 1200×630.
 * @param {{ title: string, description: string, url: string, type: "article" | "website", image: string, alt: string, post?: Post }} page
 */
const head = ({ title, description, url, type, image, alt, post }) => `<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#0d0e11" media="(prefers-color-scheme: dark)" />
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
    <style>
    </style>
  </head>`;

const masthead = (/** @type {boolean} */ onIndex) => `<header><a href="/"><img src="/assets/logo/logo.svg" alt="" />Bitview</a><a class="blog" href="/blog/"${onIndex ? ' aria-current="page"' : ""}>Blog</a></header>`;

/**
 * A chart's figure, as blog.js draws it: its claim (when it has one), its plot, its label; its lead-chart note when it has one.
 * @param {Record<string, string>} attrs @param {string} claim @param {{ from?: boolean, note?: { from: string, day: string, text: string } | null }} [how]
 */
const figure = (attrs, claim, { from = true, note = null } = {}) => {
  const data = { series: attrs.series, ...(from && attrs.from && { from: attrs.from }), format: attrs.format, ...(attrs.names && { names: attrs.names }), ...(note && { note: note.text, "note-from": note.from, "note-day": note.day }) };
  const label = escape(attrs.label ?? "");
  return `<figure class="chart" ${Object.entries(data).map(([key, value]) => `data-${key}="${escape(value ?? "")}"`).join(" ")}>${claim ? `<p class="claim">${claim}</p>` : ""}<div class="plot" role="img" aria-label="${label}"></div><figcaption>${label}</figcaption></figure>`;
};
/**
 * The foot of every page: Feed opens in place to the feed's address and a Copy button, its own script listening to it
 * (a page draws nothing else to load blog.js for).
 */
const footer = `<footer><details class="follow"><summary>Feed</summary><p>Paste this address into a feed reader:</p><p class="row"><code>${ORIGIN}/blog/feed.xml</code><button type="button">Copy</button></p></details><p><a href="/">Bitview</a>, open source: code MIT, data CC&nbsp;BY&nbsp;4.0</p></footer><script type="module" src="/blog/foot.js"></script>`;
/**
 * A "since written" line, under the figure: the figure's day as written, then the live words blog.js adds (span.now,
 * format.js's sinceNow). Its room is held by the line at its longest, the live words as they'd read had the
 * value halved (as many digits, a change as wide), digits as zeros (tabular, as wide as any), the widest month, drawn
 * unseen in the same place (data-hold, style.css): nothing under it moves as the live words come, and no stand-in
 * claim is in the page's text.
 * @param {Post} p @param {string} attrs @param {string} written its words as written, as HTML
 */
const sinceLine = (p, attrs, written) => {
  const hold = plain(written + sinceNow(p.lead.format, p.lead.then, p.lead.then / 2, WIDEST_DAY).replace(/\d/g, "0"));
  return `<p ${attrs} data-id="${p.lead.id}" data-format="${p.lead.format}" data-then="${p.lead.then}" data-hold="${escape(hold)}"><span>${written}<span class="now"></span></span></p>`;
};
/**
 * A figure, set as large as its line takes it by the length of its writing (--n, its characters).
 * @param {string} tag @param {string} text its writing @param {string} html what it holds, as HTML
 */
const figureOf = (tag, text, html) => `<${tag} class="figure" style="--n: ${text.length}">${html}</${tag}>`;
/** A post's figure: the value its lead chart claims on its day, tied to its chart. @param {Post} p */
const bigFigure = (p) => figureOf("p", p.lead.thenText, thenValue(p));
/** The figure's day, as its since line starts, kept on one line as blog.js keeps the running day. @param {Post} p */
const closeOf = (p) => `Close of ${day1(p.published, false).replace(" ", "\u00a0")}`;
/** The way back, last before the footer: the index, the one list, at this post's row. @param {{ slug: string }} p */
const back = (p) => `<p class="back"><a href="/blog/#${p.slug}"><span aria-hidden="true">←</span> All posts</a></p>`;
/** The widest a running day is written ("so far"), as blog.js writes it. */
const WIDEST_DAY = "May\u00a000";
/** The value a post's lead chart claims on its day, as written, a number tied to its chart. @param {Post} p */
const thenValue = (p) => `<data value-of="${p.lead.id}@${p.published}" format="${p.lead.format}">${escape(p.lead.thenText)}</data>`;
/** A post's share card: its folder's, made by the share-card pipeline (home.mjs --pictures, bitviewd on demand). @param {Post} p */
const cardOf = (p) => `${ORIGIN}/assets/cards/blog/${p.slug}.jpg`;
// (A card no post names goes; other files there, a Finder's .DS_Store say, aren't cards.)
const cards = new Set(posts.map((p) => cardOf(p).slice(ORIGIN.length)));
for (const f of readdirSync(join(REPO, "website/assets/cards/blog")).filter((f) => f.endsWith(".jpg") && !cards.has(`/assets/cards/blog/${f}`))) {
  if (check) problems.push(`website/assets/cards/blog/${f}: no post's card: run bun scripts/blog.mjs`);
  else (rmSync(join(REPO, "website/assets/cards/blog", f)), console.log(`website/assets/cards/blog/${f} deleted`));
}
const updateLine = (/** @type {{ date: string, note: string }} */ u, /** @type {number} */ i) => `<p class="update"${i ? "" : ' id="update"'}><time datetime="${u.date}">Updated ${day1(u.date, false)}</time>: ${escape(u.note)}</p>`;

for (const p of posts) {
  const path = `website/blog/${p.slug}/index.html`, url = `${ORIGIN}/blog/${p.slug}/`;
  // (The lead, in the order it's read: its figure and since line where its lead chart makes a claim, its title, its
  // summary, its chart, its byline. Then its parts: the lead's words, then one per <h2>; in each its heading, its chart,
  // then its words.)
  /** @type {{ heading: string, chart: string, words: string[] }[]} */
  const parts = [];
  for (const [i, b] of p.blocks.entries()) {
    if (!i) parts.push({ heading: "", chart: "", words: [] });
    else if (b.tag === "h2") parts.push({ heading: b.whole, chart: "", words: [] });
    else if (b.tag === "bitview-chart") /** @type {any} */ (parts.at(-1)).chart = figure(b.attrs, b.inner);
    else parts.at(-1)?.words.push(b.whole);
  }
  parts.at(-1)?.words.push(...p.updates.map(updateLine));
  const meta = [`<time datetime="${p.published}">${day1(p.published)}</time>`, `${p.minutes} min`, ...(p.x ? [`<a href="${onX(p.x)}">On X</a>`] : []), ...(p.updates.length ? [`<a class="to-update" href="#update">Updated ${day1(p.updated, false)}</a>`] : [])].join(" · ");
  const h1 = `<h1>${escape(p.title)}</h1>`, top = p.lead.claim ? `${bigFigure(p)}<div class="explains">${h1}${sinceLine(p, 'class="since"', closeOf(p))}</div>` : h1;
  const lead = `<section class="part lead">${top}<div class="words"><p class="summary">${p.summary}</p></div>${figure(p.lead, "", { note: p.lead.note })}<p class="meta">${meta}</p></section>`;
  put(path, `<!doctype html>
<html lang="en" data-drawing>
  ${head({ title: p.title, description: p.short, url, type: "article", image: cardOf(p), alt: p.lead.label, post: p })}
  <body>
    <div class="page">
      ${masthead(false)}
      <main>
        <article id="post">
          ${lead}
${parts.map((part) => `          <section class="part">${part.heading}${part.chart}<div class="words">${part.words.join("")}</div></section>\n`).join("")}        </article>
        <p class="ids">Every chart above is drawn live from served series${p.datas.length ? "; underlined numbers point their chart at their day" : ""}.</p>
        ${back(p)}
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

  // (The X panel, where its lead chart makes a claim: the post as written on its day, from the chain's start, ending
  // there at the written values.)
  if (p.lead.claim) put(`website/blog/${p.slug}/panel.html`, `<!doctype html>
<html lang="en" data-drawing>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=480" />
    <meta name="robots" content="noindex" />
    <title>Panel: ${escape(p.title)} · Bitview</title>
    <link rel="preload" href="/assets/fonts/Literata.blog.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/assets/fonts/Fraunces.blog.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/blog/style.css" />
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

// ── The index: on one rule, first the newest post whose lead chart makes a claim, with that chart and its figure, then every other post newest first, its figure a size down where it has one ──

/** The newest post's dot on the rule, filled: its number still changes. */
const STILL = `<span class="dot" role="img" aria-label="Still changing: the number updates each day" title="Still changing: the number updates each day"></span>`;

/** An entry's link: its title. @param {Post} p */
const titleLink = (p) => `<a class="t" href="/blog/${p.slug}/">${escape(p.title)}</a>`;
/** An entry's label on the rule: its date without the year (each entry sits under its month's divider). @param {Post} p @param {string} [still] the lead's dot */
const entryMeta = (p, still = "") => `<p class="meta">${still}<time datetime="${p.published}">${day1(p.published, false)}</time></p>`;
/** A post's latest update, under its title (and since line). @param {Post} p */
const latestUpdate = (p) => p.updates.slice(0, 1).map(updateLine).join("").replace(' id="update"', "");
/** The lead: its figure, what it is beside it, its lead chart. @param {Post} p */
const leadEntry = (p) => `<li id="${p.slug}" class="lead" data-from="${p.lead.from ?? ""}">${entryMeta(p, STILL)}${bigFigure(p)}<div class="explains"><h2>${titleLink(p)}</h2>${sinceLine(p, 'class="then"', closeOf(p))}${latestUpdate(p)}</div>${figure(p.lead, "", { note: p.lead.note })}</li>`;
/** Any other post: its title; where its lead chart makes a claim, its figure as written over it, its since line and a
 * spark of its series since under it. @param {Post} p */
const entry = (p) => p.lead.claim
  ? `<li id="${p.slug}" data-from="${p.lead.from ?? ""}">${entryMeta(p)}${figureOf("p", p.lead.thenText, escape(p.lead.thenText))}<h2>${titleLink(p)}</h2>${sinceLine(p, 'class="then"', closeOf(p))}${latestUpdate(p)}<span class="spark"></span></li>`
  : `<li id="${p.slug}">${entryMeta(p)}<h2>${titleLink(p)}</h2>${latestUpdate(p)}</li>`;
/** A month's divider, before its first entry: "December 2026". @param {string} month YYYY-MM */
const monthEntry = (month) => `<li class="month"><time datetime="${month}">${new Date(`${month}-01T00:00:00Z`).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" })}</time></li>`;
/** The index's entries in order, a month's divider wherever the month changes (the lead first, then the rest newest first). */
const first = posts.find((p) => p.lead.claim);
const stream = [first, ...posts.filter((p) => p !== first)].filter((p) => p !== undefined).flatMap((p, i, all) => {
  const month = p.published.slice(0, 7), li = p === first ? leadEntry(p) : entry(p);
  return month === all[i - 1]?.published.slice(0, 7) ? [li] : [monthEntry(month), li];
});

const indexPath = "website/blog/index.html";
put(indexPath, `<!doctype html>
<html lang="en" data-drawing>
  ${head({ title: "Blog", description: ABOUT, url: `${ORIGIN}/blog/`, type: "website", image: `${ORIGIN}/assets/cards/blog.jpg`, alt: "Bitview's blog: what the chain did, and what it did since" })}
  <body>
    <div class="page index">
      ${masthead(true)}
      <main>
        <h1>What the chain did, and what it did since</h1>
        <ul class="stream">
${stream.map((li) => `          ${li}\n`).join("")}        </ul>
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

// ── The feed (Atom): every post, its summary the post's, updated by its latest update ──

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
<summary>${escape(p.short)}${p.updates.map((u) => ` Updated ${u.date}: ${escape(u.note)}`).join("")}</summary>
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

stopOnProblems();
console.log(only ? `${only}: its numbers and its page as ${SERVER} reads them` : `${posts.length} posts, every number as the server reads it`);
