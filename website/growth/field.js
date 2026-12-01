// @ts-check
// What the page takes from the study (study.json, written by its export_field.py): the grey field, every published
// power law (its latest version, its support line where the author published one, else its centre) and the six "power
// law of lows" lines rebuilt from the posts' picking rules on Bitview closes, each a closed formula of the day; and the
// few figures no served series can give.
import { dayOf } from "../assets/lines/lines.js";
import { age } from "./law.js";

/**
 * @typedef {{ published: string, line: "support" | "centre", origin: string, offset: number, log10_a: number, b: number }} Version
 * @typedef {Version & { id: string, name: string, kind: "published", year: string, versions: Version[] }
 *   | { id: string, name: string, kind: "lows", axis: "age" | "height", a: number, k: number, points: number }} Law
 */

/** A published version's line as a closed formula of the day. */
export const lineOf = (/** @type {Version} */ v) => {
  const zero = dayOf(v.origin) - v.offset;
  return (/** @type {number} */ d) => 10 ** (v.log10_a + v.b * Math.log10(d - zero));
};

/** Blocks a day at the ten-minute target, for heights past the last served one. */
const BLOCKS_A_DAY = 144;

/** @typedef {{ posts: { r2: number, claimed: string, odds: number[] } }} Figures */

/**
 * @param {{ laws: Law[], figures: Figures }} study the study's laws and figures (study.json)
 * @param {Float64Array} height first height by day1 (served `first_height`) @param {number} last the last day it has
 */
export function fieldOf({ laws, figures }, height, last) {
  const heightOn = (/** @type {number} */ d) => (d <= last ? height[d] : height[last] + BLOCKS_A_DAY * (d - last));
  const field = laws.map((law) => {
    if (law.kind === "published") return { law, value: lineOf(law) };
    const x = law.axis === "age" ? age : heightOn;
    return { law, value: (/** @type {number} */ d) => Math.exp(law.a + law.k * Math.log(x(d))) };
  });
  return { field, figures };
}

/** A field line's name as a label says it. */
export const named = (/** @type {Law} */ law) => (law.kind === "published" ? `${law.name} ${law.year}, ${law.line === "support" ? "support" : "centre line"}` : `${law.name}, rebuilt`);
