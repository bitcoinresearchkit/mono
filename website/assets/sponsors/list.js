// Who sponsors Bitview, each thanked by name and linking to its own website: the one list the README's "Sponsored by"
// and the API page's line are written from, by scripts/home.mjs, which also checks this list against the folder's
// files.
//
// A logo is a file in this folder, or one the used-by list already holds, named from here (`../used-by/…`), so there's
// one copy of it; where it came from is said beside the file's list.
//   checkonchain  used-by's two (../used-by/list.js)

/**
 * A user's fields (../used-by/list.js), `logo` and `dark` as files named from this folder.
 *
 * @typedef {import("../used-by/list.js").User} Sponsor
 */

/** In the order shown. @type {Sponsor[]} */
export const SPONSORS = [
  { name: "Checkonchain", url: "https://www.checkonchain.com/", logo: "../used-by/checkonchain.svg", dark: "../used-by/checkonchain-dark.svg", scale: 1.15 },
];
