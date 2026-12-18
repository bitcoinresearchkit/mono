// @ts-check
// The papers that set the line, each a row as the paper states it, and their lines in the page's Sources (written there by
// scripts/home.mjs). No imports: the release scripts read it without a server.

/** Each paper's time per key, on one machine unless `machines` says more, as the paper states it (its own average where it gives a range), in seconds: never dollars or a date.
 * `ours`: the figure is our arithmetic from the paper's gate count. `primed`: the time is after the key is known, from a machine primed ahead.
 * `link`: what joins the machines, as the paper says. `rate`: By time offers it as a rate. `on`: the day it came out, in the year
 * its name gives (Webber et al.'s in its journal; the others' first public version), for the papers' chart by date and its
 * Sources line. `cite`: on a paper's first row, the rest of that line (`venue` where it was published, `also` our words after it).
 * @type {{ who: string, on: string, s: number, say: string, per: string, ours?: boolean, primed?: boolean, rate?: boolean, machines?: number, link?: string,
 *   cite?: { by: string, title: string, venue?: string, arxiv: string, also?: string } }[]} */
export const PAPERS = [
  // Roetteler et al. 2017 (arXiv 1706.06752, abstract): "at most 448n³ log₂(n) + 4090n³ Toffoli gates". Our arithmetic, n = 256, 15 µs a
  // Toffoli (Khattar et al., Table I): 256³ × (448 × 8 + 4090) × 15 µs = 1.29×10¹¹ × 15 µs = 1.93×10⁶ s = 22.4 days.
  { who: "Roetteler et al. 2017", on: "2017-06-21", s: 22 * 86400, say: "22 d", per: "22 days", ours: true,
    cite: { by: "M. Roetteler et al.", title: "Quantum resource estimates for computing elliptic curve discrete logarithms", arxiv: "1706.06752", also: "the 22 days are our arithmetic from its gate count, at Khattar et al.'s 15 µs a gate" } },
  // Webber et al. 2022 (arXiv 2108.12371, abstract): "within one day it would require 13 million physical qubits".
  { who: "Webber et al. 2022", on: "2022-01-25", s: 86400, say: "1 d", per: "a day", rate: true,
    cite: { by: "M. Webber et al.", title: "The impact of hardware specifications on reaching quantum advantage in the fault tolerant regime", venue: "AVS Quantum Science", arxiv: "2108.12371" } },
  // Gouzien et al. 2023 (arXiv 2302.06639, abstract): "9 h with 126 133 cat qubits".
  { who: "Gouzien et al. 2023", on: "2023-02-13", s: 9 * 3600, say: "9 h", per: "9 hours",
    cite: { by: "É. Gouzien et al.", title: "Performance analysis of a repetition cat code architecture: computing 256-bit elliptic curve logarithm in 9 hours with 126 133 cat qubits", arxiv: "2302.06639" } },
  // Google Quantum AI 2026 (Babbush et al., arXiv 2603.28846, p. 8): from a primed machine, the time after "the public key is learned to be
  // roughly either 9 minutes or 12 minutes", "about 9 minutes on average"; Fig. 14 (p. 38): "9 minutes per key derivation". (Khattar et al.,
  // Table I, give a primed machine 292 s with the newer circuit of Häner et al., citing this paper: each row here is its own paper's.)
  { who: "Google Quantum AI 2026", on: "2026-03-30", s: 9 * 60, say: "9 min", per: "9 minutes", primed: true,
    cite: { by: "R. Babbush et al.", title: "Securing Elliptic Curve Cryptocurrencies against Quantum Vulnerabilities", arxiv: "2603.28846" } },
  // Khattar et al. 2026 (arXiv 2612.13694): one machine, its own 13 sequential post-key windowed point additions (Table II), "∼ 272 s"
  // (Fig. 1a caption; its dashed 14th, "∼ 292 s", is the prior work's, which Table I quotes as "14 WPAs post-key (t = 292 s) [4]");
  // abstract: "at most 13 quantumly networked machines or at most 37 classically networked machines are sufficient to cut the
  // private-key recovery time down to ∼ 21 seconds": the fewer, the headline's. Both are the time after the key is known, for machines
  // primed ahead.
  { who: "Khattar et al. 2026", on: "2026-12-08", s: 272, say: "4.5 min", per: "4.5 minutes", primed: true, rate: true,
    cite: { by: "T. Khattar et al.", title: "Quantum attacks on elliptic curve cryptography within the block times of most cryptocurrencies", arxiv: "2612.13694" } },
  { who: "Khattar et al. 2026", on: "2026-12-08", s: 21, say: "21 s", per: "21 seconds", machines: 13, link: "quantum", primed: true, rate: true },
];
/** @typedef {(typeof PAPERS)[number]} Paper */
const citedOn = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** The Sources list's line for each paper, as HTML, in PAPERS' order. */
export const citations = () =>
  PAPERS.flatMap(({ on, cite: c }) => !c ? [] : [
    `<li>${c.by}, “${c.title}”, ${c.venue ? `${c.venue}, ` : ""}${citedOn.format(Date.parse(on))}, <a href="https://arxiv.org/abs/${c.arxiv}">arXiv:${c.arxiv}</a>${c.also ? `; ${c.also}` : ""}.</li>`]);
