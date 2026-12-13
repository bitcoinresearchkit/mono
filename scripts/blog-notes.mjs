// The blog's notes, from X's own copy of the Bitview account's posts: one note a post of its own (not a reply to
// another account, not a repost), its own replies under it joined in as its thread, written as blog/posts/<slug>.html
// (the Note kind blog.mjs reads), each picture by its address on X (blog.mjs keeps it on the blog and makes the card).
// A post already a note is left as it is; one its thread gained since (a later reply, a correction) joins its note in
// its place. A post is in one note: one already in another stops the run, as does a note's post missing from this read.
// Run once over the whole timeline, then by the X job's posting step over the post it just sent, so the posted
// text is the note's one source.
//
//   bun scripts/blog-notes.mjs <tweets.json> <plan.json> [--report <out.json>]
//
// tweets.json: tweets by id as brain/tools/x-compose/read.js keeps them from X's pages (its text, links, pictures,
// reply and quote links). plan.json, by the id of a thread's first post, what X doesn't hold:
//   { "<id>": { "chart": { "series": "…", "from": "YYYY-MM-DD", "format": "…", "label": "…" },   a served series its numbers are
//               "figure": "0.02%",               the number its first sentence writes, its title (found when it has no
//                                                title or figure here; "" for none)
//               "title": "…",                    words of the post as its title, TITLE_MOST at most (needed where its
//                                                first sentence runs past it); else its first sentence
//               "alts": { "<picture url>": "…" }, each picture's alt text (X holds none for them); under the id of its
//                                                thread's first post, of the correcting thread's, or of its own post
//               "corrections": [{ "date": "YYYY-MM-DD", "text": "…" }],   a known later error, one line each
//               "corrects": "<id>",              a thread of the account's own correcting a note: written under it, as posted
//               "leave": "why" } }               left out
// Every post the run sees is said: written, already a note, or left out and why (--report writes it as JSON).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dated } from "../website/blog/format.js";
import { TITLE_MOST, figureOf } from "./note-format.mjs";

const ACCOUNT = "_bitview_";
/** The owner's own account: a note never points to it. */
const OWNER = /@?_?nym21_?/i;
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const [tweetsPath, planPath] = process.argv.slice(2), reportAt = process.argv.indexOf("--report");
if (!tweetsPath || !planPath) throw new Error("usage: bun scripts/blog-notes.mjs <tweets.json> <plan.json> [--report <out.json>]");
/** @type {Record<string, any>} */
const tweets = JSON.parse(readFileSync(tweetsPath, "utf8"));
/** @type {Record<string, { chart?: Record<string, string> | null, figure?: string, title?: string, alts?: Record<string, string>, corrections?: { date: string, text: string }[], corrects?: string, leave?: string }>} */
const plan = JSON.parse(readFileSync(planPath, "utf8"));
/** @type {{ written: any[], already: string[], left: { id: string, date: string, why: string, text: string }[] }} */
const report = { written: [], already: [], left: [] };

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const iso = (/** @type {any} */ t) => new Date(t.at).toISOString().replace(/\.\d+Z$/, "Z");
const leave = (/** @type {any} */ t, /** @type {string} */ why) => report.left.push({ id: t.id, date: iso(t), why, text: t.text });

// ── Which posts are notes: the account's own, not reposts; a thread is a post and its own replies, down every branch ──

const own = Object.values(tweets).filter((t) => t.user === ACCOUNT).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
const byId = new Map(own.map((t) => [t.id, t]));
/** @type {Map<string, any[]>} */
const threads = new Map();
for (const t of own) {
  if (t.retweet) { leave(t, "a repost"); continue; }
  if (t.replyUser && t.replyUser !== ACCOUNT) { leave(t, `a reply to @${t.replyUser}`); continue; }
  // (Up its own replies to the post that starts it; one in reply to another account makes the whole branch a conversation.)
  let root = t;
  while (root.replyUser === ACCOUNT && byId.has(root.replyTo)) root = byId.get(root.replyTo);
  if (root.replyUser && root.replyUser !== ACCOUNT) { leave(t, `in a conversation started by a reply to @${root.replyUser}`); continue; }
  if (root.replyUser === ACCOUNT && !byId.has(root.replyTo)) { leave(t, `a reply to an own post X no longer shows (${root.replyTo})`); continue; }
  threads.set(root.id, [...(threads.get(root.id) ?? []), t]);
}
// (A thread in its reply chain: each post after the one it replies to, its own replies in the order posted. Posts sent
// in one second tie on time; their chain doesn't.)
for (const [id, posts] of threads) {
  const below = Map.groupBy(posts.filter((t) => t.id !== id), (t) => t.replyTo), chain = /** @type {any[]} */ ([]);
  const walk = (/** @type {any} */ t) => { chain.push(t); for (const u of below.get(t.id) ?? []) walk(u); };
  walk(byId.get(id));
  if (chain.length !== posts.length) throw new Error(`${id}: its thread's reply chain holds ${chain.length} of its ${posts.length} posts`);
  threads.set(id, chain);
}

// ── A post's words as posted: what X shows (its reply handles and picture link cut), its links expanded ──

/** Links in a post's words, marked so the page writes them as links: \uE001address\uE003text X shows\uE002. */
const LINK = /\uE001([^\uE003]*)\uE003([^\uE002]*)\uE002/g;
/** @param {any} t @returns {string} its words, each link marked */
function words(t) {
  // (X's display range counts code points; a long post's text is already what shows.)
  let text = t.range ? [...t.text].slice(t.range[0], t.range[1]).join("") : t.text;
  if (t.range) text = text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const m of t.media) text = text.replaceAll(m.url, "");
  // (X's copy writes a $BTC cashtag as its asset's name; its page shows $BTC.)
  text = text.replaceAll("bitcoin:native", "$BTC");
  // (Each link as X shows it, its display text X's own: a long address cut short, a bare domain bare.)
  for (const { url, to, shown } of t.urls) {
    if (!to || !shown) throw new Error(`${t.id}: X's copy gives ${url} no ${to ? "display text" : "address"}: read the post again (read-hook.js keeps both)`);
    text = text.replaceAll(url, `\uE001${to}\uE003${shown}\uE002`);
  }
  const unread = text.match(/https:\/\/t\.co\/\w+/);
  if (unread) throw new Error(`${t.id}: ${unread[0]} isn't among the links X's copy lists: read the post again`);
  return text.trim();
}
/** Words as HTML: a paragraph each blank line, a <br /> each line, links. @param {string} text */
const paragraphs = (text) => text.split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${inline(p.trim()).replace(/\n/g, "<br />")}</p>`).join("");
const inline = (/** @type {string} */ text) => text.split(LINK).map((s, i, all) => (i % 3 === 0 ? escape(s) : i % 3 === 1 ? `<a href="${escape(s)}">${escape(all[i + 1])}</a>` : "")).join("");
/** Words as a reader reads them: links as they show, a blank line between paragraphs. @param {string} text */
const asRead = (text) => text.replace(LINK, "$2").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n");
/** A note's words read back from its HTML, as asRead says them. @param {string} html */
const readBack = (html) => html.replace(/<\/p><p>/g, "\n\n").replace(/<br \/>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Its first sentence and the rest: up to the first . ! or ? before a line's end or a space and a word that doesn't start
 * lowercase, an abbreviation's (any case: i.e. e.g. vs. cf. U.S. Mt. Jan.…) never, or the first line's end.
 * @param {string} text
 */
function firstSentence(text) {
  const end = /(?<!\b(?i:i\.e|e\.g|vs|cf|u\.s|mt|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec))[.!?](?=\s*$|[ \t]+[^\sa-z]|\n)|\n/.exec(text.replace(LINK, (link) => "_".repeat(link.length))), at = end ? end.index + (end[0] === "\n" ? 0 : 1) : text.length;
  return [text.slice(0, at).trim(), text.slice(at).trimStart()];
}
// ── Each note written ──

/** Each post already in a note, by its note's slug. */
const noteOf = new Map(readdirSync(join(REPO, "blog/posts")).flatMap((f) => [...readFileSync(join(REPO, "blog/posts", f), "utf8").matchAll(/data-x="(\d+)"/g)].map((m) => [m[1], f.replace(/\.html$/, "")])));
const slugs = new Set(readdirSync(join(REPO, "blog/posts")).map((f) => f.replace(/\.html$/, "")));
/** An address from its first words: five at most, 48 characters at most, unique. @param {string} sentence @param {string} day */
function slugOf(sentence, day) {
  const all = sentence.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  let slug = "";
  for (const w of all.slice(0, 5)) if ((slug ? `${slug}-${w}` : w).length <= 48) slug = slug ? `${slug}-${w}` : w;
  slug ||= `note-${day}`;
  if (slugs.has(slug)) slug = `${slug}-${day}`;
  for (let n = 2; slugs.has(slug); n++) slug = slug.replace(/(-\d+)?$/, `-${n}`);
  slugs.add(slug);
  return slug;
}
/**
 * A thread's posts the note keeps, with their words: all but one naming or quoting the owner's account (left out, said
 * why); none when its first does. @param {any[]} posts
 */
function keep(posts) {
  const kept = [];
  for (const t of posts) {
    const said = words(t);
    const why = OWNER.test(said) ? "it names the owner's account" : OWNER.test(t.quotedUser ?? "") ? "it quotes the owner's account" : null;
    if (why && t === posts[0]) { for (const u of posts) leave(u, u === posts[0] ? why : `in a thread whose first post ${why.slice(3)}`); return []; }
    if (why) leave(t, why);
    else if (t.quoted && !t.quotedUser) throw new Error(`${t.id}: it quotes ${t.quoted}, whose account X's copy doesn't say: read it again`);
    else kept.push({ t, said });
  }
  return kept;
}
/** Each correcting thread, by the note it corrects. */
const correcting = Map.groupBy([...threads].filter(([id]) => plan[id]?.corrects), ([id]) => /** @type {string} */ (plan[id].corrects));

const notes = [...threads].sort(([a], [b]) => Date.parse(byId.get(a).at) - Date.parse(byId.get(b).at));
for (const [id, posts] of notes) {
  const root = posts[0], p = plan[id] ?? {}, day = iso(root).slice(0, 10);
  if (p.leave) { for (const t of posts) leave(t, p.leave); continue; }
  if (p.corrects) {
    if (!threads.has(p.corrects) || plan[p.corrects]?.leave) throw new Error(`${id}: it corrects ${p.corrects}, not a note`);
    continue;
  }
  const kept = keep(posts);
  if (kept[0]?.t !== root) continue;
  // (Its posts, then each thread correcting it, as posted: a correction's section says when it was posted.)
  const corrections = (correcting.get(id) ?? []).map(([cid]) => keep(/** @type {any[]} */ (threads.get(cid))).map((k) => ({ ...k, correction: cid })));
  const all = [...kept.map((k) => ({ ...k, correction: "" })), ...corrections.flat()], inNote = new Set(all.map(({ t }) => t.id));
  // (A note already written keeps what it holds; a post its thread gained since, a later reply or a correction, joins it
  // in its place in the thread. A post already in another note, such as a correction written as a note of its own before
  // the plan said what it corrects, stops the run: a post is in one note.)
  const was = noteOf.get(id), elsewhere = all.filter(({ t }) => noteOf.has(t.id) && noteOf.get(t.id) !== was);
  if (elsewhere.length) throw new Error(`${id}: ${elsewhere.map(({ t }) => `post ${t.id} is already in blog/posts/${noteOf.get(t.id)}.html`).join(", ")}: a post is in one note (take that note away first)`);
  const fresh = all.filter(({ t }) => !noteOf.has(t.id));
  if (was && !fresh.length) { report.already.push(id); continue; }
  const [sentence, rest] = firstSentence(kept[0].said);
  if (!sentence) throw new Error(`${id}: no first sentence`);
  const figure = p.figure ?? (p.title ? "" : figureOf(asRead(sentence)));
  // (Its title: its figure, the plan's or found where the plan names no title; else words of the post the plan names, its
  // words whole after them; else its first sentence, no longer than TITLE_MOST, the rest of its words after it.)
  const short = !figure && !p.title && asRead(sentence).length <= TITLE_MOST, title = figure || p.title || (short ? sentence : "");
  if (!was && !title) throw new Error(`${id}: its first sentence runs ${asRead(sentence).length} characters, past ${TITLE_MOST}: the plan names its title, words of the post`);
  if (!was && !figure && !short && (title.length > TITLE_MOST || !asRead(kept[0].said).toLowerCase().includes(title.toLowerCase()))) throw new Error(`${id}: its title "${title}" isn't words of the post, ${TITLE_MOST} characters at most`);
  /** @type {{ x: string, date: string, text: string, pictures: { src: string, alt: string }[] }[]} */
  const parts = [];
  const source = was ? readFileSync(join(REPO, "blog/posts", `${was}.html`), "utf8") : "";
  const written = new Map([...source.matchAll(/<section data-x="(\d+)"[^>]*>[\s\S]*?<\/section>/g)].map((m) => [m[1], m[0]]));
  // (The note is written again from this read: a post of it the read lacks, deleted on X or not read, stops the run.)
  const lost = [...written.keys()].filter((x) => !inNote.has(x));
  if (lost.length) throw new Error(`blog/posts/${was}.html: its thread grew, but its posts ${lost.join(", ")} aren't in this read of X: read them again, or take them out of the note by hand`);
  const sections = all.map(({ t, said, correction }, i) => {
    if (written.has(t.id)) return /** @type {string} */ (written.get(t.id));
    const text = i || !short ? said : rest, imgs = [], alts = { ...p.alts, ...plan[correction]?.alts, ...plan[t.id]?.alts };
    // (Each picture by its address on X: blog.mjs keeps it on the blog and makes the note's card from the first.)
    for (const m of t.media) {
      const alt = alts[m.src];
      if (!alt) throw new Error(`${id}: no alt text for ${m.src} in the plan`);
      imgs.push(`<img src="${m.src}" alt="${escape(alt)}"${m.type === "photo" ? "" : ' data-video=""'} />`);
    }
    // (A post quoting another, by its id only: blog.mjs links it, its note where it is one, else on X.)
    const marks = `${correction ? ` data-correction="${iso(t)}"` : ""}${t.quoted && !inNote.has(t.quoted) ? ` data-quoted="${t.quoted}"` : ""}`;
    const html = paragraphs(text);
    // (Its words as the note writes them, read back from its HTML, the first sentence its <h1>: the same as posted, or the run stops.)
    // (Between the <h1> and the rest, the space or line break it had: two blocks keep no other trace of it.)
    const back = i || !short ? asRead(readBack(html)) : asRead(`${readBack(inline(sentence))}${said.slice(sentence.length, said.length - rest.length)}${readBack(html)}`).trim();
    if (back !== asRead(said)) throw new Error(`${t.id}: its words read back from the note differ from X's:\n${JSON.stringify(back)}\n---\n${JSON.stringify(asRead(said))}`);
    parts.push({ x: t.id, date: iso(t), text: back, pictures: t.media.map((/** @type {any} */ m) => ({ src: m.src, alt: alts[m.src] ?? "" })) });
    return `<section data-x="${t.id}"${marks}>\n${html}${html && imgs.length ? "\n" : ""}${imgs.join("\n")}\n</section>`;
  });
  const slug = was ?? slugOf(sentence.replace(LINK, ""), day), at = join(REPO, "blog/posts", `${slug}.html`);
  if (was) writeFileSync(at, `${source.slice(0, source.indexOf("<section "))}${sections.join("\n")}\n</article>\n`);
  else {
    const chart = p.chart ? `<bitview-chart ${Object.entries(p.chart).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}></bitview-chart>\n` : "";
    const lines = (p.corrections ?? []).sort((a, b) => b.date.localeCompare(a.date)).map((c) => `<li><time datetime="${c.date}">${dated(Date.parse(`${c.date}T00:00:00Z`))}</time> ${escape(c.text)}</li>\n`).join("");
    writeFileSync(at, `<article data-kind="note">
<h1${figure ? ' class="figure"' : short ? "" : ' class="from"'}>${figure || !short ? escape(title) : inline(sentence)}</h1>
<time datetime="${iso(root)}" class="published">${dated(Date.parse(root.at), true)}</time>
<ul class="updates">
${lines}</ul>
${chart}${sections.join("\n")}
</article>
`);
  }
  report.written.push({ slug, x: id, date: iso(root), figure, chart: p.chart?.series ?? null, parts });
  const n = fresh.reduce((sum, { t }) => sum + t.media.length, 0);
  console.log(`blog/posts/${slug}.html: ${was ? `its thread grew by ${fresh.length}` : all.length} post${fresh.length > 1 ? "s" : ""}, ${n} picture${n === 1 ? "" : "s"}${!was && figure ? `, figure ${figure}` : ""}${!was && p.chart ? `, chart ${p.chart.series}` : ""}`);
}

if (reportAt > 0) writeFileSync(process.argv[reportAt + 1], JSON.stringify(report, null, 1));
console.log(`${own.length} posts of @${ACCOUNT}: ${report.written.length} notes written (${report.written.reduce((s, w) => s + w.parts.length, 0)} posts), ${report.already.length} already notes, ${report.left.length} posts left out`);
