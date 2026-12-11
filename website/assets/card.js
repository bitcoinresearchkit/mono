// @ts-check
// Bitview's share cards (1200×630): what every card must be, and Bitview's mark on it, drawn the same on every card:
// on a page's own card by scripts/home.mjs, on a chart's by Studio's card().

/**
 * In a card's px: every word at least TEXT (a card is shown 506 wide in a feed, ×0.42, and 300 in a list, ×0.25), its
 * name (its title's, before " · Bitview") at least HEADLINE; none within EDGE of a side (5%: a 16:9 crop or rounded corners lose nothing). Words
 * smaller are taken off a card, not shrunk. X lays the page's title over the bottom left (BAND, its width and height):
 * no word sits there.
 */
export const CARD = { WIDTH: 1200, HEIGHT: 630, TEXT: 32, HEADLINE: 64, EDGE: [60, 32], BAND: [680, 120] };

const FACE = "Bitview Mark", LOGO = "/assets/logo/logo.svg";
/** @type {Promise<{ logo: HTMLImageElement, ratio: number }> | undefined} */
let loaded;
/** Its face and logo, once: the logo's width over its height from its own viewBox. */
const load = () => (loaded ??= (async () => {
  const [face, svg] = await Promise.all([new FontFace(FACE, "url(/assets/fonts/InterVariable.core.woff2)", { weight: "100 900" }).load(), fetch(LOGO).then((r) => r.text())]);
  document.fonts.add(face);
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/\s+/).map(Number) ?? [];
  if (!(w > 0 && h > 0)) throw new Error(`${LOGO}: no viewBox to size the mark by`);
  const logo = new Image();
  logo.src = LOGO;
  await logo.decode();
  return { logo, ratio: w / h };
})());

/**
 * Bitview's mark in the card's top right corner, at its edge: the logo and "Bitview" on a dark pill that reads on any
 * ground. `scale`: the canvas's px per card px. Returns its left edge, in card px.
 * @param {CanvasRenderingContext2D} context @param {number} scale @returns {Promise<number>}
 */
export async function drawMark(context, scale) {
  const { logo, ratio } = await load(), [right, top] = CARD.EDGE, LOGO_HEIGHT = 30, GAP = 10, PAD = [14, 18], HEIGHT = 50;
  context.save();
  context.scale(scale, scale);
  context.font = `650 ${CARD.TEXT}px "${FACE}"`;
  const width = PAD[0] + LOGO_HEIGHT * ratio + GAP + context.measureText("Bitview").width + PAD[1], x = CARD.WIDTH - right - width;
  context.fillStyle = "rgb(16 16 18 / 0.86)";
  context.beginPath();
  context.roundRect(x, top, width, HEIGHT, HEIGHT / 2);
  context.fill();
  context.drawImage(logo, x + PAD[0], top + (HEIGHT - LOGO_HEIGHT) / 2, LOGO_HEIGHT * ratio, LOGO_HEIGHT);
  context.fillStyle = "#fff";
  context.textBaseline = "middle";
  context.fillText("Bitview", x + PAD[0] + LOGO_HEIGHT * ratio + GAP, top + HEIGHT / 2 + 1);
  context.restore();
  return x;
}
