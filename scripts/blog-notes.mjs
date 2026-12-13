// The blog's notes, from X's own copy of the Bitview account's posts: one note a post of its own (not a reply to
// another account, not a repost), its own replies under it joined in as its thread, written as blog/posts/<slug>.html
// (the Note kind blog.mjs reads), its pictures as website/blog/<slug>/<n>.webp and its share card as
// website/assets/cards/blog/<slug>.jpg. A post already a note is left as it is. Run once over the whole timeline, then by
// the X job's posting step over the post it just sent, so the posted text is the note's one source.
//
//   bun scripts/blog-notes.mjs <tweets.json> <plan.json> [--report <out.json>]
//
// tweets.json: tweets by id as brain/tools/x-compose/read.js keeps them from X's pages (its text, links, pictures,
// reply and quote links). plan.json, by the id of a thread's first post, what X doesn't hold:
//   { "<id>": { "chart": { "series": "…", "from": "YYYY-MM-DD", "format": "…", "label": "…" },   a served series its numbers are
//               "figure": "0.02%",               the number its first sentence writes (found when left out; "" for none)
//               "alts": { "<picture url>": "…" }, each picture's alt text (X holds none for them)
//               "corrections": [{ "date": "YYYY-MM-DD", "text": "…" }],   a known later error, one line each
//               "leave": "why" } }               left out
// Every post the run sees is said: written, already a note, or left out and why (--report writes it as JSON).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dated } from "../website/blog/format.js";

const ACCOUNT = "_bitview_";
/** The owner's own account: a note never points to it. */
const OWNER = /@?_?nym21_?/i;
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const [tweetsPath, planPath] = process.argv.slice(2), reportAt = process.argv.indexOf("--report");
if (!tweetsPath || !planPath) throw new Error("usage: bun scripts/blog-notes.mjs <tweets.json> <plan.json> [--report <out.json>]");
/** @type {Record<string, any>} */
const tweets = JSON.parse(readFileSync(tweetsPath, "utf8"));
/** @type {Record<string, { chart?: Record<string, string> | null, figure?: string, alts?: Record<string, string>, corrections?: { date: string, text: string }[], leave?: string }>} */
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

// ── A post's words as posted: what X shows (its reply handles and picture link cut), its links expanded ──

/** @type {Map<string, string>} */
const resolved = new Map();
/** A t.co link X's copy doesn't expand (a quote's), followed once. @param {string} url */
async function follow(url) {
  if (!resolved.has(url)) {
    const r = await fetch(url, { redirect: "manual" }), to = r.headers.get("location");
    if (!to) throw new Error(`${url}: no redirect (${r.status})`);
    resolved.set(url, to);
  }
  return /** @type {string} */ (resolved.get(url));
}
/** Links in a post's words, marked so the page writes them as links. */
const LINK = /\uE001([^\uE002]*)\uE002/g;
/** @param {any} t @returns {Promise<string>} its words, each link as \uE001url\uE002 */
async function words(t) {
  // (X's display range counts code points; a long post's text is already what shows.)
  let text = t.range ? [...t.text].slice(t.range[0], t.range[1]).join("") : t.text;
  if (t.range) text = text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const m of t.media) text = text.replaceAll(m.url, "");
  // (X's copy writes a $BTC cashtag as its asset's name; its page shows $BTC.)
  text = text.replaceAll("bitcoin:native", "$BTC");
  for (const { url, to } of t.urls) if (to) text = text.replaceAll(url, `\uE001${to}\uE002`);
  for (const url of new Set(text.match(/https:\/\/t\.co\/\w+/g) ?? [])) text = text.replaceAll(url, `\uE001${await follow(url)}\uE002`);
  return text.trim();
}
/** A link as the post shows it: a bare domain X linked stays bare. @param {string} url */
const shown = (url) => (url.startsWith("http://") ? url.slice("http://".length).replace(/\/$/, "") : url);
/** Words as HTML: a paragraph each blank line, a <br /> each line, links. @param {string} text */
const paragraphs = (text) => text.split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${inline(p.trim()).replace(/\n/g, "<br />")}</p>`).join("");
const inline = (/** @type {string} */ text) => text.split(LINK).map((s, i) => (i % 2 ? `<a href="${escape(s)}">${escape(shown(s))}</a>` : escape(s))).join("");
/** Words as a reader reads them: links as they show, a blank line between paragraphs. @param {string} text */
const asRead = (text) => text.replace(LINK, (_, url) => shown(url)).replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n");
/** A note's words read back from its HTML, as asRead says them. @param {string} html */
const readBack = (html) => html.replace(/<\/p><p>/g, "\n\n").replace(/<br \/>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Its first sentence and the rest: up to the first . ! or ? before a space or a line's end, or the first line's end.
 * @param {string} text
 */
function firstSentence(text) {
  const end = /[.!?](?=\s|$)|\n/.exec(text.replace(LINK, (link) => "_".repeat(link.length))), at = end ? end.index + (end[0] === "\n" ? 0 : 1) : text.length;
  return [text.slice(0, at).trim(), text.slice(at).trimStart()];
}
/**
 * The figure: the first number with a unit the first sentence writes ($48,000, 0.02%, 3.61M, 1.5 BTC, 12 days), else
 * the first number that isn't a year or a day of a month.
 * @param {string} sentence
 */
function figureOf(sentence) {
  const NUM = /(?:[$€]\s?)?[−-]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|[kMBT]\b|million|billion|trillion|BTC|sats?\b|sat\/vB|x\b|pt\b))?/g;
  const MONTH = /(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s$/;
  const found = [...sentence.matchAll(NUM)].map((m) => ({ text: m[0].trim(), dated: MONTH.test(sentence.slice(0, m.index)) }));
  const unit = found.find((n) => /[$€%kMBT]|million|billion|trillion|BTC|sat|x$|pt$/.test(n.text));
  if (unit) return unit.text;
  return found.find((n) => !n.dated && !/^(19|20)\d\d$/.test(n.text))?.text ?? "";
}

// ── Each note written ──

const written = new Set(readdirSync(join(REPO, "blog/posts")).flatMap((f) => [...readFileSync(join(REPO, "blog/posts", f), "utf8").matchAll(/data-x="(\d+)"/g)].map((m) => m[1])));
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
/** @param {string[]} cmd */
const run = (cmd) => {
  const r = Bun.spawnSync(cmd, { stderr: "pipe" });
  if (r.exitCode) throw new Error(`${cmd.join(" ")}: ${r.stderr}`);
};
const CACHE = join(process.env.TMPDIR ?? "/tmp", "blog-notes-pictures");
mkdirSync(CACHE, { recursive: true });
/**
 * A posted picture at its full size, kept on the blog 1600px wide (WebP); a video's still. @param {any} m @param {string} out
 * @returns {Promise<[number, number]>} its size there
 */
async function picture(m, out) {
  const src = join(CACHE, m.src.split("/").at(-1));
  if (!existsSync(src)) {
    const r = await fetch(m.type === "photo" ? `${m.src}?name=orig` : m.src);
    if (!r.ok) throw new Error(`${m.src}: ${r.status}`);
    writeFileSync(src, new Uint8Array(await r.arrayBuffer()));
  }
  const w = Math.min(1600, m.w);
  run(["cwebp", "-quiet", "-resize", String(w), "0", "-q", "80", src, "-o", out]);
  return [w, Math.round((m.h * w) / m.w)];
}

const notes = [...threads].sort(([a], [b]) => Date.parse(byId.get(a).at) - Date.parse(byId.get(b).at));
for (const [id, posts] of notes) {
  const root = posts[0], p = plan[id] ?? {}, day = iso(root).slice(0, 10);
  if (written.has(id)) { report.already.push(id); continue; }
  if (p.leave) { for (const t of posts) leave(t, p.leave); continue; }
  // (A post naming or quoting the owner's account: the thread's first is left out with its thread, a later one alone.)
  const kept = [];
  for (const t of posts) {
    const said = await words(t);
    const why = OWNER.test(said) ? "it names the owner's account" : OWNER.test(t.quotedUser ?? "") ? "it quotes the owner's account" : null;
    if (why && t === root) { for (const u of posts) leave(u, u === root ? why : `in a thread whose first post ${why.slice(3)}`); break; }
    if (why) leave(t, why);
    else kept.push({ t, said });
  }
  if (kept[0]?.t !== root) continue;
  const [sentence, rest] = firstSentence(kept[0].said);
  if (!sentence) throw new Error(`${id}: no first sentence`);
  const figure = p.figure ?? figureOf(asRead(sentence)), slug = slugOf(sentence.replace(LINK, ""), day), dir = join(REPO, "website/blog", slug);
  mkdirSync(dir, { recursive: true });
  let n = 0;
  /** @type {{ x: string, date: string, text: string, pictures: { src: string, alt: string }[] }[]} */
  const parts = [];
  const sections = [];
  for (const [i, { t, said }] of kept.entries()) {
    const text = i ? said : rest, imgs = [];
    for (const m of t.media) {
      const alt = p.alts?.[m.src];
      if (!alt) throw new Error(`${id}: no alt text for ${m.src} in the plan`);
      const file = `${++n}.webp`, [w, h] = await picture(m, join(dir, file));
      imgs.push(`<img src="/blog/${slug}/${file}" alt="${escape(alt)}" width="${w}" height="${h}"${m.type === "photo" ? "" : ' data-video=""'} />`);
      if (n === 1) {
        // (Its share card: its first picture, cut to 1200×630 from its middle.)
        const card = join(REPO, "website/assets/cards/blog", `${slug}.jpg`);
        mkdirSync(dirname(card), { recursive: true });
        run(["ffmpeg", "-loglevel", "error", "-y", "-i", join(CACHE, m.src.split("/").at(-1)), "-vf", "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630", "-q:v", "5", card]);
      }
    }
    const html = paragraphs(text);
    sections.push(`<section data-x="${t.id}">\n${html}${html && imgs.length ? "\n" : ""}${imgs.join("\n")}\n</section>`);
    // (Its words as the note writes them, read back from its HTML, the first sentence its <h1>: the same as posted, or the run stops.)
    // (Between the <h1> and the rest, the space or line break it had: two blocks keep no other trace of it.)
    const back = i ? asRead(readBack(html)) : asRead(`${readBack(inline(sentence))}${said.slice(sentence.length, said.length - rest.length)}${readBack(html)}`).trim();
    if (back !== asRead(said)) throw new Error(`${t.id}: its words read back from the note differ from X's:\n${JSON.stringify(back)}\n---\n${JSON.stringify(asRead(said))}`);
    parts.push({ x: t.id, date: iso(t), text: back, pictures: t.media.map((/** @type {any} */ m) => ({ src: m.src, alt: p.alts?.[m.src] ?? "" })) });
  }
  const chart = p.chart ? `<bitview-chart ${Object.entries(p.chart).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}></bitview-chart>\n` : "";
  const corrections = (p.corrections ?? []).sort((a, b) => b.date.localeCompare(a.date)).map((c) => `<li><time datetime="${c.date}">${dated(Date.parse(`${c.date}T00:00:00Z`))}</time> ${escape(c.text)}</li>\n`).join("");
  writeFileSync(join(REPO, "blog/posts", `${slug}.html`), `<article data-kind="note"${figure ? ` data-figure="${escape(figure)}"` : ""}>
<h1>${inline(sentence)}</h1>
<time datetime="${iso(root)}" class="published">${dated(Date.parse(root.at), true)}</time>
<ul class="updates">
${corrections}</ul>
${chart}${sections.join("\n")}
</article>
`);
  report.written.push({ slug, x: id, date: iso(root), figure, chart: p.chart?.series ?? null, parts });
  console.log(`blog/posts/${slug}.html: ${kept.length} post${kept.length > 1 ? "s" : ""}, ${n} picture${n === 1 ? "" : "s"}${figure ? `, figure ${figure}` : ""}${p.chart ? `, chart ${p.chart.series}` : ""}`);
}

if (reportAt > 0) writeFileSync(process.argv[reportAt + 1], JSON.stringify(report, null, 1));
console.log(`${own.length} posts of @${ACCOUNT}: ${report.written.length} notes written (${report.written.reduce((s, w) => s + w.parts.length, 0)} posts), ${report.already.length} already notes, ${report.left.length} posts left out`);
