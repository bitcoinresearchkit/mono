// How the blog keeps a note's pictures, for both that write them: blog.mjs from their address on X, blog-notes.mjs
// --draft from an article's draft. Needs ffmpeg and cwebp (this ffmpeg has no libwebp encoder, so the WebP is cwebp's).
import { createHash } from "node:crypto";
import { mkdirSync, renameSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
/** WebP's quality, the site's one: the front page's pictures (home.mjs, Chromium's encoder) and a note's (cwebp, the same
 * libwebp). Changing it leaves the note pictures already written as they are, until they're deleted and written again. */
export const WEBP_QUALITY = 70;
const HASH = "[0-9a-f]{10}";
/** A picture's file name on the blog, by the hash of what it came from (its address on X, or a draft's bytes): a post
 * joining its thread never moves another's. @param {string | Uint8Array} source */
export const pictureName = (source) => `${createHash("sha256").update(source).digest("hex").slice(0, 10)}.webp`;
/** The regular expression's source of any picture's file name. */
export const PICTURE_FILE = `${HASH}\\.webp`;
/** The hash in a picture's file name or address. @param {string} name */
export function pictureHash(name) {
  const hash = new RegExp(`(${HASH})\\.webp$`).exec(name)?.[1];
  if (!hash) throw new Error(`${name} is not a picture's name`);
  return hash;
}

/** @param {string[]} command @param {string} what @param {Uint8Array} [stdin] */
function run(command, what, stdin) {
  const r = Bun.spawnSync(command, { stdin, stderr: "pipe", stdout: "pipe" });
  if (!r.success) throw new Error(`${what}: ${r.stderr.toString().trim() || `killed by signal ${r.signalCode}`}`);
  return r.stdout;
}
/** @param {string} from @param {string[]} how @param {string} to */
const ffmpeg = (from, how, to) => run(["ffmpeg", "-loglevel", "error", "-y", "-i", from, ...how, to], `ffmpeg ${from} → ${to}`);
/** Writes `to` by way of a file beside it, so a run stopped mid-encode leaves no partial file that the next run would
 * take as done. @param {string} to @param {(partial: string) => void} write */
function writeWhole(to, write) {
  mkdirSync(dirname(to), { recursive: true });
  const partial = join(dirname(to), `.partial.${basename(to)}`);
  write(partial);
  renameSync(partial, to);
  console.log(`${to.slice(REPO.length + 1)} written`);
}

/** A note's picture, WebP (which every target reads, Lockdown Mode's iPhone too), 1600px wide at most. @param {string} from @param {string} to */
export function picture(from, to) {
  const png = ffmpeg(from, ["-vf", "scale=w='min(1600,iw)':h=-1", "-f", "image2pipe", "-c:v", "png", "-frames:v", "1"], "-");
  writeWhole(to, (partial) => run(["cwebp", "-quiet", "-q", String(WEBP_QUALITY), "-o", partial, "--", "-"], `cwebp ${from} → ${to}`, png));
}
/** A note's share card, a JPEG (which every crawler reads), cut from the middle. @param {string} from @param {string} to */
export function card(from, to) {
  writeWhole(to, (partial) => ffmpeg(from, ["-vf", "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630", "-q:v", "5"], partial));
}
