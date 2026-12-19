// @ts-check
// The price lines Bitview's ranking pages hold to the price, Bottoms and Midlines: every line the server serves, read
// from its catalog, so a line it starts serving joins. One rule both pages read. Each page keeps its own levels of the
// lines that are rungs of a ladder (Bottoms the cheap tail, Midlines none) and its own spans, and Midlines only the
// lines that are a middle or a model in their own right. No DOM.

// ── The days ──

const DAY = 864e5, DAY0 = Date.UTC(2009, 0, 1);
/** A date's day, counted as the server's day1 counts. */
export const dayOf = (/** @type {string} */ iso) => Math.round((Date.parse(iso) - DAY0) / DAY);
/** A day's date, at its midnight UTC. */
export const dateOf = (/** @type {number} */ day) => new Date(DAY0 + day * DAY);
const DATED = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** A day as the pages write it: Nov 27, 2026. */
export const dated = (/** @type {number} */ day) => DATED.format(dateOf(day));
/** A number to the whole, as the pages write it: 1,234. */
export const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** The price every line is held to: its daily close. */
export const PRICE = "price_close";
/** The judged period starts in 2017: the ranking pages judge lines on the days from then on. */
export const FROM = dayOf("2017-01-01");
/** The server's weeks: a week's value is its last day's, the day `days × week + day` (its Sunday; the running week's, the last day so far). */
export const WEEK = { days: 7, day: 3 };
/** The week a day is in. */
export const weekOf = (/** @type {number} */ day) => Math.ceil((day - WEEK.day) / WEEK.days);

// ── The lines ──

/** @typedef {"line" | "percentile" | "floor" | "rarity" | "band"} Kind how a line is made from its base: the base itself, a percentile of the coins' cost basis, one of Bedrock's floors, one of the server's rarity levels, or a chart's band (the rungs of a ladder are all but the first) */
/**
 * @typedef {"holders" | "young" | "age" | "model" | "centre" | "average" | "low"} Role what a line's base is: the cost
 * basis of the supply or of a class of its holders; the short-term holders' (young coins'); that of coins of an age; a
 * model of the price (published, or Bedrock's floors, the rarity meters); a power law's centre (its model's middle, not
 * a level of it); an average or a low of the price over a window
 */
/** @typedef {{ id: string, base: string, kind: Kind, role: Role, level?: number, days?: number }} Made `level`: a rung's, for the rarity lines, Bedrock's floors and the cost-basis percentiles; `days`: an average's or a low's window, an age band's youngest age */

/** A level as the server's ids write it, `p99_5`, read back: 99.5. */
const levelOf = (/** @type {string} */ tag) => +tag.replace("_", ".");
/** The days in a window or an age, as the server's ids write it (`200w`, `4y`, `18m`). */
export const SPAN = /** @type {Record<string, number>} */ ({ h: 1 / 24, d: 1, w: 7, m: 30, y: 365 });
/** A window or an age in days, from the server's ids' way of writing it (`18m`). */
const daysOf = (/** @type {string} */ n, /** @type {string} */ unit) => {
  // (A unit the server starts writing that isn't here would make every such line's length unknown: said, never left out.)
  if (!(unit in SPAN)) throw new Error(`a window or age in a unit the lines' rule doesn't know: ${n}${unit}`);
  return +n * SPAN[unit];
};
/** The models among the prices the server ranks the price against, and Puell's transferred price, the terminal price, PlanB's stock-to-flow price, the Rainbow chart and the rarity meters, by name (the power laws and Bedrock's floors by their names' shape). */
const MODELS = new Set(["terminal_price", "stock_to_flow_price", "true_market_mean", "active_price", "vaulted_price", "cointime_price", "balanced_price", "delta_price", "cvdd", "transferred_price", "rainbow_lowest_band", "rarity_meter", "local_rarity_meter", "cycle_rarity_meter"]);
/** A base's role, by its id: a model, else a cost basis, of all holders or of a class of them (of coins or dollars, whole or a percentile). One no clause covers throws, never left out. @returns {Role} */
function roleOf(/** @type {string} */ id) {
  if (MODELS.has(id) || /_power_law_floor$|^bedrock_[a-z]+_(?:supply|capital)_floor$/.test(id)) return "model";
  if (id.endsWith("_power_law")) return "centre";
  // (The cost basis of the coins above a Bedrock floor: a class of holders.)
  if (/^bedrock_[a-z]+_cost_basis_above_p95_/.test(id)) return "holders";
  const m = /^(lth_|sth_)?(?:awake_|mobile_)?(?:(?:median_)?(?:realized|capitalized)_price|cost_basis_by_(?:coin|dollar)_p\d+)$/.exec(id);
  if (!m) throw new Error(`a line the lines' rule has no role for: ${id}`);
  return m[1] === "sth_" ? "young" : "holders";
}
/** A line that is its base (or, `kind`, a band of it). @returns {Made} */
const alone = (/** @type {string} */ id, /** @type {Kind} */ kind = "line") => ({ id, base: id, kind, role: roleOf(id) });
/** A line of a window or an age, with it in days. @returns {Made} */
const spanned = (/** @type {string} */ id, /** @type {Role} */ role, /** @type {string} */ n, /** @type {string} */ unit) => ({ id, base: id, kind: "line", role, days: daysOf(n, unit) });
/** A line at one of its base's levels, the level as the server's ids write it. @returns {Made} */
const leveled = (/** @type {string} */ id, /** @type {string} */ base, /** @type {Kind} */ kind, /** @type {string} */ tag) => ({ id, base, kind, role: roleOf(base), level: levelOf(tag) });
/** @typedef {{ bases: Map<string, Made>, bands: Made[], averages: Made[], percentiles: Made[], floors: Made[], rarity: Made[] }} Groups */
/**
 * The rules that make the lines from the names the server serves (its catalog), tried in order on each name; only
 * what they leave out is out. Each rule's `parts` are what every name its pattern takes contains: the catalog is
 * asked for those names alone (`NAMED`), so a rule and the names it reads are written together. `take` files a
 * matched name and says whether it was taken (a name not taken goes on to the next rule).
 * @type {{ parts: string[], pattern: RegExp, take: (m: RegExpExecArray, served: Set<string>, into: Groups) => boolean }[]}
 */
const RULES = [
  // A price the server ranks the price's ratio to (it serves `B_ratio_rarity_…`) is a reference price: a line, and one
  // at each rarity level. Not the age cohorts' (their realized prices alone are lines, below).
  { parts: ["rarity"], pattern: /^(\w+?)_rarity_p(\d+(?:_\d+)?)$/, take: ([id, base, tag], served, into) => {
    if (/^age_/.test(base) || !served.has(`${base}_ratio_rarity_p${tag}`)) return false;
    into.bases.set(base, alone(base)), into.rarity.push(leveled(id, base, "rarity", tag));
    return true;
  } },
  // The rarity meters, at their levels.
  { parts: ["rarity"], pattern: /^(\w*rarity_meter)_p(\d+(?:_\d+)?)$/, take: ([id, base, tag], _, into) => (into.rarity.push(leveled(id, base, "rarity", tag)), true) },
  // The cost basis's percentiles (`…cost_basis_by_coin_p5`: the price under which 5% of the coins last moved;
  // `by_dollar`: 5% of their dollars), of all holders and the long-term ones, unweighted or awake or mobile.
  { parts: ["cost_basis_by_"], pattern: /^(?:lth_)?(?:awake_|mobile_)?cost_basis_by_(?:coin|dollar)_p(\d+)$/, take: ([id, tag], _, into) => (into.percentiles.push({ ...alone(id, "percentile"), level: levelOf(tag) }), true) },
  // The realized prices of coins by age (`age_1y_to_18m`, by its youngest): each band's average.
  { parts: ["_realized_price"], pattern: /^age_(\d+)([a-z])_to_\d+[a-z]_realized_price$/, take: ([id, n, unit], _, into) => (into.bands.push(spanned(id, "age", n, unit)), true) },
  // Puell's transferred price, the terminal price (21 times it) and PlanB's stock-to-flow price.
  { parts: ["transferred_price", "terminal_price", "stock_to_flow_price"], pattern: /^(?:transferred|terminal|stock_to_flow)_price$/, take: ([id], _, into) => (into.bases.set(id, alone(id)), true) },
  // The published power laws' floors, which the server serves each from its author's own parameters (`burger_power_law_floor`,
  // Sminston With's refit each day on the closes before it), and their centres (`burger_power_law`). Not a power law the
  // server fits to one of its own series (`active_price_rarity_p5_power_law`): that's no published model.
  { parts: ["_power_law"], pattern: /^(\w+)_power_law(?:_floor)?$/, take: ([id, of], served, into) => !served.has(of) && (into.bases.set(id, alone(id)), true) },
  // The Rainbow chart's lowest band (a rung of its ladder).
  { parts: ["rainbow_lowest_band"], pattern: /^rainbow_lowest_band$/, take: ([id], _, into) => (into.bases.set(id, alone(id, "band")), true) },
  // Every Bedrock floor (`bedrock_W_M_floor_…`, W its weighting, M its measure, supply or capital; the cost-basis lines
  // above a floor are not floors).
  { parts: ["_floor_p"], pattern: /^(bedrock_[a-z]+_(?:supply|capital)_floor)_p(\d+(?:_\d+)?)$/, take: ([id, base, tag], _, into) => (into.floors.push(leveled(id, base, "floor", tag)), true) },
  // The cost basis above Bedrock's 95th-percentile floor (`bedrock_W_cost_basis_above_p95_M_floor_L`: of the coins that
  // last moved above the floor, the price under which L% of them did): its median a line, as the median realized price
  // is, its other levels percentiles.
  { parts: ["cost_basis_above_p95_"], pattern: /^bedrock_[a-z]+_cost_basis_above_p95_(?:supply|capital)_floor_(?:median|p(\d+))$/, take: ([id, tag], _, into) => {
    if (tag) into.percentiles.push({ ...alone(id, "percentile"), level: levelOf(tag) });
    else into.bases.set(id, alone(id));
    return true;
  } },
  // The price's moving averages.
  { parts: ["price_sma_", "price_ema_"], pattern: /^price_(?:sma|ema)_(\d+)([a-z])$/, take: ([id, n, unit], _, into) => (into.averages.push(spanned(id, "average", n, unit)), true) },
  // The price's trailing lows.
  { parts: ["price_min_"], pattern: /^price_min_(\d+)([a-z])$/, take: ([id, n, unit], _, into) => (into.averages.push(spanned(id, "low", n, unit)), true) },
];
/** The name parts the rules read: the catalog is asked for the names that contain one. */
export const NAMED = [...new Set(RULES.flatMap((rule) => rule.parts))];
/**
 * Every cycle-scale line, from the names the server serves, each with what it is (its kind, role, level, days), in
 * order: the lines themselves, the age bands, the averages and lows, the percentiles, Bedrock's floors, then the rarity
 * lines. A page takes its own by those.
 * @returns {Made[]}
 */
export function linesOf(/** @type {Set<string>} */ served) {
  /** @type {Groups} */ const into = { bases: new Map(), bands: [], averages: [], percentiles: [], floors: [], rarity: [] }, taken = new Set();
  for (const id of served) for (const rule of RULES) {
    const m = rule.pattern.exec(id);
    if (!m) continue;
    // (A name this pattern takes that none of its parts are in: the catalog wouldn't have brought it.)
    if (!rule.parts.some((part) => id.includes(part))) throw new Error(`${id}: a rule takes it, but its name parts (${rule.parts.join(", ")}) don't ask the catalog for it`);
    if (rule.take(m, served, into)) { taken.add(rule); break; }
  }
  // (A rule that took nothing: its parts don't bring its names, or the server stopped serving them. Either way, lines are missing.)
  for (const rule of RULES) if (!taken.has(rule)) throw new Error(`no line taken by the rule for ${rule.pattern}: the catalog's names with ${rule.parts.join(" or ")} have none it takes`);
  return [...into.bases.values(), ...into.bands, ...into.averages, ...into.percentiles, ...into.floors, ...into.rarity];
}

// ── The lines' names: every one from its definition above, so a name says exactly which line it is ──

// (Each is written as a sentence says it, which a name's capitals alone can't tell: a common one lowercase after "the",
// a proper one as its own name is written, with "the" or without.)
const NAMES = /** @type {Record<string, string>} */ ({
  cvdd: "CVDD", balanced_price: "the balanced price", delta_price: "the delta price", burger_power_law_floor: "Burger's power-law floor",
  mooij_power_law_floor: "Mooij's power-law floor", burger_power_law: "Burger's power law", sminston_power_law_floor: "Sminston With's power-law floor", rainbow_lowest_band: "the Rainbow chart's lowest band",
  transferred_price: "the transferred price", terminal_price: "the terminal price", stock_to_flow_price: "the stock-to-flow price", active_price: "the active price", vaulted_price: "the vaulted price", cointime_price: "the Cointime price", true_market_mean: "True Market Mean",
  rarity_meter: "the rarity meter", local_rarity_meter: "the local rarity meter", cycle_rarity_meter: "the cycle rarity meter",
});
const UNIT = /** @type {Record<string, string>} */ ({ h: "hour", d: "day", w: "week", m: "month", y: "year" });
/** A base's name in a sentence, from its id's parts; a Bedrock floor's with its level, as Bedrock names its floors. */
function baseName(/** @type {string} */ id, /** @type {number | undefined} */ level) {
  if (NAMES[id]) return NAMES[id];
  let m = /^price_(sma|ema|min)_(\d+)([a-z])$/.exec(id);
  if (m) return `the ${m[2]}-${UNIT[m[3]]} ${{ sma: "average", ema: "exponential average", min: "low" }[m[1]]}`;
  if ((m = /^age_(\d+)([a-z])_to_(\d+)([a-z])_realized_price$/.exec(id))) return `the ${m[1]}-${UNIT[m[2]]} to ${m[3]}-${UNIT[m[4]]} coins' realized price`;
  if ((m = /^bedrock_([a-z]+)_(supply|capital)_floor$/.exec(id))) return `the Bedrock ${m[1]} ${m[2]} ${level}% floor`;
  if ((m = /^bedrock_([a-z]+)_cost_basis_above_p95_(supply|capital)_floor_(?:median|p(\d+))$/.exec(id))) {
    return `the ${m[3] ? `${m[3]}th percentile` : "median"} cost basis above the Bedrock ${m[1]} ${m[2]} 95% floor`;
  }
  // (A cost basis by coin is a realized price, by dollar a capitalized one: the median by coin is the median realized price.)
  if ((m = /^(lth_|sth_)?(awake_|mobile_)?(?:(median_)?(realized|capitalized)_price|cost_basis_by_(coin|dollar)_p(\d+))$/.exec(id))) {
    return `the ${m[1] ? `${m[1] === "lth_" ? "long" : "short"}-term holders' ` : ""}${m[2]?.replace("_", " ") ?? ""}${m[3] ? "median " : m[6] ? `${m[6]}th percentile ` : ""}${m[4] ?? (m[5] === "coin" ? "realized" : "capitalized")} price`;
  }
  throw new Error(`a line with no name: ${id}`);
}
/** A line's name in a sentence, from its definition: its base's, then for a rarity line its level, as the share of days it is rarer than (the meters are rarity lines by their own name). */
export function inSentence(/** @type {Pick<Made, "base" | "kind" | "level">} */ m) {
  const base = baseName(m.base, m.level);
  return m.kind === "rarity" ? `${base}, ${+(100 - /** @type {number} */ (m.level)).toFixed(1)}% ${m.base.endsWith("rarity_meter") ? "" : "rarity "}line` : base;
}
/** A line's name without the "the" a sentence puts before it, as "the price's own …" takes it. */
export function bareName(/** @type {Pick<Made, "base" | "kind" | "level">} */ m) {
  return inSentence(m).replace(/^the /, "");
}
/**
 * A cost basis's name in plain words, as its description says it, for a share card read in passing: what the coins cost,
 * their median or average, and "by dollar" for a capitalized price (each coin weighed by what it cost); any other line's
 * as `bareName`.
 */
export function plainName(/** @type {Pick<Made, "base" | "kind" | "level">} */ m) {
  const x = m.kind === "rarity" ? null : /^(lth_|sth_)?(awake_|mobile_)?(median_)?(realized|capitalized)_price$/.exec(m.base);
  if (!x) return bareName(m);
  const coins = `${x[1] ? `${x[1] === "lth_" ? "long" : "short"}-term holders' ` : ""}${x[2] ? x[2].replace("_", " ") : x[1] ? "" : "all "}coins`;
  return `${x[3] ? "median" : "average"} cost of ${coins}${x[4] === "capitalized" ? ", by dollar" : ""}`;
}
/** A line's name on its own, as a label writes it: the bare name, its first letter a capital. */
export function fullName(/** @type {Pick<Made, "base" | "kind" | "level">} */ m) {
  const bare = bareName(m);
  return bare[0].toUpperCase() + bare.slice(1);
}
