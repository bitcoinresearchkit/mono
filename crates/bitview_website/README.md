# bitview_website

Serves Bitview's website: the copy embedded in the build, debug builds included.

`/` serves `index.html` and `/<path>` the file it names, else that folder's own `index.html`, else, for a path without
an extension, the page of the nearest folder above it if that page makes the addresses under its folder: it declares
`<meta name="routes" content="client" />` in its head, exactly so (Explorer, Studio, Miners), and reads its own address.
A folder whose page info lists addresses below it needs that declaration; one elsewhere (after `<body>`, on the root's
page, on a page not a folder's, written another way or twice) stops router initialization with its file and line.
An address no file answers that is served elsewhere answers 308 to the same place under its new folder (`/address/…`
to the explorer's), to the page that now reads its query (`/series/…` to Catalog's), or to the page that replaced it
(`/charts` to Studio's; `MOVED` in `src/handlers.rs`, each entry checked at startup to go to a page the site serves),
each 308 revalidated as the files are, so a redirect changed with a release reaches browsers; anything else is 404, with
the site's `404.html` for a request whose `Accept` lists `text/html` (a browser's), a plain message otherwise, both
`no-store` since the answer depends on `Accept`. Release builds tag each response with an ETag of its content, and with the same hash in a
`Bitview-Version` header, which an open page reads to tell when a newer version of it is served
(`website/assets/version`).

The site's scripts, stylesheets and pages' inline scripts and styles are served without their comments and the
whitespace no reader needs, made once at startup (`src/minify.rs`, a pass over tokens), debug builds included; a page's
markup stays as written. Everything below names and hashes the served bytes. A script the pass can't read (a string,
template, comment or regular expression left open) stops router initialization with its file and line.

The embedded site is served under one release, a hash of every file's path, content type and content. A page as
served names each of the site's files it lists by path from the root (`src`, `srcset`, `url()`, a `<link>`'s `href`;
never an `<a href>`) at the file's own version, `/<path>?v=<version>` (the first 8 hex of its hash), held for good
(`immutable`), and starts its head with an import map giving each module the page can reach that address. The modules
a page reaches are worked out at startup: the quoted names of module files in the page, then in each module they
name, transitively. Imports, static or dynamic, relative or absolute, resolve to the plain path and the map adds the
version, so a release that changes one module changes its address and the pages, nothing else: a reload asks for the
page alone, and after a release, for what changed. A dynamic import given anything but a module's name as written
stops router initialization, as its module, left out of the map, would load at a second address as a second copy.
An earlier version's address (an open page loading late) answers the current file, revalidated, as only the current
version is held.

Every file is also at `/v/<release>/<path>`, cached for good, for what a script names at run time (`import.meta.resolve`
through the map's `/`; a classic script's through `bitviewLaunch.resolve`). Workers start at the same files' second
address, `/w/<release>/<path>` (the map's `worker/`), and import relative to it (a worker has no import map): in
WebKit, a page's module whose address a worker has also loaded comes from the network on each reload after (Studio's
`website/studio/workers.js`). An earlier release's address answers the current file, revalidated. Pages need a
literal `<head>`, and module scripts with a `src` name a site file by its absolute path. Invalid embedded pages stop
router initialization with every bad file named.

Outside a release's or a file version's address, browsers revalidate every answer (`max-age=1, must-revalidate`). With
`router(true)` (the server's `--cdn`: a CDN in front, purged on every release) the site's files and
pages also carry `CDN-Cache-Control: immutable`, as only a release changes them; redirects don't.

## Behind Cloudflare

Cloudflare drops pages' ETag whenever one of its features that process HTML is on for the zone, whether or not it
changes anything: browsers then download every page again in full instead of revalidating it (a 304 with no body).
Automatic HTTPS Rewrites alone does it (turned back on for a test, every page lost its ETag within seconds); Email
Address Obfuscation, Server Side Excludes and Replace insecure JavaScript libraries are of the same kind. The
website needs none of them (no `http://` links, no `<!--sse-->` blocks, no third-party
scripts, and its email addresses are plain text, which obfuscation would only break): bitview.space has them all off. Scripts, images and JSON keep their ETag either way. Cloudflare drops the
ETag on every `HEAD` request too, but keeps the server's own headers (`Bitview-Version`) on `GET` and `HEAD` alike.

## Usage

```rust,ignore
use bitview_website::router;

let website_router = router(false);
let app = your_api_router.merge(website_router);
```

## Standalone Server

See the `website` example for a complete standalone server with tracing, and other middleware.

```sh
cargo run -p bitview_website --example website
```

Open `http://localhost:3110` (or port 3111 if 3110 is occupied) for Bitview's front page and its apps.

## Share cards made on demand

`router(_, Some(site))` serves each page with its `og:image` naming its card made on demand, `<site>/card/<address>`
(`site` the site's public URL, where the server that makes it answers), instead of
its app's release card (`assets/cards/<app>.jpg`): an app's own page, its card's address in `assets/cards.json` (the
recipe `scripts/home.mjs` makes the release cards by); and each page a folder's page info lists (Studio's charts), its
own address, written into its head in place of its index's, unless its JSON-LD names an image of its own (Studio's
folders, which show no chart), which it keeps; and each address under an app whose page makes the addresses under its
folder and lists none (Explorer's blocks, transactions and addresses), its own. `card(address)` says whether one of those names a card
there, and how its page is finished (`assets/card.js`'s `finish`); `card_recipe()` is the recipe. The server that
makes the cards serves the route (`bitview_server`).

## Address-specific page info

A folder can publish `page-info.json.gz`: a gzip-compressed UTF-8 JSON object keyed by addresses relative to that
folder (`"/"`, `"/articles/example"`, etc.). Each entry has `title`, `description`, `canonical`, `json_ld` (a JSON value)
and `markdown`. Only entries belonging to the `index.html` actually selected by the nearest-folder rule apply.
The entries list every address that index answers. Any other that is a listed one written with the slash the other
way, or under a folder that moved (`MOVED`), or both, answers 308 to it; the rest answer 404 (`no-store`), with the
folder's own `index.html` as the page for a browser, so its app can say what is missing there, and the plain message
otherwise. A
folder without the file keeps the ordinary response. Invalid data or templates stop router initialization with the file's name.

That index provides exactly one pair of each marker, in document order:

```html
<head>
  <!-- page-info-head -->
  <!-- The generic title, description, canonical, og:title/description/url and JSON-LD go here. -->
  <!-- /page-info-head -->
</head>
<body>
  <article id="page-info"><!-- page-info-body --><!-- /page-info-body --></article>
</body>
```

The server replaces the head slot and fills the body slot. The Markdown subset supports headings, paragraphs,
unordered lists and HTTP(S), root-relative or fragment links; raw HTML is escaped. Rendered entries load once when
the router starts. Gzip keeps large generated
catalogs small on disk and in embedded builds; requests never decompress or render Markdown.

An app removes its body article when it starts, leaving that article readable when JavaScript cannot run.

Each entry's Markdown has an address of its own, its twin: the page's address and `.md`, a folder's page being its
`index.html` (`/studio/index.html.md`, `/studio/presets/valuation/mvrv.md`), where llmstxt.org has readers look.
The page names its twin in a `Link` header (`rel="alternate"; type="text/markdown"`) and in a `<link>` of its
head; the twin names its page (`rel="canonical"`). Nothing is negotiated: an address answers the same bytes whatever
`Accept` says, so pages and twins are cached as every other document is. A twin takes no query, and a file of that
name comes first. Each entry's two ETags are made as the router starts (the page's from its index's hash and what is
written in, the twin's from its Markdown) and its index's slots are found once, so a 304 renders no page.
