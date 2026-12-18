// @ts-check
// The few sentences the page fills from the day's read at the latest block: the line to quote, what pay to key holds, and
// why articles differ (its section and its answer in the list of questions).
import { btc, millions, percent } from "./data.js";

/** @typedef {Awaited<ReturnType<typeof import("./data.js").year>>} Year */

/** The kind's exposed BTC at the latest block. @param {Year} y @param {import("./data.js").Kind} k */
const held = (y, k) => /** @type {number} */ (y.exposed[k].at(-1));

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const utc = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

/** The line to quote, and its Copy button. @param {Year} y */
export function cite(y) {
  const quote = quoteSays(/** @type {number} */ (y.total.at(-1)), /** @type {number} */ (y.share.at(-1)), y.block);
  $("copyline").textContent = quote;
  const copy = /** @type {HTMLButtonElement} */ ($("copy")), said = (/** @type {string} */ what) => ((copy.textContent = what), setTimeout(() => (copy.textContent = "Copy"), 2000));
  copy.onclick = () => navigator.clipboard.writeText(quote).then(() => said("Copied"), () => said("Copy failed"));
  copy.disabled = false;
}

/** Freeze or let them be taken: what pay to key holds. @param {Year} y */
export const unmoved = (y) => ($("p2pkleft").textContent = leftSays(held(y, "p2pk")));

/** The line to quote. @param {number} exposed @param {number} share its part of all bitcoin @param {{ height: number, time: number }} block */
const quoteSays = (exposed, share, block) =>
  `“${btc.format(exposed)} BTC (${percent(share)} of all bitcoin) sat where its public key or spending script is on chain (addresses that have spent, Taproot, pay to key and bare multisig) at block ${btc.format(block.height)}, ${utc.format(block.time)} UTC (Bitview).”`;

/** Why articles differ: the count by definition, then by date; and the list's answer, from the same three counts.
 * @param {{ total: Float64Array }} days the total each day, today so far the last @param {Year} y */
export function numbers({ total }, y) {
  const L = total.length - 1, p2pk = held(y, "p2pk"), p2tr = held(y, "p2tr");
  $("stairs").innerHTML = stairsSays(p2pk, p2tr, total[L]);
  $("lately").textContent = latelySays(total[L - 30], total[L - 7], total[L]);
  $("a-numbers").textContent = answerSays(p2pk, p2tr, total[L]);
}
/** The count by definition, each a step on the last. @param {number} p2pk @param {number} p2tr @param {number} all */
const stairsSays = (p2pk, p2tr, all) =>
  /** @type {[string, number][]} */ ([["Pay to key alone", p2pk], ["Add Taproot", p2pk + p2tr], ["Add bare multisig and every coin at an address that has spent", all]])
    .map(([name, v]) => `<div class="hk"><span class="n">${name}</span><span class="v">${millions(v)}</span><span class="split"><i class="x" style="width:${((v / all) * 100).toFixed(2)}%"></i></span></div>`).join("");
/** @param {number} month @param {number} week @param {number} now */
const latelySays = (month, week, now) => `It was ${millions(month)} BTC a month ago, ${millions(week)} a week ago and ${millions(now)} now: an article's number depends on the day it was written.`;
/** @param {number} p2pk @param {number} p2tr @param {number} all */
const answerSays = (p2pk, p2tr, all) => `They count different kinds of coin on different days: pay to key alone holds ${millions(p2pk)} BTC today, ${millions(p2pk + p2tr)} with Taproot's added, and every exposed coin ${millions(all)}`;

/** Freeze or let them be taken: what pay to key holds. @param {number} p2pk */
const leftSays = (p2pk) => `${millions(p2pk)} BTC`;

/** The room of each sentence here that fills in, at its widest, each digit a 0: none needs data, so the page keeps them
 * from its first paint. */
export function rooms() {
  const n = 9999999.99999999, block = { height: 9999999, time: Date.UTC(2026, 8, 30, 23, 59) };
  /** @type {Record<string, string>} */
  const says = { copyline: quoteSays(n, n, block), stairs: stairsSays(n, n, n * 3), lately: latelySays(n, n, n), p2pkleft: leftSays(n), "a-numbers": answerSays(n, n, n) };
  return Object.entries(says).map(([id, text]) => /** @type {const} */ ([id, [text.replace(/\d/g, "0")]]));
}
