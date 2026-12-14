// The blog's notes: each written from its article's draft, before its post, as blog/posts/<slug>.html (the Note kind
// blog.mjs reads), each picture kept on the blog by the hash of its bytes (note-pictures.mjs), blog.mjs making the card.
// The draft is the note's one source (brain/tools/x-compose/note.js); the note's X post is out after it, and
// --posted puts that post's id on it. (The notes the Bitview account posted before this were a one-time import from
// X's own copy of its timeline, written as posted and never imported again: they're edited in place now.)
//
// Needs ffmpeg and cwebp on PATH (note-pictures.mjs), which encode a note's pictures.
//
//   bun scripts/blog-notes.mjs --draft <dir> <id> (--slug <slug> | --taken [<slug>...])
//                         a note written from its article: the draft is the one source; its last line names the note.
//                         ID is the draft's identity, kept on its note (<article data-draft>). --slug: the note that
//                         draft has already (note.js finds it by its identity), written again in place, its date and X
//                         id kept; one there made from another draft is never written over. --taken: a new note, its
//                         slug none of these (next's posts, other drafts' notes not yet released)
//   bun scripts/blog-notes.mjs --posted <slug> <id>   that note's post is out: its X id on the note, so its page links it
//
// A draft: article.md, its words: paragraphs, a blank line between them, links as [text](https://…) or bare, and each
// picture alone on its line as ![its alt text](name.png), a PNG beside it (its page shows them under its chart, in
// order, as a post's); and note.json, what blog.mjs needs beyond the words: { "chart"?, "figure"?, "title"?,
// "corrections"? }:
//   { "chart": { "series": "…", "from": "YYYY-MM-DD", "format": "…", "label": "…" },   a served series its numbers are
//     "figure": "0.02%",               the number its first sentence writes, its title (found when it has no title or
//                                      figure here; "" for none)
//     "title": "…",                    words of the post as its title, TITLE_MOST at most (needed where its first
//                                      sentence runs past it); else its first sentence
//     "corrections": [{ "date": "YYYY-MM-DD", "text": "…" }] }   a known later error, one line each
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dated } from "../website/blog/format.js";
import { TITLE_MOST, figureOf } from "./note-format.mjs";
import { picture, pictureName } from "./note-pictures.mjs";

/** The owner's own account: a note never points to it. */
const OWNER = /@?_?nym21_?/i;
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2), draft = args[0] === "--draft" ? args[1] : null, posted = args[0] === "--posted" ? args.slice(1, 3) : null;
const [draftId, how, ...named] = draft ? args.slice(2) : [], SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const drafted = draft && /^[0-9a-f]{16}$/.test(draftId ?? "") && (how === "--taken" || (how === "--slug" && named.length === 1)) && named.every((s) => SLUG.test(s));
if (!(drafted || posted?.[1])) throw new Error("usage: bun scripts/blog-notes.mjs --draft <dir> <id> (--slug <slug> | --taken [<slug>...]) or --posted <slug> <id>");
/** @typedef {{ chart?: Record<string, string> | null, figure?: string, title?: string, corrections?: { date: string, text: string }[] }} NoteJson */

const escape = (/** @type {string} */ text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ── A note's words: a draft's links marked, then written as HTML ──

/** Links in a note's words, marked so the page writes them as links: \uE001address\uE003its text\uE002. */
const LINK = /\uE001([^\uE003]*)\uE003([^\uE002]*)\uE002/g;
/** Words as HTML: a paragraph each blank line, a <br /> each line, links. @param {string} text */
const paragraphs = (text) => text.split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${inline(p.trim()).replace(/\n/g, "<br />")}</p>`).join("");
const inline = (/** @type {string} */ text) => text.split(LINK).map((s, i, all) => (i % 3 === 0 ? escape(s) : i % 3 === 1 ? `<a href="${escape(s)}">${escape(all[i + 1])}</a>` : "")).join("");
/** Words as a reader reads them: links as they show, a blank line between paragraphs. @param {string} text */
const asRead = (text) => text.replace(LINK, "$2").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n");

/**
 * Its first sentence and the rest: up to the first . ! or ? before a line's end or a space and a word that doesn't start
 * lowercase, an abbreviation's (any case: i.e. e.g. vs. cf. U.S. Mt. Jan.…) never, or the first line's end.
 * @param {string} text
 */
function firstSentence(text) {
  const end = /(?<!\b(?i:i\.e|e\.g|vs|cf|u\.s|mt|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec))[.!?](?=\s*$|[ \t]+[^\sa-z]|\n)|\n/.exec(text.replace(LINK, (link) => "_".repeat(link.length))), at = end ? end.index + (end[0] === "\n" ? 0 : 1) : text.length;
  return [text.slice(0, at).trim(), text.slice(at).trimStart()];
}
// ── Each note's address, title and file ──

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
 * A new note's title: its figure, the draft's or found where note.json names no title; else words of the post note.json
 * names, its words whole after them; else its first sentence, no longer than TITLE_MOST, the rest of its words after it.
 * @param {NoteJson} p @param {string} sentence @param {string} said its words whole @param {string} what the note, as an error names it
 */
function titleOf(p, sentence, said, what) {
  const figure = p.figure ?? (p.title ? "" : figureOf(asRead(sentence)));
  const short = !figure && !p.title && asRead(sentence).length <= TITLE_MOST, title = figure || p.title || (short ? sentence : "");
  if (!title) throw new Error(`${what}: its first sentence runs ${asRead(sentence).length} characters, past ${TITLE_MOST}: note.json names its title, words of the post`);
  if (!figure && !short && (title.length > TITLE_MOST || !asRead(said).toLowerCase().includes(title.toLowerCase()))) throw new Error(`${what}: its title "${title}" isn't words of the post, ${TITLE_MOST} characters at most`);
  return { figure, short, title };
}
/**
 * A new note's file. @param {{ figure: string, short: boolean, title: string }} t @param {string} sentence @param {string} at
 * @param {NoteJson} p @param {string[]} sections
 */
function noteFile({ figure, short, title }, sentence, at, p, sections) {
  const chart = p.chart ? `<bitview-chart ${Object.entries(p.chart).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}></bitview-chart>\n` : "";
  const lines = (p.corrections ?? []).sort((a, b) => b.date.localeCompare(a.date)).map((c) => `<li><time datetime="${c.date}">${dated(Date.parse(`${c.date}T00:00:00Z`))}</time> ${escape(c.text)}</li>\n`).join("");
  return `<article data-kind="note">
<h1${figure ? ' class="figure"' : short ? "" : ' class="from"'}>${figure || !short ? escape(title) : inline(sentence)}</h1>
<time datetime="${at}" class="published">${dated(Date.parse(at), true)}</time>
<ul class="updates">
${lines}</ul>
${chart}${sections.join("\n")}
</article>
`;
}

// ── A note from its article's draft, before its post; that post's id on it once it's out ──

if (draft) {
  /** @type {NoteJson} */
  const p = JSON.parse(readFileSync(join(draft, "note.json"), "utf8"));
  const odd = Object.keys(p).filter((k) => !["chart", "figure", "title", "corrections"].includes(k));
  if (odd.length) throw new Error(`${draft}/note.json: no ${odd.join(", ")} (it holds chart, figure, title, corrections)`);
  // (Its blocks, a blank line apart: a picture alone, or words, their links marked.)
  const blocks = readFileSync(join(draft, "article.md"), "utf8").replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const picture = /^!\[([^\]\n]+)\]\(([\w.-]+\.png)\)$/.exec(b);
    if (picture) return { alt: picture[1], file: picture[2], text: "" };
    if (/^(?:#|>|[-*+] |\d+\. |```)/m.test(b) || b.includes("![")) throw new Error(`${draft}/article.md: "${b.slice(0, 50)}": a note's article is paragraphs, links and pictures, each alone on its line as ![alt](name.png)`);
    const text = b.replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, "\uE001$2\uE003$1\uE002")
      .replace(/(?<!\uE001)https:\/\/[^\s\uE001-\uE003]+?(?=[.,;:!?)]*(?:\s|$))/g, (to) => `\uE001${to}\uE003${to.slice("https://".length)}\uE002`);
    if (/\]\(/.test(text.replace(LINK, ""))) throw new Error(`${draft}/article.md: "${b.slice(0, 50)}": a link is [text](https://…)`);
    return { alt: "", file: "", text };
  });
  const words = blocks.filter((b) => b.text).map((b) => b.text), said = words.join("\n\n");
  if (!blocks[0]?.text) throw new Error(`${draft}/article.md: a note starts with its words`);
  if (OWNER.test(said)) throw new Error(`${draft}/article.md: it names the owner's account`);
  const unused = readdirSync(draft).filter((f) => f.endsWith(".png") && !blocks.some((b) => b.file === f));
  if (unused.length) throw new Error(`${draft}: ${unused.join(", ")} not in article.md`);
  const [sentence, rest] = firstSentence(blocks[0].text), t = titleOf(p, sentence, said, `${draft}/article.md`);
  // (A draft keeps its note, the one its identity names: that note's date and X id when it is written already.)
  const given = how === "--slug" ? named[0] : null, was = given && slugs.has(given) ? readFileSync(join(REPO, "blog/posts", `${given}.html`), "utf8") : "";
  const head = /^<article data-kind="note" data-draft="([0-9a-f]{16})"( data-x="\d+")?>\n/.exec(was);
  if (was && head?.[1] !== draftId) throw new Error(`blog/posts/${given}.html is ${head ? `another draft's note (${head[1]})` : "no note written from a draft"}, not the note of ${draft} (${draftId}): never written over`);
  const at = /<time datetime="([^"]+)" class="published">/.exec(was)?.[1] ?? new Date().toISOString().replace(/\.\d+Z$/, "Z");
  if (!given) for (const s of named) slugs.add(s);
  const slug = given ?? slugOf(sentence.replace(LINK, ""), at.slice(0, 10));
  // (Each picture kept on the blog by the hash of its bytes, as blog.mjs keeps one from X.)
  const inner = blocks.map((b, i) => {
    if (b.text) return paragraphs(i || !t.short ? b.text : rest);
    const bytes = readFileSync(join(draft, b.file));
    if (bytes.readUInt32BE(0) !== 0x89504e47) throw new Error(`${draft}/${b.file} is not a PNG`);
    const src = `/blog/${slug}/${pictureName(bytes)}`;
    picture(join(draft, b.file), join(REPO, "website", src));
    return `<img src="${src}" alt="${escape(b.alt)}" />`;
  }).filter(Boolean);
  writeFileSync(join(REPO, "blog/posts", `${slug}.html`), noteFile(t, sentence, at, p, [`<section>\n${inner.join("\n")}\n</section>`]).replace('<article data-kind="note">', `<article data-kind="note" data-draft="${draftId}"${head?.[2] ?? ""}>`));
  const n = blocks.filter((b) => b.file).length;
  console.log(`blog/posts/${slug}.html: ${was ? "written again in place" : "new"}, from its article, ${n} picture${n === 1 ? "" : "s"}${t.figure ? `, figure ${t.figure}` : ""}${p.chart ? `, chart ${p.chart.series}` : ""}`);
  console.log(slug);
  process.exit(0);
}
if (posted) {
  const [slug, id] = posted, at = join(REPO, "blog/posts", `${slug}.html`), source = readFileSync(at, "utf8");
  if (!/^\d+$/.test(id)) throw new Error(`"${id}" isn't an X id`);
  const head = /^(<article data-kind="note" data-draft="[0-9a-f]{16}")(?: data-x="(\d+)")?>\n/.exec(source);
  if (head?.[2] === id) (console.log(`blog/posts/${slug}.html: posted as ${id} already`), process.exit(0));
  if (!head || head[2] || /<section data-x=/.test(source)) throw new Error(`blog/posts/${slug}.html isn't a note written from its article, not yet posted`);
  if (noteOf.has(id)) throw new Error(`post ${id} is in blog/posts/${noteOf.get(id)}.html already: a post is in one note`);
  writeFileSync(at, source.replace(head[0], `${head[1]} data-x="${id}">\n`));
  console.log(`blog/posts/${slug}.html: posted as ${id}`);
  process.exit(0);
}
