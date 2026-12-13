// How the blog keeps a note's pictures, for both that write them: blog.mjs from their address on X, blog-notes.mjs
// --draft from an article's draft.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
/** WebP's quality, the site's one: the front page's pictures (home.mjs, Chromium's encoder) and a note's (cwebp, the same libwebp). */
export const WEBP_QUALITY = 70;
// (WebP, which every target reads, Lockdown Mode's iPhone too, 1600px wide at most. The card a JPEG, which every crawler reads,
// cut from the middle.)
export const PICTURE = ["-vf", "scale=w='min(1600,iw)':h=-1", "-f", "image2pipe", "-c:v", "png", "-frames:v", "1"];
export const CARD = ["-vf", "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630", "-q:v", "5"];
/** A picture written `how` (PICTURE or CARD), said: PICTURE's is scaled by ffmpeg and encoded by cwebp. @param {string} from @param {string[]} how @param {string} to */
export function encode(from, how, to) {
  mkdirSync(dirname(to), { recursive: true });
  const piped = how.includes("image2pipe");
  const r = Bun.spawnSync(["ffmpeg", "-loglevel", "error", "-y", "-i", from, ...how, piped ? "-" : to], { stderr: "pipe", stdout: piped ? "pipe" : "ignore" });
  if (r.exitCode) throw new Error(`ffmpeg ${from} → ${to}: ${r.stderr}`);
  if (piped) {
    const w = Bun.spawnSync(["cwebp", "-quiet", "-q", String(WEBP_QUALITY), "-o", to, "--", "-"], { stdin: r.stdout, stderr: "pipe" });
    if (w.exitCode) throw new Error(`cwebp ${from} → ${to}: ${w.stderr}`);
  }
  console.log(`${to.slice(REPO.length + 1)} written`);
}
