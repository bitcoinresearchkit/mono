// What a blog post's reader (blog.mjs), its release's facts gate and its X post (brain's fleet-build/release.mjs and
// x-compose/gen.js, each reading this file at the commit it works on) must agree on: how a post writes a number, how a
// post's page is read, and what its X post says.

// (A number as the posts write it: a sign only where a word starts, a currency, digits grouped by commas or by spaces as
// the account writes them ("$82 100", a group of 1–3 digits first, so "2019 100" is two), a unit; a range is one figure,
// closed up, its end written as its start may be ("20-30%", "20%–30%", "$80k-$90k", "1,000-2,000 sats"); a spaced
// dash is prose ("600 EH/s – 20%"). Never after a word and a dash ("BIP-110"), and never a date ("2024-04-20").)
const DASH = "[-−–]";
const DIGITS = String.raw`(?:\d{1,3}(?:[,  ]\d{3}(?!\d))+|\d+)(?:\.\d+)?`;
const UNITS = ["%", "k", "M", "B", "T", "million", "billion", "trillion", "BTC", "sat/vB", "sats", "sat", "x", "pt"];
const UNIT = UNITS.map((u) => u.replace("/", "\\/") + (/\w$/.test(u) ? String.raw`\b` : "")).join("|");
export const NUMBER = String.raw`(?<![\w.,]|\w${DASH})(?<sign>[+−-])?(?<currency>[$€])?(?<digits>${DIGITS})(?:\s?(?<unit>${UNIT}))?(?<end>${DASH}[$€]?${DIGITS}(?:\s?(?:${UNIT}))?)?(?!\d|${DASH}\d)`;

/** HTML's text with its entities read. @param {string} html */
const text = (html) => html.replace(/&nbsp;|&#160;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/**
 * What a reader reads on a post's page (website/blog/SLUG/index.html, as blog.mjs writes it and the site serves it), as
 * one line: its <article id="post">'s words, with what it shows from attributes (the charts' labels and line names), not
 * its dates. The facts gate (release.mjs, on the commit's page) and the X post's check (gen.js, on the served page) both
 * read a post by it.
 * @param {string} page
 */
export function postText(page) {
  const article = /<article id="post"[\s\S]*?<\/article>/.exec(page)?.[0];
  if (!article) throw new Error(`no <article id="post">: not a post's page`);
  const shown = [...article.matchAll(/\s(?:alt|aria-label|data-names)="([^"]*)"/g)].map((m) => m[1].replaceAll("|", " "));
  return text([article.replace(/<(script|style|time)\b[\s\S]*?<\/\1>/g, " ").replace(/<[^>]*>/g, " "), ...shown].join(" ")).replace(/\s+/g, " ").trim();
}

/** A post's X text: its title, a blank line, its summary (what follows the title, never the title again). @param {string} title @param {string} summary */
export const xText = (title, summary) => `${title}\n\n${summary}`;

/**
 * A post's X post, from its page: its X text (its title and description, blog.mjs's one source of each), a blank line,
 * its address.
 * @param {string} page
 */
export function xPost(page) {
  const title = /<meta property="og:title" content="([^"]*)" \/>/.exec(page)?.[1], description = /<meta name="description" content="([^"]*)" \/>/.exec(page)?.[1], url = /<link rel="canonical" href="([^"]*)" \/>/.exec(page)?.[1];
  if (title === undefined || description === undefined || !url) throw new Error("no title, description or canonical address: not a post's page");
  return `${xText(text(title), text(description))}\n\n${url}`;
}

/** A post as before its X post went out: its X id (data-x) taken off its <article>. A commit that changes a post only
 * so carries no words of its own. @param {string} post */
export const unposted = (post) => post.replace(/^<article data-x="\d+">/, "<article>");
