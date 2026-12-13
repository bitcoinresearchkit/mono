// What a blog note's writer (blog-notes.mjs) and its reader (blog.mjs) must agree on: how long a title may run and how a
// post writes a number.

/** The longest a note's title runs when it isn't its figure: the longest an article's ran when notes began (12-13). */
export const TITLE_MOST = 63;

// (A number as the posts write it: a sign only where a word starts, a currency, digits grouped by commas or by spaces as
// the account writes them ("$82 100", a group of 1–3 digits first, so "2019 100" is two), a unit. Never after a word
// and a dash: "BIP-110" and "2022-23" hold no number of their own.)
const NUMBER = String.raw`(?<![\w.,]|\w[-−–])(?<sign>[+−-])?(?<currency>[$€])?(?<digits>(?:\d{1,3}(?:[,  ]\d{3}(?!\d))+|\d+)(?:\.\d+)?)(?:\s?(?<unit>%|[kMBT]\b|million\b|billion\b|trillion\b|BTC\b|sats?\b|sat\/vB|x\b|pt\b))?`;
const MONTH = /(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s$/;

/**
 * A sentence's figure: its first number with a currency or a unit ($48,000, 0.02%, 3.61M, 1.5 BTC), else its first that
 * isn't a year or a day of a month; "" for none.
 * @param {string} sentence
 */
export function figureOf(sentence) {
  const found = [...sentence.matchAll(new RegExp(NUMBER, "g"))].map((m) => ({ text: m[0], m, dated: MONTH.test(sentence.slice(0, m.index)) }));
  return (found.find(({ m }) => m.groups?.currency || m.groups?.unit) ?? found.find((n) => !n.dated && !/^(19|20)\d\d$/.test(n.text)))?.text ?? "";
}

const SCALE = /** @type {Record<string, number>} */ ({ k: 1e3, M: 1e6, B: 1e9, T: 1e12, million: 1e6, billion: 1e9, trillion: 1e12 });
/**
 * A figure read back to a number and the step it's rounded to: "$4 billion" 4e9 by 1e9, "72%" 72 by 1, "$72 300" 72,300
 * by 100 (an integer of three digits or more is rounded to its last digit that isn't 0); null where it isn't one.
 * @param {string} text
 */
export function figureValue(text) {
  const m = new RegExp(`^${NUMBER}$`).exec(text.trim());
  if (!m?.groups) return null;
  const digits = m.groups.digits.replace(/[,  ]/g, ""), places = digits.split(".")[1]?.length ?? 0, scale = SCALE[m.groups.unit ?? ""] ?? 1;
  const zeros = !places && digits.length >= 3 ? (/0*$/.exec(digits)?.[0].length ?? 0) : 0;
  return { v: (m.groups.sign && m.groups.sign !== "+" ? -1 : 1) * Number(digits) * scale, step: 10 ** (zeros - places) * scale };
}
