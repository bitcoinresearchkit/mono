// The Sponsors page's own facts: the goal, who funds it month by month, and the dated measurements it shows, each with
// its date and source. Who sponsors (name, site, logo) is assets/sponsors/list.js and who uses Bitview is
// assets/used-by/list.js; neither is copied here. Every amount is rounded as the page shows it.

/** The month the page calls "this month", the reader's own; the first and last months the funding chart shows. */
const now = new Date();
export const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`, START = "2022-11", END = "2028-12";

/** Where every "Become a sponsor" mail goes. */
export const EMAIL = "sponsors@bitview.space";

/** The developer's handle, which signs the note, and the only accounts the page links. */
export const DEVELOPER = { handle: "nym21", links: [{ name: "X", url: "https://x.com/_nym21_" }, { name: "GitHub", url: "https://github.com/nym21" }] };

/** The goal as dated entries, a change one new entry from its month; each part says what it buys. Largest part first:
 * the order of the rows. */
const GOALS = [{ from: "2026-12", parts: [
  { name: "Developer and running costs", usd: 8000, buys: "Keeps Bitview's one developer working on it full time.", ways: "In dollars or bitcoin." },
  { name: "AI subscriptions", usd: 1000, buys: "Pays for the AI tools the developer builds Bitview with; each one makes the work faster.", ways: "As a Claude or Google AI subscription, or in dollars or bitcoin." },
  { name: "Hardware and servers", usd: 1000, gloss: "bought and rented", buys: "Growth, not upkeep: more machines on more continents, so Bitview is sturdier and much faster wherever you are.", ways: "As a rented VPS, or in dollars or bitcoin.",
    // Purchases so far (each machine at the price paid with tax), said once on this row.
    bought: "Bought so far: a development machine, about $4,000 (2023); servers, $1,000, $1,000 and $2,500 (2024 to 2026)." },
] }];
export const GOAL = /** @type {typeof GOALS[number]} */ (GOALS.findLast((g) => g.from <= TODAY)).parts;
export const GOAL_TOTAL = GOAL.reduce((a, p) => a + p.usd, 0);

/**
 * Recurring support, whole months, inclusive. A grant runs to its `to`; a sponsor (`to: null`, named as in
 * assets/sponsors/list.js) is ongoing at its current amount and gives to the `part` it chose, which only the rows show;
 * on the chart sponsors are the base of the stack and grants sit on them.
 * @typedef {{ who: string, kind: "grant" | "sponsor", from: string, to: string | null, usd: number, part?: string }} Support
 * @type {Support[]}
 */
export const SUPPORT = [
  { who: "OpenSats", kind: "grant", from: "2024-12", to: "2025-05", usd: 4000 },
  { who: "OpenSats", kind: "grant", from: "2025-06", to: "2026-05", usd: 5000 },
  { who: "OpenSats", kind: "grant", from: "2026-06", to: "2027-05", usd: 8300 },
  { who: "Checkonchain", kind: "sponsor", part: "AI subscriptions", from: "2026-12", to: null, usd: 200 },
];

export const AMOUNTS = "Amounts in US dollars, rounded: an overview, not accounts.";

/** Measured by Cloudflare's analytics over 30 whole days, 10 November to 9 December 2026 (UTC), read 10 December 2026;
 * the commits from this repository's history to 9 December 2026. */
export const PROOF = {
  window: "10 November to 9 December 2026",
  // Answers from the API and questions through the MCP connector; distinct IP addresses; countries and territories.
  api: 136394080, mcp: 289840, visitors: 227649, countries: 164,
  // Distinct IP addresses in twelve 30-day periods, the first starting on `periodsFrom` (the oldest Cloudflare holds).
  periodsFrom: "2025-12-15",
  visitorPeriods: [9717, 8894, 11502, 14568, 23991, 35261, 31003, 41634, 44604, 63978, 122762, 227649],
  // Distinct IP addresses behind the API's answers in the window, a floor (sampled), and the API's median time in ms.
  apiIPs: 87553, p50: 39,
  commitDays: 335, days: 365, commitsTo: "9 December 2026",
};

/** Self-hosting, measured like for like. The sync and its peak memory: a full sync from block 0 on the same Mac mini
 * (M6, 16 GB), benches/bitviewd at d820dd3f8^ (mini-m6-2, run 1790417444784, 26 September 2026) against
 * benches/apple-m6-16gb-external-tb/432d4a289 (2 December 2026). Packages: `name = ` lines in Cargo.lock at ac6175688
 * (31 December 2025) and on 10 December 2026. */
export const SELF = {
  point: "Anyone can run all of Bitview on their own node and get exactly what bitview.space serves.",
  detail: "Every series, the API and the apps, with no hosted-only parts: sponsors fund something nobody can take away. And the work to make running it easier, faster and lighter never stops:",
  gains: [
    { what: "A full sync from block 0", before: "5 h 49 min", after: "1 h 9 min", when: "September to December 2026, on the same Mac mini (M6, 16 GB)" },
    { what: "Peak memory during that sync", before: "12.8 GB", after: "7.4 GB", when: "the same two runs" },
    { what: "Packages the code pulls in", before: "590", after: "263", when: "end of 2025 to December 2026" },
  ],
};

/** Voices, verbatim ("…" marks a cut), each linked to its post; `at` is the post's date, `user` a name in
 * assets/used-by/list.js when the voice speaks for a project, whose mark it's shown with. */
export const VOICES = [
  { who: "Jameson Lopp", at: "2026-05-18", url: "https://x.com/lopp/status/2056409360390041814",
    text: "…an excellent Bitcoin metrics site with over 22,000 charts. Even better, it's all open source so you can run your own version locally." },
  { who: "Checkmatey", of: "Checkonchain", user: "Checkonchain", at: "2026-03-23", url: "https://x.com/_Checkmatey_/status/2036212180144783867",
    text: "If you're a student of Bitcoin data, Bitcoin Research Kit is an invaluable resource. Checkonchain has been extracting all our onchain data using a self-hosted instance since late last year, and it has changed everything for us. Every onchain metric you could possibly ask for, and more." },
  { who: "Sparrow Wallet", user: "Sparrow Wallet", at: "2026-05-21", url: "https://x.com/SparrowWallet/status/2057417442133999930", fact: true,
    text: "Offers bitview.space as a fee rate source, since Sparrow 2.5.0." },
  { who: "Darkfost", at: "2026-09-19", url: "https://x.com/Darkfost_Coc/status/2101388128829215010",
    text: "Personally, I love using Bitview's data. It's very accurate, and the charts are always designed to track how the market evolves…" },
  { who: "profchaine", of: "Papang Labs", user: "Papang Labs", at: "2026-11-16", url: "https://x.com/profchaine/status/2122295939003998542",
    text: "…switching is a pain even when the alternative is free and better. … Fwiw we use @_bitview_ at @PapangLabs and it's been genuinely useful." },
  { who: "TXMC", at: "2026-12-02", url: "https://x.com/TXMCtrades/status/2128257826527269170",
    text: "You've built a fantastic platform" },
];
export const OLD_NAME = "Some posts use Bitview's earlier name, Bitcoin Research Kit (BRK).";

export const PERKS = [
  "Thanks by name, with your logo if you want, on this page, in the GitHub README and in the API docs.",
  "Priority help with Bitview.",
  "A direct line for feature requests.",
  ["Help running your own Bitview in-house.", "Bitview is open source, so anyone can run their own. As a sponsor you get the developer's help doing it: the setup, each upgrade, and a direct line while you run it."],
];
export const NOTE = [
  "I've built Bitview since November 2022, full time since November 2023, the first year without funding. I'm incredibly grateful to OpenSats, whose grants have made the last two years possible; the current one runs until May 2027.",
  "Bitview is free and open to everyone, and I intend to keep it that way. If it's part of your work, your sponsorship makes that possible.",
];
