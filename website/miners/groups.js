// @ts-check
// Who writes the blocks, as the Miners pages count it: the pools found mining on the same templates, kept as one table, and
// each time frame's pools counted under the builder whose templates they mine on.
import * as data from "./data.js";
import { el, tint } from "./kit.js";
import { MEMBERS } from "./members.js";

/** @typedef {{ name: string, href: string, before: string, after: string }} Source What it gives, its name between `before` and `after` */
/** @typedef {Record<string, [matched: number, held: number]>} Counts Of each pool's blocks stratum.work held a job for, how many carried exactly the transactions of a job another pool on the group's templates sent its miners. */
/**
 * @typedef {object} Group Pools found mining on the same templates.
 * @property {string} [builder] The pool that writes them, when the evidence shows which.
 * @property {Record<string, [from: number, to?: number]>} members Each pool whose blocks are the group's, from a height (0: as far back as groups are counted) to before another. A pool may be in one group, then in another, never in two at a height.
 * @property {Counts} matched What was measured of its pools.
 * @property {Counts} [part] The same of pools counted alone: too few of their blocks did.
 * @property {string[]} [also] Pools on them that Bitview credits no block to.
 * @property {string} open What the measurement doesn't show, and what is assumed.
 * @property {Source[]} sources Where it was read.
 */
/** @typedef {string} Kind a builder's colour class: its own pool's colour (`tint`), or "rest" */
/** @typedef {data.Pool & { past?: boolean }} Member `past`: the blocks of a pool that joined or left within the time frame, from when it was what it no longer is */
/** @typedef {Member & { kind: Kind, top: boolean, members?: Member[], group?: Group }} Builder `top`: one of the two largest; with a group's builder, its `members` */
/** @typedef {data.Frame & { builders: Builder[], topShare: number }} Frame `topShare`: what the two largest builders wrote */

const STRATUM_WORK = { name: "stratum.work", href: "https://stratum.work/", before: "the jobs pools send their miners, as ", after: " records them" };
const MAINNET_OBSERVER = { name: "mainnet.observer", href: "https://mainnet.observer/charts/mining-pools-antpool-and-friends/", before: "", after: ", for when the first pools joined AntPool's" };
/** When the counts were taken: every block at heights 976,200 to 978,215. */
const MEASURED = "17–30 November 2026";
/** What is read and what is assumed of AntPool's group, as the server describes its count. (A builder is a pool on this page, so the several behind AntPool's blocks are "sources".) */
export const ANTPOOL_TEMPLATES = "Some of the template sources behind AntPool's blocks also serve the pools counted with it. About half of those pools' blocks since April 2025 come from sources AntPool's don't use, as we read one byte of each coinbase. That AntPool writes the templates is assumed, as is who used them before June 2024, when the record of jobs begins.";
/**
 * Who is counted with a known builder, and from which heights, is the server's own table (`MEMBERS`); the rest is kept
 * here. None of it is on-chain: the counts are stratum.work's record of the jobs pools sent their miners, set against
 * each block's transactions.
 * @type {Group[]}
 */
const GROUPS = [
  {
    builder: "antpool",
    members: { antpool: [0], ...MEMBERS.antpool },
    matched: { antpool: [152, 323], cloverpool: [8, 8], poolin: [5, 5], whitepool: [1, 1] },
    part: { luxor: [11, 107], secpool: [16, 73] },
    open: `The other pools had no block to measure then, or had left: earlier jobs and blocks place them. ${ANTPOOL_TEMPLATES}`,
    sources: [STRATUM_WORK, MAINNET_OBSERVER],
  },
  {
    // (What was seen doesn't date when they began: BitFuFu counts from where it left AntPool's.)
    members: { spiderpool: [0], bitfufupool: [/** @type {number} */ (MEMBERS.antpool.bitfufupool[1])] },
    also: ["Lincoin"],
    matched: { spiderpool: [104, 134] },
    open: "Which of them writes the template isn't shown.",
    sources: [STRATUM_WORK],
  },
  {
    members: { secpool: [0] },
    also: ["EMCD"],
    matched: { secpool: [69, 73] },
    open: "Which of the two writes the template isn't shown.",
    sources: [STRATUM_WORK],
  },
];

/** @type {Map<string, string>} every pool's name, once the time frames are read */
let names = new Map();
const list = new Intl.ListFormat("en-GB");
const tally = (/** @type {Counts} */ counts) => list.format(Object.entries(counts).map(([slug, [matched, held]]) => `${matched} of ${names.get(slug) ?? slug}'s ${held}`));

/** The group a pool's block at a height was built in, if any. */
export const groupAt = (/** @type {string} */ slug, /** @type {number} */ height) => GROUPS.find(({ members: { [slug]: span } }) => span && height >= span[0] && height < (span[1] ?? Infinity));
/** The groups the table puts a pool in, each with its heights there: first the one it is in now, or was in last. */
export const placesOf = (/** @type {string} */ slug) => GROUPS.flatMap((group) => (group.members[slug] ? [{ group, span: group.members[slug] }] : [])).sort((a, b) => b.span[0] - a.span[0]);
/** The groups a pool is counted apart from though some of its blocks matched their jobs, each with that count. */
export const partOf = (/** @type {string} */ slug) => GROUPS.flatMap((group) => (group.part?.[slug] ? [{ group, seen: group.part[slug] }] : []));

const counted = (/** @type {string} */ slug) => `pool_${slug}_block_count_cumulative`;
/** @type {Map<string, Promise<number>>} a pool's blocks below a height: it never changes */
const below = new Map();
/** How many blocks a pool has found from a height the table names: all of them from 0, none from no height. */
async function since() {
  const marks = GROUPS.flatMap((g) => Object.entries(g.members).flatMap(([slug, span]) => span.filter(Boolean).map((height) => ({ slug, key: `${slug}@${height}`, before: `/api/series/${counted(slug)}/height?start=${/** @type {number} */ (height) - 1}&end=${height}` }))));
  const slugs = [...new Set(marks.map((m) => m.slug))];
  const [latest, ...then] = await Promise.all([data.bulk(slugs.map(counted), "height", "&start=-1"), ...marks.map(({ key, before }) => below.get(key) ?? /** @type {Promise<number>} */ (below.set(key, data.get(before).then((r) => r.data[0])).get(key)))]);
  const now = new Map(slugs.map((slug, i) => [slug, latest[i].data[0]])), counts = new Map(marks.map(({ slug, key }, i) => [key, now.get(slug) - then[i]]));
  return (/** @type {string} */ slug, /** @type {number | undefined} */ height) => (height === undefined ? 0 : height ? /** @type {number} */ (counts.get(`${slug}@${height}`)) : Infinity);
}

/**
 * A time frame counted by builder: each group's pools as one, for the heights the table gives them, and every other
 * pool as a builder of its own.
 */
function regroup(/** @type {data.Frame} */ frame, /** @type {Awaited<ReturnType<typeof since>>} */ from, /** @type {data.Pool[]} */ every) {
  const total = frame.total, left = new Map(frame.pools.map((p) => [p.slug, p.blocks])), joined = new Set();
  const cut = (/** @type {data.Pool} */ pool, /** @type {number} */ blocks, past = "") => /** @type {Member} */ ({ ...pool, blocks, share: blocks / total, ...(past && { name: `${pool.name}, until it ${past}`, past: true }) });
  const tag = (/** @type {Member} */ pool) => /** @type {Builder} */ ({ ...pool, kind: tint(pool.slug), top: false });
  /** @type {Builder[]} */
  const builders = [];
  // All time has no builders view: sharing is counted from July 2022 only, so a pool's earlier blocks were its own.
  for (const group of frame.key === "all" ? [] : GROUPS) {
    const found = Object.entries(group.members).flatMap(([slug, [start, end]]) => {
      const pool = frame.pools.find((p) => p.slug === slug), blocks = pool ? Math.min(pool.blocks, from(slug, start)) - Math.min(pool.blocks, from(slug, end)) : 0;
      return pool && blocks ? [{ pool, blocks, gone: end !== undefined }] : [];
    });
    if (found.length < 2) continue;
    // (A pool that joined or left within the time frame is two rows, the one it no longer is named for what it was.)
    for (const { pool, blocks, gone } of found) left.set(pool.slug, /** @type {number} */ (left.get(pool.slug)) - blocks), blocks < pool.blocks && !gone && joined.add(pool.slug);
    const members = found.map(({ pool, blocks, gone }) => cut(pool, blocks, gone && blocks < pool.blocks ? "left" : "")).sort((x, y) => y.blocks - x.blocks);
    const lead = members.find((m) => m.slug === group.builder) ?? every.find((p) => p.slug === group.builder) ?? members[0];
    builders.push({ ...tag(cut(lead, members.reduce((sum, m) => sum + m.blocks, 0))), members, group });
  }
  builders.push(...frame.pools.filter((p) => left.get(p.slug)).map((p) => tag(cut(p, /** @type {number} */ (left.get(p.slug)), joined.has(p.slug) ? "joined" : ""))));
  builders.sort((x, y) => y.blocks - x.blocks);
  const tops = builders.filter((b) => b.slug !== "unknown").slice(0, 2);
  for (const b of tops) b.top = true;
  return /** @type {Frame} */ ({ ...frame, builders, topShare: tops.reduce((sum, b) => sum + b.blocks, 0) / total });
}
/** Every time frame, counted by builder. */
export async function read() {
  const [frames, from] = await Promise.all([data.frames(), since()]);
  names = new Map(frames[4].pools.map((p) => [p.slug, p.name]));
  return frames.map((frame) => regroup(frame, from, frames[4].pools));
}

/** Each pool's colour in a time frame: its builder's. */
export function kinds(/** @type {Frame} */ frame) {
  /** @type {Map<string, Kind>} */
  const map = new Map();
  for (const b of frame.builders) if (b.slug !== "unknown") for (const m of b.members ?? [b]) if (!m.past) map.set(m.slug, b.kind);
  return map;
}
/** The builder a pool's blocks stand under in a time frame. */
export const under = (/** @type {Frame} */ frame, /** @type {string} */ slug) => frame.builders.find((b) => (b.members ?? [b]).some((m) => m.slug === slug && !m.past));
/** The other pools on a builder's templates. */
export const mates = (/** @type {Builder} */ b) => (b.members ?? []).filter((m) => m.slug !== b.slug && !m.past);
/** Whose templates a group's pools mine on. */
export const templatesOf = (/** @type {Group | undefined} */ group, one = false) => (group?.builder ? `${names.get(group.builder) ?? group.builder}'s template${one ? "" : "s"}` : "a shared template");
export const templates = (/** @type {Builder} */ b, one = false) => templatesOf(b.group, one);
/** The same, the builder's name in its colour. */
export const whose = (/** @type {Builder} */ b, one = false) => (b.group?.builder ? [el("b", { className: b.kind }, b.name), `'s template${one ? "" : "s"}`] : ["a shared template"]);

/** What was measured of a group's pools, then what that leaves open. */
export const evidence = (/** @type {Group} */ group) => `Of the blocks stratum.work held a job for, ${MEASURED}, ${tally(group.matched)} carried the same transactions as a job another pool on these templates sent its miners. ${group.open}`;
/** What was measured of the pools counted alone, of every group that has some. */
export const apart = () => GROUPS.flatMap((g) => (g.part ? [`${tally(g.part)} blocks, ${MEASURED}, carried the same transactions as a job sent on ${templatesOf(g)}: too few to count them with it.`] : []));
/** The same of one pool and one group. */
export const apartOf = (/** @type {Group} */ group, /** @type {[number, number]} */ [matched, held]) => `Of its ${held} blocks stratum.work held a job for, ${MEASURED}, ${matched} carried the same transactions as a job sent on ${templatesOf(group)}: too few to count it with them.`;
export const listed = (/** @type {{ name: string }[]} */ pools) => list.format(pools.map((p) => p.name));
/** A time frame said as the blocks of a stretch of time: "the past week's blocks". */
export const blocksOf = (/** @type {Frame} */ frame) => (frame.key === "all" ? "all blocks since 2009" : `${frame.said.replace("last", "past")}'s blocks`);
/**
 * The shares of the two largest builders, as whole percents that add up to what the page's sentence says of them:
 * rounded each on its own they can come out one over or under it, and then the one furthest from its share gives way.
 */
export function wholes(/** @type {Frame} */ frame) {
  const top = frame.builders.filter((b) => b.top), whole = top.map((b) => Math.round(b.share * 100));
  if (top.some((b) => b.share < 0.0995)) return new Map();
  for (let off = whole.reduce((sum, n) => sum + n, 0) - Math.round(frame.topShare * 100); off; off -= Math.sign(off)) {
    const way = Math.sign(off), far = whole.map((n, i) => (n - top[i].share * 100) * way);
    whole[far.lastIndexOf(Math.max(...far))] -= way;
  }
  return new Map(top.map((b, i) => [b.slug, `${whole[i]}%`]));
}
/** Where a reading of who mines on whose templates comes from: every group's sources, or one's. */
export const reading = (sources = [...new Set(GROUPS.flatMap((g) => g.sources))]) => ["Who mines on whose templates isn't on-chain: it is read from ", ...sources.flatMap((s, i) => [i ? ", and from " : "", s.before, el("a", { href: s.href }, s.name), s.after]), "."];
