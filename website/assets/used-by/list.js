// Who uses Bitview, each linking to its own website, its logo in this folder: the one list the README's "Used by",
// the project page's strip (/dev/#used-by) and the API page's line are written from, by scripts/home.mjs, which
// also checks this list against the folder's files.
//
// Each logo fetched once, 2026-11-18, from the org's own site, trimmed to its ink and kept as published unless noted.
// `dark` is for dark backgrounds (the README's dark mode); /dev draws `logo`'s shape alone, in the page's ink.
//   sparrowwallet    no wordmark anywhere (its site sets the name as text): its bird from the app's own repository,
//                    github.com/sparrowwallet/sparrow, src/main/resources/image/sparrow-black-small@3x.png, and
//                    sparrow-white-small@3x.png for dark, both untrimmed (one size)
//   lookintobitcoin  https://www.lookintobitcoin.com/svg/oneline_blue-black_transparent_1246w%201.svg (the PNG inside it);
//                    no dark one published: dark is its black made white, its blue kept
//   checkonchain     https://www.checkonchain.com/ (its header's Checkonchain_Logo_2026_WHITE.svg, cdn.prod.website-files.com)
//                    is dark; no light one published: light is its white made ink
//   newhedge         https://newhedge.io/assets/newhedge_logo_fit-1e8c778f….svg (its header's; viewBox added, editor ids
//                    dropped); no dark one published: dark is it filled white
//   thebitcoinlayer  https://thebitcoinlayer.com/logos/tbl-white-edgeless.png is dark; light is a copy of it in black,
//                    as its own site's light mode shows it (there by a filter)
//   qfilabs          no wordmark anywhere (Substack sets the name as text): its mark from its og:image,
//                    substack-post-media/…/66937bef-…_1024x1024.png, its black ground made transparent; reads on both
//   papanglabs       no wordmark anywhere (its header is the mark alone): https://papanglabs.com/images/logo-encre.svg,
//                    and logo-creme.svg for dark, viewBox trimmed to the mark; light with its cream eye stripe cut out
//                    of the head instead, so the ground shows there (alike on a light ground) and /dev's shape keeps
//                    the eye
//   atreidis         its header's inline SVG at https://atreidis.app/, the four bars without its "atreidis.app" text (set
//                    in Geist, which isn't ours); reads on both
//   jameseaston      no wordmark anywhere (its header sets the name as text): its favicon, an inline SVG at
//                    https://www.jameseastonuk.com/ (fetched 2026-12-05), its "JE" text made paths in Arial Bold as the
//                    favicon names it; dark is it as published, light the tile alone with the letters cut out, so
//                    /dev's shape keeps them
//   bitcoinurpd     no wordmark anywhere (its page sets no name beside it): its favicon, https://bitcoinurpd.com/favicon.svg
//                    (fetched 2026-12-05), a white tile with a black triangle; dark is it as published, light the
//                    triangle alone (the tile is the page's own ground there)
//   daybreak        no wordmark anywhere (its header sets the name as text): its header's inline SVG at
//                    https://daybreak.aronlab.dev/ (fetched 2026-12-05), viewBox trimmed to the mark; dark is it as
//                    published, light its pale line made the ink of its own favicon (assets/favicon.svg), #0A0A0A
//   bitstatedaily   no wordmark anywhere (its header sets the name as text): its header's badge, an inline 96 px PNG
//                    at https://bitstatedaily.com/ (fetched 2026-12-05), cut to the circle its CSS shows it in; dark is
//                    it as published, light its black disk with the badge's bright details cut out, so the ground shows
//                    there and /dev's shape keeps them
//   indigodevlab    no logo anywhere: its header's avatar, https://indigodevlab.com/indigo.jpg (a photograph, also its
//                    favicon; fetched 2026-12-05), cut to the circle its header shows it in and set to 128 px; dark is
//                    it as published, light its darkness kept and its brightness cut out, so /dev's shape keeps the photo
//   axeladlerjr     https://axeladlerjr.com/assets/images/logo.svg (its header's, fetched 2026-12-05); no dark one
//                    published: dark is it filled white
//   blockunity      https://cms.blockunity.io/uploads/Blockunity_Name_only_ffefad4e53.png (its header's wordmark; its
//                    mark beside it is left out), trimmed and set to 600 px wide; is black: dark is it made white
//   criptonoticias  https://www.criptonoticias.com/wp-content/uploads/2026/01/Logo-Criptonoticias-3.png (its header's;
//                    the page itself is behind a Cloudflare challenge, so the address is from its header as another
//                    fetch read it), trimmed; its slate and blue read on both
//   paradigma       no wordmark anywhere (its header is the mark alone): https://paradigma.education/bf/a/866e4cb16caf852e7ce0cb3da4f408e0.svg
//                    (fetched 2026-12-05), viewBox trimmed to the mark; its green reads on both
//   ibiswallet      no wordmark anywhere (it has no website: linked to its repository, which sets the name as text): its app
//                    icon, fastlane/metadata/android/en-US/images/icon.png in github.com/aeonBTC/IbisWallet (fetched
//                    2026-12-05; the launcher vector in app/src/main/res is a cruder drawing of it, not used), its dark
//                    ground (#0D1117) made transparent, trimmed and set to 192 px wide; dark is its white bird, light the
//                    bird in that ground's colour
//   bec             https://github.com/jptsantossilva/BEC/blob/HEAD/static/bec-logo.svg (its repository's logo, no
//                    header image on https://jptsantossilva.github.io/BEC/; fetched 2026-12-05), its "BEC" text made
//                    paths in Arial Bold as the file names it, viewBox trimmed to the ink; light as published (#172033),
//                    dark filled white
//   loopxxi          https://loopxxi.com/assets/visual/wordmark-270.webp (its header's wordmark; no SVG published; fetched
//                    2026-12-10), trimmed and kept as PNG; its cream is for dark: dark is it as published, light its
//                    cream made the site's own ink (#121211)

/**
 * @typedef {object} User
 * @property {string} name
 * @property {string} url its website
 * @property {string} logo the file's name in this folder, for light backgrounds (and its shape for /dev)
 * @property {string} [dark] the file's name for dark backgrounds, when `logo` doesn't read on them
 * @property {true} [mark] the logo is a mark alone: the name is set beside it, in the page's own font
 * @property {number} [scale] the logo's height against the others' (1), so all read at one optical height
 */

/** In the order shown. @type {User[]} */
export const USERS = [
  { name: "Sparrow Wallet", url: "https://sparrowwallet.com/", logo: "sparrowwallet.png", dark: "sparrowwallet-dark.png", mark: true, scale: 1.1 },
  { name: "Look Into Bitcoin", url: "https://www.lookintobitcoin.com/", logo: "lookintobitcoin.png", dark: "lookintobitcoin-dark.png", scale: 0.85 },
  { name: "Checkonchain", url: "https://www.checkonchain.com/", logo: "checkonchain.svg", dark: "checkonchain-dark.svg", scale: 1.15 },
  { name: "Newhedge", url: "https://newhedge.io/", logo: "newhedge.svg", dark: "newhedge-dark.svg", scale: 0.85 },
  { name: "The Bitcoin Layer", url: "https://thebitcoinlayer.com/", logo: "thebitcoinlayer.png", dark: "thebitcoinlayer-dark.png", scale: 1.3 },
  { name: "QFI Labs", url: "https://qfilabs.substack.com/", logo: "qfilabs.png", mark: true },
  { name: "Papang Labs", url: "https://papanglabs.com/", logo: "papanglabs.svg", dark: "papanglabs-dark.svg", mark: true, scale: 0.85 },
  { name: "Atreidis", url: "https://atreidis.app/", logo: "atreidis.svg", mark: true },
  { name: "James Easton", url: "https://www.jameseastonuk.com/", logo: "jameseaston.svg", dark: "jameseaston-dark.svg", mark: true },
  { name: "Bitcoin URPD", url: "https://bitcoinurpd.com/", logo: "bitcoinurpd.svg", dark: "bitcoinurpd-dark.svg", mark: true },
  { name: "Daybreak", url: "https://daybreak.aronlab.dev/", logo: "daybreak.svg", dark: "daybreak-dark.svg", mark: true, scale: 0.7 },
  { name: "BitStateDaily", url: "https://bitstatedaily.com/", logo: "bitstatedaily.png", dark: "bitstatedaily-dark.png", mark: true, scale: 1.1 },
  { name: "Indigo Dev Lab", url: "https://indigodevlab.com/", logo: "indigodevlab.png", dark: "indigodevlab-dark.png", mark: true, scale: 1.1 },
  { name: "Axel Adler Jr", url: "https://axeladlerjr.com/", logo: "axeladlerjr.svg", dark: "axeladlerjr-dark.svg", scale: 0.9 },
  { name: "Blockunity", url: "https://blockunity.io/", logo: "blockunity.png", dark: "blockunity-dark.png", scale: 0.6 },
  { name: "CriptoNoticias", url: "https://www.criptonoticias.com/", logo: "criptonoticias.png" },
  { name: "Paradigma Education", url: "https://paradigma.education/", logo: "paradigma.svg", mark: true, scale: 1.2 },
  { name: "Ibis Wallet", url: "https://github.com/aeonBTC/IbisWallet", logo: "ibiswallet.png", dark: "ibiswallet-dark.png", mark: true, scale: 1.2 },
  { name: "BEC", url: "https://jptsantossilva.github.io/BEC/", logo: "bec.svg", dark: "bec-dark.svg", scale: 0.6 },
  { name: "Loop XXI", url: "https://loopxxi.com/", logo: "loopxxi.png", dark: "loopxxi-dark.png", scale: 1.3 },
];
