// @ts-check

/** The spacing, in px, from which each point has its own bar; under it a pixel column draws one for all its points. */
export const OWN_FROM = 3;

/** @param {number} spacing */
export const barCorner = (spacing) => spacing < 4 ? 0 : Math.min(4, Math.max(1, spacing / 10));

/** @param {number} spacing @param {number} [corner] */
export function barStyle(spacing, corner = barCorner(spacing)) {
  const width = Math.max(1, spacing - (spacing > 8 ? 2 : 1));
  return { width, radius: spacing >= OWN_FROM && corner > 0 ? Math.min(corner, width / 2) : 0 };
}
