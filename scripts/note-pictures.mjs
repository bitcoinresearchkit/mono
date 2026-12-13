// How the blog keeps a note's pictures, for both that write them: blog.mjs from their address on X, blog-notes.mjs
// --draft from an article's draft.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
// (AVIF, which every target reads, 1600px wide at most, at SVT-AV1's CRF 24: over the 142 posted pictures (12-13) CRF 22
// averaged an SSIM of 0.9871 and CRF 26 0.9839 to cwebp -q 80's 0.9853, so 24 is WebP's quality in fewer bytes. The card
// a JPEG, which every crawler reads, cut from the middle.)
export const PICTURE = ["-vf", "scale=w='2*trunc(min(1600,iw)/2)':h=-2", "-c:v", "libsvtav1", "-crf", "24", "-preset", "4", "-pix_fmt", "yuv420p", "-frames:v", "1"];
export const CARD = ["-vf", "scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630", "-q:v", "5"];
/** A picture written `how` (PICTURE or CARD), said. @param {string} from @param {string[]} how @param {string} to */
export function encode(from, how, to) {
  mkdirSync(dirname(to), { recursive: true });
  const r = Bun.spawnSync(["ffmpeg", "-loglevel", "error", "-y", "-i", from, ...how, to], { stderr: "pipe", env: { ...process.env, SVT_LOG: "1" } });
  if (r.exitCode) throw new Error(`ffmpeg ${from} → ${to}: ${r.stderr}`);
  console.log(`${to.slice(REPO.length + 1)} written`);
}
