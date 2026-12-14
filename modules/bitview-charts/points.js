// @ts-check
// An axis of points, not dates (a value or category axis), in its own module: only a page that draws one loads it.

import { TimeAxis } from "./axis.js";

/** Its steps: every nth labelled point, n from these times a power of ten. */
const EVERY_NTH = [1, 2, 5];
/** The least room between two of its labels, in px. */
const GAP = 12;

/**
 * Each point's own label ("" none), drawn under it; where they don't all fit, every nth labelled point (n from 1, 2, 5,
 * 10, 20, …), the least n that leaves `GAP` between them. A chart takes it as its `timeAxis` option.
 */
export class PointsAxis extends TimeAxis {
  /** @param {(i: number) => string} label */
  constructor(label) {
    super();
    this.label = label;
  }

  /** @param {import("./timeline.js").Timeline} time @param {number} plot @param {import("./tags.js").Tags} page */
  layout(time, plot, page) {
    const a = Math.max(0, Math.ceil(time.from)), b = Math.min(time.length - 1, Math.floor(time.to));
    for (let j = 0, n = 1; n <= time.length; n = EVERY_NTH[++j % 3] * 10 ** Math.floor(j / 3)) {
      let k = 0, right = -Infinity, fits = true;
      this.drawnCount = 0;
      for (let i = a; i <= b && fits; i++) {
        const text = this.label(i);
        if (!text || k++ % n) continue;
        const x = time.x(i), half = this.half(text);
        if (x < half || x + half > plot || this.covered(x, page, half)) continue;
        if (x - half < right + GAP) fits = false;
        else this.add(text, x, half), (right = x + half);
      }
      if (fits) return;
    }
    this.drawnCount = 0;
  }
}
