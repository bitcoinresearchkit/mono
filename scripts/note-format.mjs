// What a blog note's writer (blog-notes.mjs), its reader (blog.mjs), its release's facts gate and its post on X
// (brain's fleet-build/release.mjs and x-compose/gen.js) must agree on: how long a title may run, how a post writes a
// number, and how a note's page is read.

/** The longest a note's title runs when it isn't its figure: the longest an article's ran when notes began (12-13). */
export const TITLE_MOST = 63;

// (A number as the posts write it: a sign only where a word starts, a currency, digits grouped by commas or by spaces as
// the account writes them ("$82 100", a group of 1–3 digits first, so "2019 100" is two), a unit; a range is one figure,
// closed up, its end written as its start may be ("20-30%", "20%–30%", "$80k-$90k", "1,000-2,000 sats"); a spaced
// dash is prose ("600 EH/s – 20%"). Never after a word and a dash ("BIP-110"), and never a date ("2024-04-20").)
const DASH = "[-−–]";
const DIGITS = String.raw`(?:\d{1,3}(?:[,  ]\d{3}(?!\d))+|\d+)(?:\.\d+)?`;
const UNITS = ["%", "k", "M", "B", "T", "million", "billion", "trillion", "BTC", "sat/vB", "sats", "sat", "x", "pt"];
const UNIT = UNITS.map((u) => u.replace("/", "\\/") + (/\w$/.test(u) ? String.raw`\b` : "")).join("|");
export const NUMBER = String.raw`(?<![\w.,]|\w${DASH})(?<sign>[+−-])?(?<currency>[$€])?(?<digits>${DIGITS})(?:\s?(?<unit>${UNIT}))?(?<end>${DASH}[$€]?${DIGITS}(?:\s?(?:${UNIT}))?)?(?!\d|${DASH}\d)`;
const MONTH = /(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s$/;

/**
 * A sentence's figure: its first number or range with a currency or a unit ($48,000, 0.02%, 3.61M, 1.5 BTC, 20-30%),
 * else its first that isn't a year, a span of years (2022-23) or a day of a month; "" for none.
 * @param {string} sentence
 */
export function figureOf(sentence) {
  const found = [...sentence.matchAll(new RegExp(NUMBER, "g"))].map((m) => ({ text: m[0], m, dated: MONTH.test(sentence.slice(0, m.index)) }));
  return (found.find(({ m }) => m.groups?.currency || m.groups?.unit || /[^\d.,\s−–-]/.test(m.groups?.end ?? "")) ?? found.find((n) => !n.dated && !/^(?:19|20)\d\d(?:[-−–]\d{2,4})?$/.test(n.text)))?.text ?? "";
}

const SCALE = /** @type {Record<string, number>} */ ({ k: 1e3, M: 1e6, B: 1e9, T: 1e12, million: 1e6, billion: 1e9, trillion: 1e12 });
/**
 * A figure read back to a number and the step it's rounded to: "$4 billion" 4e9 by 1e9, "72%" 72 by 1, "$72 300" 72,300
 * by 100 (an integer of three digits or more is rounded to its last digit that isn't 0). Throws, saying why, where it
 * isn't one, a range among them (a chart's dot then needs its own number=).
 * @param {string} text
 */
export function figureValue(text) {
  const m = new RegExp(`^${NUMBER}$`).exec(text.trim());
  if (!m?.groups) throw new Error(`"${text}" isn't a number as posts write it: an optional sign, $ or €, digits grouped by commas or spaces, then one unit of ${UNITS.join(" ")} (case counts)`);
  if (m.groups.end) throw new Error(`"${text}" is a range: give the chart its own number=`);
  const digits = m.groups.digits.replace(/[,  ]/g, ""), places = digits.split(".")[1]?.length ?? 0, scale = SCALE[m.groups.unit ?? ""] ?? 1;
  const zeros = !places && digits.length >= 3 ? (/0*$/.exec(digits)?.[0].length ?? 0) : 0;
  return { v: (m.groups.sign && m.groups.sign !== "+" ? -1 : 1) * Number(digits) * scale, step: 10 ** (zeros - places) * scale };
}

/**
 * What a reader reads on a note's page (website/blog/SLUG/index.html, as blog.mjs writes it and the site serves it), as
 * one line: its <article id="post">'s words, with what it shows from attributes (pictures' alt text, the chart's label
 * and line names), not its dates. The facts gate (release.mjs, on the commit's page) and the post's check (gen.js, on
 * the served page) both read a note by it.
 * @param {string} page
 */
export function noteText(page) {
  const article = /<article id="post"[\s\S]*?<\/article>/.exec(page)?.[0];
  if (!article) throw new Error(`no <article id="post">: not a note's page`);
  const shown = [...article.matchAll(/\s(?:alt|aria-label|data-names)="([^"]*)"/g)].map((m) => m[1].replaceAll("|", " "));
  return [article.replace(/<(script|style|time)\b[\s\S]*?<\/\1>/g, " ").replace(/<[^>]*>/g, " "), ...shown].join(" ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

/** A note's post as before its post went out: its X id (data-x, blog-notes.mjs --posted) taken off its <article>. A
 * commit that changes a note's post only so carries no words of its own. @param {string} post */
export const unposted = (post) => post.replace(/^(<article data-kind="note"[^>\n]*?) data-x="\d+"/, "$1");
