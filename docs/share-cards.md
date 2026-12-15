# Share cards: one definition per card, shot at release now and live later (plan, 11 Dec 2026)

Status: the release path and `studio.card()` are built. The live generator waits.

## One definition per card

A page's card mode is that card's only definition.

- **Pages.** The definition is the page's `[data-card]` block, which says `--card: own`, plus any one-line `data-card` read in
  its script. `scripts/home.mjs` sets `data-card` before the page's first script runs. It checks the card against
  `website/assets/card.js`: words at 32 px or more, a headline at 64 or more, nothing within 60×32 of a side. Then it puts
  Bitview's mark on with `drawMark()` and shoots it. A page whose card shows numbers that change from day to day says
  `--card-dated: yes` there: the mark then carries the day they were read ("Bitview | 11 Dec 2026"), as a dateline, since
  a picture a feed keeps isn't live (numbers that change only with a release or a new sponsor, as on API and Sponsors, carry none). No word may sit under the mark, nor in X's title band (`BAND`, the bottom left).
  `--card` and `--card-*` are the card's own names: a page's panel colour is `--surface`, never one of them, or card mode
  would take it over.
- **Studio.** The definition is `studio.card(url, { width, height, type, quality, date })`. It routes the address through
  Studio's own router, waits for the chart to draw and for the live price, and returns the picture. It leaves no
  thumbnail, preview or history behind. It draws the same mark from `card.js`. `home.mjs` makes `studio.jpg` by calling it,
  so the release card and the live card are the same code. The minimal card page (the bake-off's G) is deferred: it needs
  Studio's chart building split out of `app.js` first, so nothing here plans around it.

## Release (today)

`bun scripts/home.mjs --pictures` writes `assets/cards/NAME.jpg` at 1200×630 from each page's card mode, with the data of
the day the release is made. This is the stock card, and it stays the fallback when the live path is off or fails.

A card the run can't make keeps its old picture and fails the run by name, never silently: its reason is a line of the list
`home.mjs` ends with, and its `cards: N of M made in S s` line names every card not made. One card failing doesn't stop the cards
after it. Every shot of a page (cards, covers, banners) waits 60 s for it to say drawn, and a page that threw, from its load, 5 s
more; it is then named with what it threw and where. A page says drawn by clearing `data-drawing`; one that knows it can't says
why in it instead.

## Live (later)

Some cards go stale between releases: Bedrock's floor, Oracle's price, Studio's last value. For those, the card URL
becomes a route on bitviewd that draws it at the current data:

1. Every card URL is stamped. The stamp is the data's tip (a block height) for the live apps, and the release for the
   rest. Cloudflare caches each stamped URL, so only a cache miss reaches bitviewd.
2. On a miss, bitviewd hands the URL to a local renderer: chrome-headless-shell (the bake-off's B), started lazily on the
   first miss and closed after a few idle minutes.
   - It keeps one warm tab per kind: Studio's tab answers `studio.card()`. A page card loads the page with `data-card`,
     the same card mode home.mjs shoots, and draws the mark with `card.js`.
   - B measured about 48 ms p50 and 66–96 ms p95 warm, and 0.4–0.65 s from a cold launch to the first card. It's
     pixel-exact to Studio's export. It costs about 1.2 GB footprint while warm (about 1.5 GB RSS over a long run), and
     nothing when idle.
   - Output is JPEG q0.9: about 2 ms to encode, 50–100 KB.
   - A dated card's mark carries the day of the data it was drawn from, as the release card carries its own.
3. If the renderer fails or times out, bitviewd serves the release card. A card is never an error page.

## Where the renderer runs: one beside each bitviewd (chosen)

Every bitviewd has its own local pipe to its own renderer, started lazily. A self-hoster gets the same pipe and nothing
more to run.

The rejected option was one renderer host for the whole fleet, with every bitviewd forwarding its misses to it.
- **For it:** the ~1.2 GB is paid once, not on every box. On the 16 GB minis it is 7.5 % of memory while warm.
- **Against it:**
  - It's one more moving part: a host, its own uptime, and a network hop.
  - Its failure is fleet-wide.
  - A self-hoster still needs the local pipe, so we'd have two paths.
  - Lazy start already gives the memory back when idle.
  - Behind Cloudflare, misses are rare: one per stamped URL per tip.

The bake-off's numbers don't make the shared host clearly simpler, so each bitviewd keeps its own.

## Home's tiles from the same card mode

Covers and banners are a separate proposal, reported with its own sheet: each tile frame shot from the page's card mode
with its words off, in place of hand-set crop rects. Not decided here.
