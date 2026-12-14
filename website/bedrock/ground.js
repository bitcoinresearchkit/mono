// @ts-check
// The ground under the price, drawn from its layers' own edges: open water to the top of the picture, then water, sand
// and rock. Each layer is one flat colour, the water's five darker with depth and the open water over them flat too. The layers
// are filled in turn from the highest, each down to the next one's edge. A layer has a grain and
// marks hung a fixed way under its upper edge, so they follow every bend of it. In the rock the only lines that run on
// are the seven floors' edges: what's inside a floor is strewn, short and apart. All of it is at one scale: the shells
// in the last floor are no larger than the pebbles above them.
//
// How it's called:
//
//   const ground = new Ground(levels, top);
//   ground.draw(g, view);                    // g: a 2D context scaled so that 1 is a CSS pixel
//
// `levels[k][i]` is layer k's upper edge at place i, the highest layer first, on a scale that runs straight down the
// picture: for prices on a log scale, their log10. NaN before the first place there's ground. Seventeen of them are the
// whole ground (5 of water, 5 of sand, 7 of rock); `top` says which layer the first one is, so the rock alone is
// `new Ground(levels.slice(10), 10)`. One number a layer in place of a list is level ground: one day's.
//
// `view` says where that falls in the picture:
//
//   y(level)       where a level is, px from the picture's top
//   width, height  the picture's size, px (on a chart: x0, x1 in place of width, the part being drawn)
//   dpr            canvas pixels to a CSS pixel
//   time           { spacing, x(i), index(x) }: where place i is across the picture and back, px. Not for level ground.
//   near           how close the ground is seen: 1 as on the chart of every year, 2 twice as close. Beds, stones and
//                  shells grow by it while the grain stays as fine as the screen, and what's in the shells shows.
//   still          true for a picture drawn once: each grain is painted where it lies and nothing is kept. Without it
//                  the grains are tiles made once for a `near` and a `dpr`, for a chart that draws at each frame.
//   lying          true to lay the ground on its side, its top at the right: `y` is then px from the picture's left.
//
//   chart, every year      ground.draw(g, { time, y: (v) => scale.y(10 ** v), height: scale.height, x0, x1, dpr })
//   a short span, close    ground.draw(g, { time, y, width, height, dpr, near: 1.6, still: true })
//   one day, standing      new Ground(day).draw(g, { y, width, height, dpr, near: 2.5, still: true })
//   one day, lying down    new Ground(day).draw(g, { y: x, width, height, dpr, near: 2, still: true, lying: true })
//   the rock from near     new Ground(day.slice(10), 10).draw(g, { y, width, height, dpr, near: 3, still: true })
//
// A picture drawn once is drawn again when its box or the screen's pixel density changes; the ground has no colours of
// its own for a dark page (the page there is the deepest rock's colour, COLORS[16]).

import { LANDSCAPE, SKY } from "/studio/palette.js";

/** The open water's one colour, over the highest edge up to the picture's top. */
export const OPEN = SKY;
/** The layers of water and of sand. */
const WATER = 5, SAND = 5;
/**
 * A colour a layer, the highest first: Studio's landscape for the water and the sand, then seven
 * greys in even steps of lightness from a pale stone to the landscape's last, so each floor differs from its neighbours by as much.
 */
export const COLORS = [...LANDSCAPE.slice(0, WATER + SAND), "#adb1b4", "#93979a", "#7b7f82", "#63676a", "#4c4f52", "#36393c", LANDSCAPE[14]];

/** @typedef {"grain" | "speckle" | "pebbles" | "cleavage" | "crystals" | "current"} TileKind */
/** @typedef {{ kind: TileKind, color: string, ink: string, light: string, seed: number, amount: number, size: number }} Texture */
/** @typedef {{ ink: string, light: string, r: () => number, amount: number, size: number, near: number, band?: Band }} Pen (`near`: how close it's seen, for what stays as fine as the screen; `band`: where a still picture's clip lets it show) */
/**
 * Where a layer can show in a still picture, px from its grain's corner: in each column from `start` on, from `lo` down
 * to `hi`, a px wider each way than its clip. What lies wholly outside is not drawn: the clip would take all of it.
 * @typedef {{ start: number, lo: Float32Array, hi: Float32Array }} Band
 */

/** Sides that share no factor, so two layers' tiles never line up; large where a mark could be told from its twin. */
const SIZE = /** @type {const} */ ({ grain: [97, 89], speckle: [211, 193], pebbles: [331, 283], cleavage: [173, 157], crystals: [239, 223], current: [409, 101] });

/** Seeded, so the same picture each time. @param {number} seed */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A place's own number in 0…1, the same each time. @param {number} n @param {number} seed */
function hash(n, seed) {
  let t = Math.imul(n ^ (seed * 0x9e3779b1), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

/** Whether anything over [x0, x1] by [y0, y1] can show in a band; anywhere, without one. @param {Band | undefined} band @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 */
function shows(band, x0, x1, y0, y1) {
  if (!band) return true;
  const { start, lo, hi } = band;
  for (let c = Math.max(0, Math.floor(x0) - start), end = Math.min(lo.length - 1, Math.floor(x1) - start); c <= end; c++) if (lo[c] <= y1 && hi[c] >= y0) return true;
  return false;
}

/**
 * Drawn once more past each edge a mark crosses, so the tile repeats without a seam; in a still picture, only where it can show.
 * @param {number} w @param {number} h @param {number} x @param {number} y @param {number} reach
 * @param {(x: number, y: number) => void} draw @param {Band} [band]
 */
function wrapped(w, h, x, y, reach, draw, band) {
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx + reach >= 0 && x + dx - reach <= w && y + dy + reach >= 0 && y + dy - reach <= h && shows(band, x + dx - reach, x + dx + reach, y + dy - reach, y + dy + reach)) draw(x + dx, y + dy);
}

/** A glint's strokes, outside in: [width px, part of its strength]. */
const GLINT = /** @type {const} */ ([[3, 0.18], [0.8, 1]]);
/** The share of lit streaks the sun catches. */
const CREST = 0.4;

/** @type {Record<TileKind, (g: CanvasRenderingContext2D, w: number, h: number, p: Pen) => void>} */
const TILES = {
  // The finest there is: a screen pixel each, however close the rest is seen.
  grain(g, w, h, p) {
    const r = p.r, dot = 1 / p.near, n = Math.round(w * h * 0.2 * p.amount * p.near * p.near), band = p.band;
    /** Whether the dot at column `i`, row `j` can show (a band is widened by a column, so its left px is enough). */
    const seen = (/** @type {number} */ i, /** @type {number} */ j) => {
      if (!band) return true;
      const column = Math.floor(i * dot) - band.start;
      return column >= 0 && column < band.lo.length && band.lo[column] <= (j + 1) * dot && band.hi[column] >= j * dot;
    };
    // (Firefox keeps a transform in 32 bits: a quarter turn leaves 4.4e-8 where the others leave 6e-17, so "nothing" is a millionth of the matrix's own size.)
    const { a, b, c, d, e, f } = g.getTransform(), none = 1e-6 * Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)), upright = Math.abs(b) <= none && Math.abs(c) <= none;
    if (!upright && (Math.abs(a) > none || Math.abs(d) > none)) throw new Error("ground.js grain: a picture turned other than by quarters");
    // (Tens of thousands of dots a layer, each a fillRect under the layer's clip, were most of a page's paint. They are
    // the same dots, in the same order and at the same strength, written into pixels here and laid on in one draw under
    // the same clip. Each covers the part of a screen pixel a filled rectangle would.)
    const X = (/** @type {number} */ x, /** @type {number} */ y) => a * x + c * y + e, Y = (/** @type {number} */ x, /** @type {number} */ y) => b * x + d * y + f;
    const left = Math.max(0, Math.floor(Math.min(X(0, 0), X(w, h)))), top = Math.max(0, Math.floor(Math.min(Y(0, 0), Y(w, h))));
    const right = Math.min(g.canvas.width, Math.ceil(Math.max(X(0, 0), X(w, h)))), foot = Math.min(g.canvas.height, Math.ceil(Math.max(Y(0, 0), Y(w, h))));
    const wide = right - left, high = foot - top;
    if (wide <= 0 || high <= 0) return;
    const pixels = dotsFor(wide, high), data = pixels.data, stride = pixels.width * 4, ink = rgbOf(p.ink), light = rgbOf(p.light);
    // (The box the dots touched: only it is laid on, then cleared for the next layer.)
    let minX = wide, maxX = 0, minY = high, maxY = 0;
    // (A dot's sides on the screen: along x from the place across, or from the place down when the ground lies.)
    const ax = upright ? a * dot : 0, cx = upright ? 0 : c * dot, by = upright ? 0 : b * dot, dy = upright ? d * dot : 0;
    for (let k = 0; k < n; k++) {
      const alpha = (0.04 + r() * 0.13) * p.size, inks = r() < 0.6 ? ink : light, i = Math.floor(r() * w * p.near), j = Math.floor(r() * h * p.near);
      if (!seen(i, j)) continue;
      let x0 = ax * i + cx * j + e - left, x1 = x0 + ax + cx, y0 = by * i + dy * j + f - top, y1 = y0 + by + dy;
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
      const pxFrom = Math.max(0, Math.floor(x0)), pxEnd = Math.min(wide, Math.ceil(x1)), pyFrom = Math.max(0, Math.floor(y0)), pyEnd = Math.min(high, Math.ceil(y1));
      if (pxFrom >= pxEnd || pyFrom >= pyEnd) continue;
      if (pxFrom < minX) minX = pxFrom;
      if (pxEnd > maxX) maxX = pxEnd;
      if (pyFrom < minY) minY = pyFrom;
      if (pyEnd > maxY) maxY = pyEnd;
      for (let py = pyFrom; py < pyEnd; py++) {
        const down = alpha * (Math.min(y1, py + 1) - Math.max(y0, py));
        for (let px = pxFrom; px < pxEnd; px++) {
          // (Source over, kept unpremultiplied as ImageData is.)
          const s = down * (Math.min(x1, px + 1) - Math.max(x0, px)), at = py * stride + px * 4, under = (data[at + 3] / 255) * (1 - s), out = s + under;
          (data[at] = (inks[0] * s + data[at] * under) / out), (data[at + 1] = (inks[1] * s + data[at + 1] * under) / out), (data[at + 2] = (inks[2] * s + data[at + 2] * under) / out), (data[at + 3] = out * 255);
        }
      }
    }
    if (minX >= maxX) return;
    // (A sheet of its own each time: one sheet written again while a canvas still holds a draw from it is copied whole first.)
    const boxW = maxX - minX, boxH = maxY - minY, laid = sheet(boxW, boxH, true);
    laid.putImageData(pixels, -minX, -minY, minX, minY, boxW, boxH);
    g.save(), g.setTransform(1, 0, 0, 1, 0, 0), (g.globalAlpha = 1), g.drawImage(laid.canvas, left + minX, top + minY), g.restore();
    for (let py = minY; py < maxY; py++) data.fill(0, py * stride + minX * 4, py * stride + maxX * 4);
  },
  // Grains of sand: most small, a few large, each lit or in shade.
  speckle(g, w, h, p) {
    TILES.grain(g, w, h, { ...p, amount: 0.8, size: 1 });
    const r = p.r;
    for (let k = 0, n = Math.round(((w * h) / (60 * p.size * p.size)) * p.amount); k < n; k++) {
      const x = r() * w, y = r() * h, rx = (r() < 0.12 ? 1.4 + r() * 1.3 : 0.5 + r() * 0.8) * p.size, ry = rx * (0.55 + r() * 0.4), turn = (r() - 0.5) * 1.2, alpha = 0.18 + r() * 0.32, lit = r() < 0.3;
      wrapped(w, h, x, y, rx + 1, (x, y) => {
        (g.globalAlpha = alpha), (g.fillStyle = lit ? p.light : p.ink);
        g.beginPath(), g.ellipse(x, y, rx, ry, turn, 0, 6.283), g.fill();
      }, p.band);
    }
  },
  // Rounded stones apart from each other, lit from the upper left: a lighter body, a bright rim over it, shade under it.
  pebbles(g, w, h, p) {
    TILES.grain(g, w, h, { ...p, size: 1 });
    // (Each stone is kept in the cell of a grid it lies in, so one being placed is tried against its neighbours alone:
    // x, y and size in a row each. A stone's place is tried for every one strewn, a picture's tens of thousands.)
    const r = p.r, cols = Math.max(1, Math.floor(w / (22 * p.size))), rows = Math.max(1, Math.floor(h / (22 * p.size))), cells = Array.from({ length: cols * rows }, () => /** @type {number[]} */ ([]));
    const cell = (/** @type {number} */ x, /** @type {number} */ y, dx = 0, dy = 0) => cells[mod(Math.floor((x / w) * cols) + dx, cols) + mod(Math.floor((y / h) * rows) + dy, rows) * cols];
    const free = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rx) => {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const near = cell(x, y, dx, dy);
          for (let i = 0; i < near.length; i += 3) {
            const across = ((x - near[i] + w * 1.5) % w) - w / 2, down = ((y - near[i + 1] + h * 1.5) % h) - h / 2, apart = rx + near[i + 2] + 1.2;
            if (across * across + down * down < apart * apart) return false;
          }
        }
      }
      return true;
    };
    /** `n` stones `scale` the size; one of the `sure` is laid even where it finds no room of its own. */
    const strew = (/** @type {number} */ n, /** @type {number} */ scale, /** @type {boolean} */ sure) => {
      for (let k = 0; k < n; k++) {
        let x = 0, y = 0, rx = 0, found = false;
        for (let tries = 0; tries < 8 && !found; tries++) (x = r() * w), (y = r() * h), (rx = (1.3 + r() * r() * r() * 9) * p.size * scale), (found = free(x, y, rx));
        if (!found && !sure) continue;
        cell(x, y).push(x, y, rx);
        const ry = rx * (0.55 + r() * 0.35), turn = (r() - 0.5) * 0.9, body = 0.1 + r() * 0.2, dark = r() < 0.3;
        wrapped(w, h, x, y, rx + 2, (x, y) => {
          (g.globalAlpha = 0.34), (g.fillStyle = p.ink);
          g.beginPath(), g.ellipse(x + 0.7 * scale, y + 0.9 * scale, rx, ry, turn, 0, 6.283), g.fill();
          (g.globalAlpha = body), (g.fillStyle = dark ? p.ink : p.light);
          g.beginPath(), g.ellipse(x, y, rx, ry, turn, 0, 6.283), g.fill();
          (g.globalAlpha = 0.3), (g.strokeStyle = p.light), (g.lineWidth = 0.7 / Math.sqrt(p.near));
          g.beginPath(), g.ellipse(x, y, Math.max(0.2, rx - 0.4 * scale), Math.max(0.2, ry - 0.4 * scale), turn, 3.4, 5.2), g.stroke();
        }, p.band);
      }
    };
    const n = Math.round(((w * h) / (190 * p.size * p.size)) * p.amount);
    strew(n, 1, true);
    // (From near, the stones too small to show from afar, in the room between the others.)
    if (p.near >= 1.5) strew(Math.round(n * p.near * 1.5), 1 / p.near, false);
  },
  // Slate splits along planes that cut across its beds: close lines leaning one way, a few of them open.
  cleavage(g, w, h, p) {
    TILES.grain(g, w, h, { ...p, size: 1 });
    const r = p.r;
    // (The tile's own slope, whatever is painted: on the tile each line leaves the right side where it enters the left,
    // a tile higher. In pieces, as a plane shows where the stone has parted along it and not elsewhere.)
    const [across, up] = SIZE.cleavage, reach = (h * across) / up, pieces = h / up;
    for (let x = -reach; x < w; x += (2.5 + r() * 4.5) * p.size) {
      for (let t = -r() * 0.3 * pieces; t < 1; ) {
        const long = (0.06 + r() * r() * 0.5) / pieces, open = r() < 0.1, a = Math.max(0, t), b = Math.min(1, t + long);
        (g.globalAlpha = (open ? 0.42 : 0.1 + r() * 0.16) * p.amount), (g.strokeStyle = !open && r() < 0.3 ? p.light : p.ink), (g.lineWidth = (open ? 0.9 : 0.6) / Math.sqrt(p.near));
        if (b > a && shows(p.band, x + a * reach - 1, x + b * reach + 1, h - b * h - 1, h - a * h + 1)) g.beginPath(), g.moveTo(x + a * reach, h - a * h), g.lineTo(x + b * reach, h - b * h), g.stroke();
        t += long + (0.02 + r() * 0.16) / pieces;
      }
    }
  },
  // A stone that cooled slowly: small crystals lying every way, most of them catching the light.
  crystals(g, w, h, p) {
    TILES.grain(g, w, h, { ...p, size: 1 });
    const r = p.r;
    g.lineWidth = 0.9 / Math.sqrt(p.near);
    for (let k = 0, n = Math.round(((w * h) / 34) * p.amount); k < n; k++) {
      const x = r() * w, y = r() * h, turn = r() * 3.1416, half = (0.6 + r() * r() * 2.2) * p.size, dx = Math.cos(turn) * half, dy = Math.sin(turn) * half, alpha = 0.08 + r() * r() * 0.4, lit = r() < 0.7;
      wrapped(w, h, x, y, half + 1, (x, y) => {
        (g.globalAlpha = alpha), (g.strokeStyle = lit ? p.light : p.ink);
        g.beginPath(), g.moveTo(x - dx, y - dy), g.lineTo(x + dx, y + dy), g.stroke();
      }, p.band);
    }
  },
  // Sun on water: faint wavy streaks, lit and shaded, that fade in and out along their length, and a few short glints.
  current(g, w, h, p) {
    const r = p.r, fade = 0.5 + p.amount / 2, long = SIZE.current[0] * 0.75;
    /** Where the sun catches a lit streak's crests: [x, y, length, strength]. @type {number[][]} */
    const glints = [];
    // (Butt ends: round ones overlap where the pieces meet and bead a streak into dots.)
    g.lineCap = "butt";
    for (let k = 0, n = Math.round(((w * h) / 650) * p.amount); k < n; k++) {
      const x = r() * w, y = r() * h, length = 40 + r() * r() * long, rise = 0.3 + r() * 0.8, waves = 1 + Math.floor(r() * 3), phase = r() * 6.283;
      const dark = r() < 0.4, alpha = (0.1 + r() * 0.2) * fade;
      (g.strokeStyle = dark ? p.ink : p.light), (g.lineWidth = dark ? 0.8 : 0.6);
      wrapped(w, h, x + length / 2, y, length / 2 + 1, (cx, cy) => {
        // (Its own stroke a piece, each at its own strength: one path can't fade along its length.)
        for (let s = 0, x0 = cx - length / 2; s < length; s += 4) {
          const t0 = s / length, t1 = Math.min(s + 4, length) / length;
          g.globalAlpha = alpha * Math.sin(Math.PI * (t0 + t1) * 0.5);
          g.beginPath(), g.moveTo(x0 + s, cy + rise * Math.sin(phase + t0 * waves * 6.283)), g.lineTo(x0 + t1 * length, cy + rise * Math.sin(phase + t1 * waves * 6.283)), g.stroke();
        }
      }, p.band);
      if (dark || r() > CREST * p.amount) continue;
      // Its crests, where sin is −1, in the bright middle of the streak.
      for (let t = (((-Math.PI / 2 - phase) % 6.283) + 6.283) % 6.283 / (waves * 6.283); t < 0.8; t += 1 / waves) if (t > 0.2) glints.push([x + t * length, y - rise, 2 + r() * 5, (0.3 + r() * 0.35) * fade]);
    }
    // A glint: a bright core in a soft halo, so it reads as light on the water, not as a speck on it.
    (g.strokeStyle = p.light), (g.lineCap = "round");
    for (const [x, y, length, alpha] of glints) {
      wrapped(w, h, x, y, length / 2 + 2, (cx, cy) => {
        for (const [width, strength] of GLINT) (g.globalAlpha = alpha * strength), (g.lineWidth = width), g.beginPath(), g.moveTo(cx - length / 2, cy), g.lineTo(cx + length / 2, cy), g.stroke();
      }, p.band);
    }
  },
};

/** A texture's grain painted over `w` by `h`. @param {CanvasRenderingContext2D} g @param {Texture} texture @param {number} w @param {number} h @param {number} near @param {Band} [band] */
const grained = (g, texture, w, h, near, band) => (TILES[texture.kind](g, w, h, { ...texture, near, band, r: random(texture.seed) }), (g.globalAlpha = 1));

/** A texture's tile, made once for each closeness and pixel density. Its pixels to the ground's px are `a` and `d`: whole canvas pixels, so it repeats without a seam. */
/** @type {WeakMap<Texture, Map<string, { pattern: CanvasPattern | null, a: number, d: number }>>} */
const patterns = new WeakMap();

/** @param {Texture} texture @param {number} density canvas pixels to one px of the ground @param {number} near */
function patternOf(texture, density, near) {
  let looks = patterns.get(texture);
  if (!looks) patterns.set(texture, (looks = new Map()));
  let made = looks.get(`${density} ${near}`);
  if (!made) {
    const [w, h] = SIZE[texture.kind], g = sheet(Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density))), tile = g.canvas;
    g.scale(tile.width / w, tile.height / h);
    (g.fillStyle = texture.color), g.fillRect(0, 0, w, h), grained(g, texture, w, h, near);
    looks.set(`${density} ${near}`, (made = { pattern: g.createPattern(tile, "repeat"), a: w / tile.width, d: h / tile.height }));
  }
  return made;
}

/**
 * The chart's tiles made ahead, one a task, while the page waits for its data, so its first frame has none to make.
 * @param {number} dpr the chart's canvas pixels to a CSS pixel @param {number} [near]
 */
export function prepare(dpr, near = 1) {
  const left = [...TEXTURES, OVER_TEXTURE];
  const next = () => {
    const texture = left.shift();
    if (texture) patternOf(texture, dpr * near, near), setTimeout(next);
  };
  setTimeout(next);
}

/** @param {number} w @param {number} h @param {boolean} [written] its pixels set from script, so kept in memory, not on the GPU */
function sheet(w, h, written = false) {
  const canvas = document.createElement("canvas");
  (canvas.width = w), (canvas.height = h);
  return /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { willReadFrequently: written }));
}

/** The grain's pixels, grown to the largest asked for and kept, clear between layers. @type {ImageData | null} */
let dotPixels = null;
/** @param {number} w @param {number} h */
function dotsFor(w, h) {
  if (!dotPixels || dotPixels.width < w || dotPixels.height < h) dotPixels = new ImageData(Math.max(w, dotPixels?.width ?? 0), Math.max(h, dotPixels?.height ?? 0));
  return dotPixels;
}
/** A colour's three channels. @param {string} hex */
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** And as CSS writes them, for a colour with an alpha. @param {string} hex */
const rgb = (hex) => rgbOf(hex).join(" ");

/** @param {number} n @param {number} m */
const mod = (n, m) => n - Math.floor(n / m) * m;

/* The marks hung under a layer's upper edge. */

/**
 * `at`: px under the edge (over it, below zero). With nothing more, a line all along the edge: in the rock only a
 * floor's own edge is one, so a line there always means an edge. `soft`: px of the edge averaged each side, twice, so
 * the mark runs smoother than it and a step in it becomes a slow bend. `wave`: [height, length] of a ripple along a
 * line. `room`: how thick the layer must be for a line to show at a place, the depth of its near side unless said.
 * `thins`: the line fainter and finer where its layer is thin, by the steps in THINS: thin layers one under another
 * then read by their tones, where lines as heavy as the layers between them would read as stripes.
 *
 * `strewn`: [every, apart, share], for things lying apart in place of a line: one to each `every` px along and `apart`
 * px down from `at` to `upto`, anywhere in that room, in `share` of the rooms (all, unless said), at places fixed in
 * the data and each only where the layer is thick enough to hold it. What's strewn is one of
 *   `stroke`: [along, down], a short stroke that far along the fold and down from it, half to one and a half times
 *            as long;
 *   `lens`:   [long, high, size], a loose lens of small shells, most near its middle; `alpha` is then how full.
 *
 * `shade`: [grow, steps], the layer darker with depth: all of it under `at` a little darker, and again under each depth
 * `grow` times the one before. A step is the least a screen shows, so no line.
 *
 * `closer`: drawn only from that `near` on. Light strokes on a dark stone read as its grain from near, as lint or rain
 * from afar.
 * @typedef {{ at: number, alpha: number, width?: number, light?: boolean, thins?: boolean, soft?: number, wave?: [number, number], room?: number, seed?: number, upto?: number, strewn?: [number, number, number?], stroke?: [number, number], lens?: [number, number, number?], shade?: [number, number], closer?: number }} Mark
 */
/** @typedef {{ tile: [TileKind, number, number?], marks?: Mark[] }} Layer */

const pair = (/** @type {number} */ a, /** @type {number} */ b) => /** @type {[number, number]} */ ([a, b]);
const triple = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => /** @type {[number, number, number]} */ ([a, b, c]);

/**
 * Beds one under another from `from` px to `upto`, each `gap(at)` further, each made by `make(at)`.
 * @param {number} from @param {number} upto @param {(at: number) => number} gap @param {(at: number) => Mark} make
 */
function beds(from, upto, gap, make) {
  const made = /** @type {Mark[]} */ ([]);
  for (let at = from; at < upto; at += gap(at)) made.push(make(at));
  return made;
}

const INKS = { water: { ink: "#021019", light: "#d8f4f7" }, sand: { ink: "#1e1206", light: "#fbe8bb" }, rock: { ink: "#000000", light: "#dfe3e6" } };
const inksOf = (/** @type {number} */ k) => INKS[k < WATER ? "water" : k < WATER + SAND ? "sand" : "rock"];
/** Light catching a layer's upper edge, where the layer is more than a sliver: a bundle of thin layers is told by tone alone. @param {number} alpha */
const lit = (alpha, width = 1) => ({ at: width / 2, alpha, width, light: true, room: 5 });
/**
 * A floor's upper edge, the same for each of the seven and the only line in the rock that runs on: shade under the
 * floor above and light on this one's lip, however thin the floor.
 * @type {Mark[]}
 */
const EDGE = [{ at: -0.1, alpha: 0.62, width: 1, thins: true }, { at: 0.9, alpha: 0.14, width: 0.8, light: true }];
/** How strong a line that thins is: [the layer at least this many of the line's widths thick, the part of its strength kept]. @type {[number, number][]} */
const THINS = [[8, 1], [5, 0.7], [2.5, 0.42], [0, 0.2]];
/** A line that doesn't thin: whole wherever it shows. @type {[number, number][]} */
const WHOLE = [[0, 1]];
/** The last floor's rock darker with depth, down to its own colour. @type {Mark} */
const SHADE = { at: 5, alpha: 0.03, soft: 12, shade: [1.5, 13] };

/**
 * Each layer the material itself, lit from the upper left. The water has only the sun on it, a little fainter than
 * on the open water. Sand from fine to coarse to clay. Seven rocks told apart by tone, then by the kind of mark: blocky limestone, shale in fine leaves,
 * sandstone with slanting beds, a conglomerate of stones, slate split on the slant, a dark stone with crystals and
 * short veinlets, and one body of black shale, darker with depth, with loose lenses of small shells.
 * @returns {Layer[]}
 */
function stone() {
  const r = random(11);
  /** Short strokes strewn from 3 px under the edge on. @param {number} every @param {number} apart @param {[number, number]} stroke @param {number} alpha @param {Partial<Mark>} [more] @returns {Mark} */
  const strokes = (every, apart, stroke, alpha, more) => ({ at: 3, upto: 320, alpha, width: 0.7, soft: 5, strewn: pair(every, apart), stroke, ...more });
  return [
      // Water: the open water's streaks and glints, a little fainter, as much in each layer: its tone alone tells one
      // layer from the next, and the one surface reads as one material.
      ...Array.from({ length: WATER }, () => ({ tile: /** @type {[TileKind, number]} */ (["current", 0.8]) })),
      // Sand.
      { tile: ["speckle", 0.9, 0.7], marks: [lit(0.3), ...beds(4, 160, () => 3.5 + r() * 3, (at) => ({ at, alpha: 0.1 + r() * 0.08, width: 0.6, soft: 2, wave: pair(0.8, 26) }))] },
      { tile: ["speckle", 1.1, 1.25], marks: [lit(0.22), ...beds(9, 200, () => 9 + r() * 9, (at) => ({ at, alpha: 0.13, width: 0.7, soft: 3 }))] },
      { tile: ["pebbles", 1.5, 0.55], marks: [lit(0.2)] },
      { tile: ["grain", 1.2], marks: [lit(0.18), ...beds(2.5, 220, () => 2.2 + r() * r() * 5, (at) => ({ at, alpha: 0.12 + r() * 0.16, width: 0.6, light: r() < 0.25, soft: 1.5 }))] },
      { tile: ["pebbles", 0.7, 1.15], marks: [lit(0.16), ...beds(14, 240, () => 16 + r() * 14, (at) => ({ at, alpha: 0.2, width: 0.8, soft: 4 }))] },
      // Rock. A sugary pale stone that reads by its grey: a few strokes only, short and faint.
      { tile: ["speckle", 1.5, 0.36], marks: [...EDGE, strokes(110, 12, [12, 0], 0.2, { seed: 1 }), strokes(90, 14, [0.8, 5], 0.2, { seed: 2 })] },
      // Leaves: many, fine and short.
      { tile: ["grain", 0.7], marks: [...EDGE, strokes(15, 2.4, [9, 0], 0.24, { width: 0.6, seed: 4 }), strokes(34, 3.2, [8, 0], 0.18, { width: 0.6, light: true, seed: 5 })] },
      // Slanting beds, down to the right.
      { tile: ["speckle", 0.8, 0.8], marks: [...EDGE, strokes(13, 5, [13, 5.5], 0.24, { seed: 6 }), strokes(40, 8, [12, 5], 0.16, { light: true, seed: 7 })] },
      { tile: ["pebbles", 1.15, 1], marks: EDGE },
      // Split on the slant, up to the right: the tile's own lines.
      { tile: ["cleavage", 1, 1], marks: EDGE },
      // Crystals in a dark stone, and a few short veinlets: few and faint, since light strokes strewn on a dark stone
      // read as lint on it from near.
      { tile: ["crystals", 1, 1], marks: [...EDGE, strokes(150, 34, [5, 13], 0.17, { light: true, seed: 8 }), strokes(240, 46, [-8, 10], 0.12, { light: true, seed: 9 })] },
      // One body: fine grain, darker with depth, short strokes along the fold, small shells in loose lenses and a few
      // alone.
      { tile: ["grain", 1, 0.8], marks: [...EDGE, SHADE,
        strokes(60, 13, [14, 0], 0.08, { at: 6, upto: 200, light: true, soft: 10, seed: 23, closer: 1.5 }), strokes(76, 17, [15, 0], 0.2, { at: 6, upto: 900, soft: 10, seed: 24 }), strokes(80, 22, [13, 0], 0.05, { at: 200, upto: 900, light: true, soft: 10, seed: 25, closer: 1.5 }),
        { at: 20, upto: 620, alpha: 0.8, soft: 16, strewn: triple(170, 50, 0.3), lens: pair(80, 9), seed: 27 },
        { at: 12, upto: 620, alpha: 1, soft: 16, strewn: triple(120, 44, 0.3), lens: pair(1, 1), seed: 28 }] },
  ];
}

const LAYERS = stone();
/** A colour `by` times as light. @param {string} hex @param {number} by */
const lifted = (hex, by) => "#" + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by)).toString(16).padStart(2, "0")).join("");
/**
 * One texture a layer, so its tile is made once. A layer that is darker with depth is filled as light as its top, by
 * as much as its shade takes away again.
 * @type {Texture[]}
 */
const TEXTURES = LAYERS.map(({ tile, marks = [] }, k) => {
  const shade = marks.find((m) => m.shade);
  return { kind: tile[0], amount: tile[1], size: tile[2] ?? 1, color: shade?.shade ? lifted(COLORS[k], (1 - shade.alpha) ** -shade.shade[1]) : COLORS[k], ...inksOf(k), seed: 7 + k * 13 };
});
/** @type {Texture} */
const OVER_TEXTURE = { kind: "current", amount: 1, size: 1, color: OPEN, ...INKS.water, seed: 3 };

/** A mark `by` times the size, and half as strong. @param {Mark} m @param {number} by @returns {Mark} */
const finer = (m, by) => ({ ...m, at: m.at * by, upto: m.upto && m.upto * by, alpha: m.lens ? m.alpha : m.alpha * 0.5, width: (m.width ?? 0.8) * by, soft: m.soft && m.soft * by, room: m.room && m.room * by, wave: m.wave && pair(m.wave[0] * by, m.wave[1] * by), strewn: m.strewn && triple(m.strewn[0] * by, m.strewn[1] * by, m.strewn[2] ?? 1), stroke: m.stroke && pair(m.stroke[0] * by, m.stroke[1] * by), lens: m.lens && triple(m.lens[0] * by, m.lens[1] * by, by) });
/** Each layer's marks as seen from each closeness, made once. @type {Map<number, Mark[][]>} */
const seen = new Map();
/**
 * The layers' marks from `near`. They grow as they're seen, a hairline by less than the rest (its first px by the
 * root); and from near enough the same marks show again between them, as fine as on the chart of every year and
 * fainter: stone seen closer is richer, not only larger. (Not its shade: a layer is as dark once.)
 * @param {number} near
 */
function marksFrom(near) {
  let made = seen.get(near);
  if (!made) seen.set(near, (made = LAYERS.map(({ marks: all = [] }) => all.filter((m) => !((m.closer ?? 0) > near))).map((marks) => (near === 1 ? marks : [...(near >= 1.5 ? marks.filter((m) => !m.shade).map((m) => finer(m, 1 / near)) : []), ...marks.map((m) => ({ ...m, width: (m.width ?? 0.8) - Math.min(m.width ?? 0.8, 1) * (1 - 1 / Math.sqrt(near)) }))]))));
  return made;
}

/* What lies in a lens of shells. */

/**
 * Each painted solid in a box from −1 to 1, as what stands out of the stone. `px` is one pixel there: under about 20
 * pixels across each is only its sign.
 * @type {Record<string, (g: CanvasRenderingContext2D, px: number) => void>}
 */
const SHELLS = {
  // A shell cut edgewise, as most of them lie: a thin bow, hollow side down.
  bow(g, px) {
    (g.lineWidth = Math.max(1.2 * px, 0.14)), g.beginPath(), g.arc(0, 1.05, 1.4, -2.36, -0.78), g.stroke();
  },
  // And one the other way up.
  cup(g, px) {
    (g.lineWidth = Math.max(1.2 * px, 0.14)), g.beginPath(), g.arc(0, -1.05, 1.4, 0.78, 2.36), g.stroke();
  },
  // A shell coiled flat, each whorl twice the one inside it. Small, the coil alone; larger, its mouth broken off and
  // its seam, its ribs and its hollow cut into it.
  coil(g, px) {
    const turns = 2.6, end = turns * 6.283, radius = (/** @type {number} */ t) => 2.05 ** (t / 6.283 - turns);
    if (px > 0.1) {
      (g.lineWidth = Math.max(1.3 * px, 0.24)), g.beginPath();
      for (let t = end - 1.7 * 6.283; t <= end; t += 0.2) g.lineTo(Math.cos(t) * radius(t) * 0.86, Math.sin(t) * radius(t) * 0.86);
      return g.stroke();
    }
    g.beginPath();
    for (let t = end - 6.283; t <= end - 0.56; t += 0.08) g.lineTo(Math.cos(t) * radius(t), Math.sin(t) * radius(t));
    // (The break: across the last whorl from its outside in, slanting on toward the mouth, with one notch. Each [how
    // far on, how far out].)
    for (const [on, out] of [[0.04, 0.8], [0.2, 0.62], [0.13, 0.5], [0.34, 0.24], [0.5, 0]]) {
      const t = end - 0.56 + on, inner = radius(t - 6.283), at = inner + (radius(t) - inner) * out;
      g.lineTo(Math.cos(t) * at, Math.sin(t) * at);
    }
    g.fill();
    g.globalCompositeOperation = "destination-out";
    (g.lineWidth = Math.max(1.3 * px, 0.035)), g.beginPath();
    for (let t = 0; t <= end - 6.2; t += 0.08) g.lineTo(Math.cos(t) * radius(t), Math.sin(t) * radius(t));
    g.stroke();
    (g.lineWidth = Math.max(1.1 * px, 0.03)), g.beginPath();
    for (let t = end - 1.75 * 6.283; t < end - 0.12; t += Math.max(0.17, 6 * px) * (1.25 - (0.25 * t) / end)) {
      const outer = radius(t) * 1.02, inner = radius(t - 6.283) * 1.12, middle = (outer + inner) / 2;
      g.moveTo(Math.cos(t) * inner, Math.sin(t) * inner), g.quadraticCurveTo(Math.cos(t - 0.11) * middle, Math.sin(t - 0.11) * middle, Math.cos(t + 0.05) * outer, Math.sin(t + 0.05) * outer);
    }
    g.stroke();
    g.beginPath(), g.arc(0, 0, radius(0) * 0.85, 0, 6.283), g.fill();
  },
  // A shell seen flat: a fan, ribbed from its hinge.
  fan(g, px) {
    g.beginPath(), g.moveTo(-0.2, 0.62), g.quadraticCurveTo(-1.12, 0.3, -0.74, -0.4), g.quadraticCurveTo(0, -1.08, 0.74, -0.4), g.quadraticCurveTo(1.12, 0.3, 0.2, 0.62), g.closePath(), g.fill();
    g.globalCompositeOperation = "destination-out";
    (g.lineWidth = Math.max(1.1 * px, 0.05)), g.beginPath();
    for (let a = -0.9; a <= 0.91; a += Math.max(0.3, 5 * px)) g.moveTo(Math.sin(a) * 0.06, 0.6), g.lineTo(Math.sin(a) * 0.9, 0.56 - Math.cos(a * 0.8) * 1.4);
    g.stroke();
  },
  // A small bone: a shaft between two knobs.
  bone(g, px) {
    (g.lineWidth = Math.max(1.4 * px, 0.2)), g.beginPath(), g.moveTo(-0.72, 0), g.lineTo(0.72, 0), g.stroke();
    g.beginPath();
    for (const x of [-0.76, 0.76]) for (const y of [-0.13, 0.13]) g.moveTo(x, y), g.arc(x, y, 0.17, 0, 6.283);
    g.fill();
  },
  // The guard of a belemnite: a slender bullet.
  guard(g) {
    g.beginPath(), g.moveTo(-1, 0), g.quadraticCurveTo(-0.5, -0.17, 0.2, -0.17), g.lineTo(0.95, -0.14), g.lineTo(0.95, 0.14), g.lineTo(0.2, 0.17), g.quadraticCurveTo(-0.5, 0.17, -1, 0), g.fill();
  },
};
/** Which of them, by a number in 0…1: most are shells cut edgewise, few a coil. */
const KINDS = /** @type {[number, string][]} */ ([[0.5, "bow"], [0.78, "cup"], [0.86, "fan"], [0.9, "coil"], [0.95, "bone"], [1, "guard"]]);

/** Their pictures, made once each. @type {Map<string, HTMLCanvasElement>} */
const pictures = new Map();

/**
 * One's picture, `size` px across, in relief and in the stone's own tone: no outline, its body hardly paler than the
 * stone, light along the edges that face the upper left and shade along those that face away.
 * @param {string} kind @param {number} size px of the ground @param {number} cut 1: a piece broken off it; 2: its upper half gone, cut by the bed above
 * @param {number} dpr canvas pixels to one px of the ground @param {number} near
 */
function pictureOf(kind, size, cut, dpr, near) {
  const key = `${kind} ${size} ${cut} ${dpr} ${near}`;
  let made = pictures.get(key);
  if (made) return made;
  const side = Math.ceil((size + 4) * dpr), half = size / 2, solid = sheet(side, side), part = sheet(side, side), g = sheet(side, side);
  pictures.set(key, (made = g.canvas));
  solid.scale(dpr, dpr), solid.translate(half + 2, half + 2), solid.scale(half, half);
  (solid.lineCap = "round"), (solid.lineJoin = "round"), (solid.fillStyle = solid.strokeStyle = "#fff");
  SHELLS[kind](solid, 1 / (half * near));
  if (cut) {
    (solid.globalCompositeOperation = "destination-out"), solid.beginPath();
    if (cut === 2) solid.rect(-1.5, -1.5, 3, 1.45);
    else solid.moveTo(0.15, -1.2), solid.lineTo(1.2, -1.2), solid.lineTo(1.2, 1.2), solid.lineTo(0.5, 1.2), solid.lineTo(0.3, 0.2), solid.lineTo(0.55, -0.3);
    solid.fill();
  }
  /** The solid moved `shift` px, less the solid itself (an edge) or whole, in one ink. @param {string} ink @param {number} shift @param {number} alpha */
  const lay = (ink, shift, alpha, whole = false) => {
    (part.globalCompositeOperation = "source-over"), part.clearRect(0, 0, side, side), part.drawImage(solid.canvas, (shift * dpr) / Math.sqrt(near), (shift * dpr) / Math.sqrt(near));
    if (!whole) (part.globalCompositeOperation = "destination-out"), part.drawImage(solid.canvas, 0, 0);
    (part.globalCompositeOperation = "source-in"), (part.fillStyle = ink), part.fillRect(0, 0, side, side);
    (g.globalAlpha = alpha), g.drawImage(part.canvas, 0, 0);
  };
  lay(INKS.rock.light, 0, 0.07, true), lay(INKS.rock.ink, 0.7, 0.5), lay(INKS.rock.light, -0.7, 0.26);
  return made;
}

/* The ground. */

/** The most a line is smoothed, px each side, each of two times: the edges are read twice this far past what's drawn. */
const REACH = 80;
/** How far under the picture's foot the last layer's marks are still drawn, px, so none stops short of it. */
const PAST = 48;
/** How far a layer is filled under the next one's edge, px, so no seam shows between the two. */
const LAP = 2;

/**
 * What a picture shows of the ground: see the top of this file.
 * @typedef {{ spacing: number, x: (i: number) => number, index: (x: number) => number }} Time
 * @typedef {{ y: (level: number) => number, height: number, dpr: number, time?: Time, width?: number, x0?: number, x1?: number, near?: number, still?: boolean, lying?: boolean }} View
 * @typedef {{ time: Time, y: (level: number) => number, height: number, x0: number, x1: number, dpr: number, near: number, still: boolean }} Seen the same in the ground's own px, upright
 */

export class Ground {
  /**
   * @param {(ArrayLike<number> | number)[]} [levels] each layer's upper edge, the highest first: place by place, or one number for level ground.
   * @param {number} [top] the layer the first of them is the upper edge of: 0, the highest water.
   */
  constructor(levels = [], top = 0) {
    this.top = top;
    this.matrix = new DOMMatrix();
    // (What's read of the edges at each draw, grown and never made again: where, how high each edge is there, and how
    // thick the layer being marked.)
    this.xs = new Float32Array(0);
    /** @type {Float32Array[]} */
    this.ys = [];
    this.thick = new Float32Array(0);
    this.thickest = 0;
    // (A still picture's band for the layer being filled, and its two columns before widening.)
    this.lo = new Float32Array(0);
    this.hi = new Float32Array(0);
    this.upperMost = new Float32Array(0);
    this.lowerMost = new Float32Array(0);
    this.from = 0;
    this.upto = 0;
    this.sums = new Float64Array(0);
    this.once = new Float32Array(0);
    /** The edges smoothed in this draw, by layer and reach, and the arrays they're kept in. @type {Map<number, Float32Array>} */
    this.softs = new Map();
    /** @type {Float32Array[]} */
    this.pool = [];
    this.count = 0;
    this.gap = 1;
    this.origin = 0;
    this.at = 0;
    this.height = 0;
    this.near = 1;
    this.level = false;
    /** @type {ArrayLike<number>[]} */
    this.levels = [];
    this.first = 0;
    this.set(levels);
  }

  /** Another ground under the same picture. @param {(ArrayLike<number> | number)[]} levels */
  set(levels) {
    this.levels = levels.map((level) => (typeof level === "number" ? [level] : level));
    if (levels.length) this.first = Array.prototype.findIndex.call(this.levels[levels.length - 1], (/** @type {number} */ v) => v === v);
  }

  /**
   * Reads the edges over [x0, x1] and twice REACH past: zoomed out, each pixel column's last place, as the chart's
   * bands are drawn; closer, each place. Level after the last place, at the same pace, so a line smoothed there bends as
   * softly as anywhere.
   * @param {Seen} view
   */
  #read({ time, y, height, x0, x1, near }) {
    const levels = this.levels, last = levels[0].length - 1, first = this.first, a = x0 - 2 * REACH, b = x1 + 2 * REACH, each = time.spacing >= 1, gap = each ? time.spacing : 1;
    const room = Math.ceil((b - a) / gap) + 4;
    if (this.xs.length < room || this.ys.length !== levels.length) (this.xs = new Float32Array(room * 2)), (this.thick = new Float32Array(room * 2)), (this.once = new Float32Array(room * 2)), (this.ys = levels.map(() => new Float32Array(room * 2))), (this.sums = new Float64Array(room * 2 + 1)), (this.pool = []);
    // (The scale's own line, read off two of its points.)
    const at = y(0), per = at - y(1), xs = this.xs, ys = this.ys;
    let count = 0, was = -1;
    const put = (/** @type {number} */ i, /** @type {number} */ x) => {
      xs[count] = x;
      for (let k = 0; k < levels.length; k++) ys[k][count] = at - per * levels[k][i];
      count++;
    };
    if (each) for (let i = Math.max(first, Math.floor(time.index(a))), to = Math.min(last, Math.ceil(time.index(b))); i <= to; i++) put(i, time.x(i));
    else for (let column = Math.floor(a); column <= b; column++) {
      const i = Math.min(last, Math.ceil(time.index(column + 1) - 1e-9) - 1);
      if (i >= first && i !== was) put((was = i), time.x(i));
    }
    if (count) for (let x = Math.max(xs[count - 1], a - gap) + gap; x < b + gap; x += gap) put(last, x);
    (this.count = count), (this.gap = gap), (this.origin = time.x(0)), (this.at = at), (this.height = height), (this.near = near), (this.level = last === 0), this.softs.clear();
    // (What's drawn of them: the places in view and one past each side.)
    (this.from = 0), (this.upto = count - 1);
    while (this.from < count - 2 && xs[this.from + 1] < x0) this.from++;
    while (this.upto > 1 && xs[this.upto - 1] > x1) this.upto--;
  }

  /** The place read at or before `x`, never the last. @param {number} x */
  #place(x) {
    const xs = this.xs, end = this.count - 2;
    let j = Math.max(0, Math.min(end, Math.floor((x - xs[0]) / this.gap)));
    while (j > 0 && xs[j] > x) j--;
    while (j < end && xs[j + 1] < x) j++;
    return j;
  }

  /**
   * Edge `k` at each place read, averaged over `soft` px each side and then again: once leaves a step as a straight
   * ramp between two corners, twice as a bend. Made once a draw for each softness, to the nearest eighth.
   * @param {number} k @param {number} soft
   */
  #soft(k, soft) {
    let reach = Math.max(1, Math.round(Math.min(soft, REACH) / this.gap));
    if (reach > 8) reach -= reach % (1 << (Math.floor(Math.log2(reach)) - 2));
    const key = k * 1024 + reach, count = this.count, sums = this.sums;
    let made = this.softs.get(key);
    if (made) return made;
    this.softs.set(key, (made = this.pool[this.softs.size] ??= new Float32Array(this.xs.length)));
    for (const [from, to] of [[this.ys[k], this.once], [this.once, made]]) {
      for (let j = 0; j < count; j++) sums[j + 1] = sums[j] + from[j];
      for (let j = 0; j < count; j++) {
        const a = j - reach < 0 ? 0 : j - reach, b = j + reach >= count ? count - 1 : j + reach;
        to[j] = (sums[b + 1] - sums[a]) / (b + 1 - a);
      }
    }
    return made;
  }

  /**
   * Where layer `k`'s clip lies, from (`left`, `top`): its upper edge to just under the next one's, read segment by
   * segment from the places in view, then a column and a px wider each way.
   * @param {number} k @param {number} left @param {number} top @returns {Band}
   */
  #band(k, left, top) {
    const xs = this.xs, upper = this.ys[k], lower = this.ys[k + 1], from = this.from, upto = this.upto, start = Math.floor(xs[from] - left) - 2, n = Math.ceil(xs[upto] - left) + 3 - start;
    if (this.lo.length < n) (this.lo = new Float32Array(n * 2)), (this.hi = new Float32Array(n * 2)), (this.upperMost = new Float32Array(n * 2)), (this.lowerMost = new Float32Array(n * 2));
    const lo = this.upperMost.fill(Infinity, 0, n), hi = this.lowerMost.fill(-Infinity, 0, n);
    for (let j = from; j < upto; j++) {
      const up = Math.min(upper[j], upper[j + 1]) - top, down = (lower ? Math.max(lower[j], lower[j + 1]) + LAP : this.height + 1) - top;
      for (let c = Math.floor(xs[j] - left) - start, end = Math.floor(xs[j + 1] - left) - start; c <= end; c++) (lo[c] = Math.min(lo[c], up)), (hi[c] = Math.max(hi[c], down));
    }
    for (let c = 0; c < n; c++) (this.lo[c] = Math.min(lo[Math.max(0, c - 1)], lo[c], lo[Math.min(n - 1, c + 1)]) - 1), (this.hi[c] = Math.max(hi[Math.max(0, c - 1)], hi[c], hi[Math.min(n - 1, c + 1)]) + 1);
    return { start, lo: this.lo.subarray(0, n), hi: this.hi.subarray(0, n) };
  }

  /** How thick layer `k` is at each place read, down to the next edge or past the foot. @param {number} k */
  #room(k) {
    const upper = this.ys[k], lower = this.ys[k + 1], thick = this.thick;
    let most = 0;
    for (let j = 0; j < this.count; j++) {
      const here = (lower ? lower[j] : this.height + PAST) - upper[j];
      thick[j] = here;
      if (here > most) most = here;
    }
    this.thickest = most;
  }

  /**
   * One layer's marks, each following its upper edge and drawn only where the layer is thick enough to show it: what
   * the next layer would cover is never drawn.
   * @param {CanvasRenderingContext2D} g @param {number} k @param {Mark[]} marks @param {{ ink: string, light: string }} inks @param {number} dpr
   */
  #marks(g, k, marks, inks, dpr) {
    const xs = this.xs, ys = this.ys[k], thick = this.thick, origin = this.origin, gap = this.gap, from = this.from, upto = this.upto, left = xs[from], right = xs[upto], fine = gap < 1.5 ? 3 : 1, upright = g.getTransform();
    for (const mark of marks) {
      const { at, soft = 0, wave, strewn, stroke, lens, shade, seed = 0 } = mark, room = mark.room ?? Math.abs(at) - (mark.width ?? 0.8) / 2;
      if (room >= this.thickest) continue;
      // (A line smoothed over many places needs few of them: the same ones whatever part is drawn, so a strip drawn
      // later meets what's beside it.)
      const smooth = soft > 0.5 ? this.#soft(k, soft) : ys, step = this.level ? 1 : Math.max(fine, Math.min(16, Math.floor(Math.min(soft, wave ? wave[1] / 8 : Infinity) / gap)));
      const turn = wave ? 6.283 / wave[1] : 0, high = wave ? wave[0] : 0;
      // (Level ground has no bend of its own for its marks to follow: they sway a little, more the deeper under the edge.)
      const sway = (/** @type {number} */ x, /** @type {number} */ depth) => Math.min(Math.abs(depth) * 0.2, 2.5) * (Math.sin((x - origin) / 57 + k * 1.3 + depth * 0.021) + 0.5 * Math.sin((x - origin) / 23 + depth * 0.012));
      /** How high the mark is `depth` px under the edge at place `j`. */
      const y = (/** @type {number} */ j, /** @type {number} */ depth) => smooth[j] + depth + (high ? high * Math.sin((xs[j] - origin) * turn + depth * 1.7) : 0) + (this.level ? sway(xs[j], depth) : 0);
      /** And anywhere between two places. */
      const under = (/** @type {number} */ x, /** @type {number} */ depth) => {
        const j = this.#place(x), a = y(j, depth);
        return a + (y(j + 1, depth) - a) * Math.max(0, Math.min(1, (x - xs[j]) / (xs[j + 1] - xs[j] || 1)));
      };
      (g.globalAlpha = mark.alpha), (g.strokeStyle = g.fillStyle = mark.light ? inks.light : inks.ink), (g.lineWidth = mark.width ?? 0.8);
      if (shade) {
        const foot = this.height + PAST;
        for (let n = 0, depth = at; n < shade[1] && depth < this.thickest; n++, depth *= shade[0]) {
          g.beginPath(), g.moveTo(right, foot), g.lineTo(left, foot);
          for (let j = Math.max(0, from - mod(Math.round((xs[from] - origin) / gap), step)); ; j += step) {
            g.lineTo(xs[Math.min(j, upto)], y(Math.min(j, upto), depth));
            if (j >= upto) break;
          }
          g.fill();
        }
      } else if (strewn) {
        const [every, apart, share = 1] = strewn, reach = stroke ? Math.abs(stroke[0]) * 1.5 : lens ? lens[0] * 0.7 : 0, rows = mark.upto ? Math.ceil((Math.min(mark.upto, this.thickest) - at) / apart) : 1;
        /** Each of them in view: its own number, where it is along and how deep. */
        const each = (/** @type {(id: number, x: number, depth: number) => void} */ draw) => {
          for (let s = Math.floor((left - reach - origin) / every) - 1, last = Math.ceil((right + reach - origin) / every); s <= last; s++) {
            for (let n = 0; n < rows; n++) {
              const id = s * 8191 + n, x = origin + (s + hash(id, seed)) * every;
              if (x >= left - reach && x <= right + reach && (share === 1 || hash(id, seed + 1) < share)) draw(id, x, at + (n + hash(id, seed + 2)) * apart);
            }
          }
        };
        if (stroke) {
          const [along, down] = stroke;
          g.beginPath();
          each((id, x, depth) => {
            const size = 0.5 + hash(id, seed + 3), dx = along * size, dy = down * size, n = Math.max(1, Math.round(Math.hypot(dx, dy) / 14));
            if (depth + Math.max(dy, 0) >= thick[this.#place(x)]) return;
            g.moveTo(x, under(x, depth));
            for (let i = 1; i <= n; i++) g.lineTo(x + (dx * i) / n, under(x + (dx * i) / n, depth + (dy * i) / n));
          });
          g.stroke();
        } else if (lens) {
          const scale = lens[2] ?? 1;
          // (Fainter from afar, where each is a few px: found on a second look.)
          g.globalAlpha = Math.min(1, 0.45 + 0.25 * this.near);
          each((id, x, depth) => {
            const grown = 0.4 + hash(id, seed + 3) ** 2, long = lens[0] * grown, tall = lens[1] * grown * (0.7 + 0.6 * hash(id, seed + 4));
            for (let i = 0, n = Math.max(1, Math.round((long * tall * mark.alpha) / (18 * scale * scale))); i < n; i++) {
              // (Most near the middle, and the lens thins out to both ends.)
              const one = id * 977 + i, t = (hash(one, seed + 5) + hash(one, seed + 6)) / 2, cx = x + (t - 0.5) * long, deep = depth + (hash(one, seed + 7) - 0.5) * tall * (1 - (2 * t - 1) ** 2);
              if (cx < left - 12 * scale || cx > right + 12 * scale || deep < 4 * scale || deep + 5 * scale >= thick[this.#place(cx)]) continue;
              // (Most are a few px; the largest as the larger pebbles above.)
              const which = hash(one, seed + 8), kind = /** @type {[number, string]} */ (KINDS.find(([upTo]) => which <= upTo))[1], big = hash(one, seed + 9), size = (kind === "bow" || kind === "cup" ? 2 + Math.floor(big * big * 4) : 4 + Math.floor(big * big * big * 5)) * scale;
              const whole = hash(one, seed + 10), picture = pictureOf(kind, size, whole < 0.35 ? 2 : whole < 0.55 ? 1 : 0, dpr, this.near), side = picture.width / dpr;
              g.translate(cx, under(cx, deep)), g.rotate(Math.atan2(under(cx + 3 * scale, deep) - under(cx - 3 * scale, deep), 6 * scale) + (hash(one, seed + 11) - 0.5) * 0.7), g.drawImage(picture, -side / 2, -side / 2, side, side), g.setTransform(upright);
            }
          });
        }
      } else {
        // (A stretch for each strength, since a path has one. Each runs on to the first place of the next, so the line has no gap.)
        const width = mark.width ?? 0.8, steps = mark.thins ? THINS : WHOLE;
        for (let s = 0, most = Infinity; s < steps.length; most = steps[s++][0] * width) {
          const least = steps[s][0] * width, kept = steps[s][1];
          if (least >= this.thickest) continue;
          (g.globalAlpha = mark.alpha * kept), (g.lineWidth = width * (0.5 + 0.5 * kept)), g.beginPath();
          for (let j = Math.max(0, from - mod(Math.round((xs[from] - origin) / gap), step)), pen = false; ; j += step) {
            const here = Math.min(j, upto), shows = room < thick[here], mine = shows && thick[here] >= least && thick[here] < most;
            if (pen && shows) g.lineTo(xs[here], y(here, at));
            else if (mine) g.moveTo(xs[here], y(here, at));
            pen = mine;
            if (j >= upto) break;
          }
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  }

  /**
   * The open water down to `foot`: the water's colour, with the sun on it.
   * @param {CanvasRenderingContext2D} g @param {Seen} view @param {number} foot
   */
  #open(g, { x0, x1, dpr, near, still }, foot) {
    if (still) {
      (g.fillStyle = OPEN), g.fillRect(x0, 0, x1 - x0, foot);
      return g.save(), g.beginPath(), g.rect(x0, 0, x1 - x0, foot), g.clip(), g.translate(x0, 0), grained(g, OVER_TEXTURE, x1 - x0, foot, near), g.restore();
    }
    const { pattern, a, d } = patternOf(OVER_TEXTURE, dpr, near);
    (this.matrix.a = a), (this.matrix.d = d), (this.matrix.e = mod(this.origin, SIZE.current[0])), (this.matrix.f = 0);
    pattern?.setTransform(this.matrix);
    (g.fillStyle = pattern ?? OPEN), g.fillRect(x0, 0, x1 - x0, foot);
  }

  /**
   * @param {CanvasRenderingContext2D} g @param {View} view
   */
  draw(g, view) {
    if (!(g instanceof CanvasRenderingContext2D) || !this.levels.length) return;
    const { near = 1, dpr, still = false } = view;
    let { y, height, x0 = 0, x1 = view.width ?? 0 } = view;
    g.save();
    if (view.lying) {
      // (A quarter turn: what was the picture's top is its right side.)
      const across = x1, level = y;
      g.translate(across, 0), g.rotate(Math.PI / 2);
      (y = (at) => across - level(at)), (x0 = 0), (x1 = height), (height = across);
    }
    // (Level ground has no places of its own: one every few px, from the picture's left.)
    const left = x0, time = view.time ?? { spacing: 3 * near, x: (/** @type {number} */ i) => left + 3 * near * i, index: (/** @type {number} */ x) => (x - left) / (3 * near) };
    // (From here in the ground's own px, `near` screen px each.)
    g.scale(near, near);
    this.#ground(g, { time: { spacing: time.spacing / near, x: (i) => time.x(i) / near, index: (x) => time.index(x * near) }, y: (at) => y(at) / near, height: height / near, x0: x0 / near, x1: x1 / near, dpr: dpr * near, near, still });
    g.restore();
  }

  /** @param {CanvasRenderingContext2D} g @param {Seen} view */
  #ground(g, view) {
    this.#read(view);
    const { xs, ys, count, height } = this, { x0, x1, dpr, near, still } = view, base = this.top;
    if (count < 2) return base ? undefined : this.#open(g, view, height);
    const from = this.from, upto = this.upto;
    // (The open water only as far down as the highest edge goes in view.)
    if (!base) {
      let low = 0;
      for (let j = from, top = ys[0]; j <= upto; j++) low = Math.max(low, top[j]);
      this.#open(g, view, xs[from] <= x0 ? Math.min(height, low + 1) : height);
    }
    // (Where the ground starts in view, nothing of it left of its first place: marks strewn along an edge reach past
    // their place. draw() restores the clip.)
    if (xs[from] > x0) g.beginPath(), g.rect(xs[from], -PAST, x1 - xs[from] + REACH, height + 2 * PAST), g.clip();
    // (Bevels: a round join at every place of every line is most of the cost of stroking them.)
    (g.lineJoin = "bevel"), (g.lineCap = "butt");
    for (let i = 0; i < ys.length; i++) {
      const k = base + i, texture = TEXTURES[k], y = ys[i], lower = ys[i + 1];
      g.beginPath();
      g.moveTo(xs[from], y[from]);
      for (let j = from + 1; j <= upto; j++) g.lineTo(xs[j], y[j]);
      // (Down to just under the next edge, which then covers the lap: filled to the foot, each layer would paint the
      // whole ground under it again.)
      if (lower) for (let j = upto; j >= from; j--) g.lineTo(xs[j], lower[j] + LAP);
      else g.lineTo(xs[upto], height + 1), g.lineTo(xs[from], height + 1);
      g.closePath();
      if (still) {
        let top = height, foot = lower ? 0 : height;
        for (let j = from; j <= upto; j++) (top = Math.min(top, y[j])), lower && (foot = Math.max(foot, lower[j] + LAP));
        (top = Math.max(0, Math.floor(top))), (foot = Math.min(height, foot));
        (g.fillStyle = texture.color), g.fill();
        if (foot > top) g.save(), g.clip(), g.translate(x0, top), grained(g, texture, x1 - x0, foot - top, near, this.#band(i, x0, top)), g.restore();
      } else {
        const { pattern, a, d } = patternOf(texture, dpr, near), size = SIZE[texture.kind];
        (this.matrix.a = a), (this.matrix.d = d), (this.matrix.e = mod(this.origin, size[0])), (this.matrix.f = mod(this.at, size[1]));
        pattern?.setTransform(this.matrix);
        (g.fillStyle = pattern ?? texture.color), g.fill();
      }
      this.#room(i), this.#marks(g, i, marksFrom(near)[k], inksOf(k), dpr);
    }
  }
}
