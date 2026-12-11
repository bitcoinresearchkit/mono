// @ts-check
// Studio's share card (studio.card), by the rules of /assets/card.js: "Studio" with Bitview's mark beside it, the
// chart's own short name under them, whole (the dated mark leaves a name beside "Studio" too little room), the chart under them with its words at a card's least, and Studio's public
// address in the bottom right (X lays its title over the bottom left, so the chart ends above it). Loaded only when a card is asked for.
import { CARD, drawMark } from "/assets/card.js";
import { Candles, Levels, Line } from "/modules/bitview-charts/index.js";
import { BOLD, chart, chartShot, CHART_TEXT, css, engine, laidOut, presets, takenAt } from "/studio/app.js";
import { menus } from "/studio/later.js";
import { titleOf } from "/studio/looks.js";
import { STUDIO_ORIGIN } from "/studio/page-info.js";
import { presetIndex, presetName } from "/studio/preset-charts.js";
import { fitted } from "/studio/sketch.js";
/** @import { Preset } from "/studio/presets-edit.js" */

/** Card px: between the headline and the chart, and the chart and the address; the headline's letters drawn closer,
 * and its two lines' height. */
const GAP = 24, TRACKING = -0.03, LEADING = 1.1;
/** Where Studio is for everyone, whichever host this page was loaded from. */
const HOST = new URL(STUDIO_ORIGIN).host + new URL(STUDIO_ORIGIN).pathname;
/**
 * The chart's text is drawn at CHART_TEXT CSS px: the chart is laid out at the card's box shrunk by K and drawn K times as
 * dense, so its axes' words, and the price line's tag, come out at CARD.TEXT exactly, and the rest in proportion.
 */
const K = CARD.TEXT / CHART_TEXT;

/**
 * The card of the chart open (drawn: see studio.ready), `width` × `height` px; its card px are `width` / 1200 of
 * those. `date`: the day its numbers were read, in Bitview's mark (see card.js's drawMark).
 * @param {number} width @param {number} height @param {string} [date]
 */
export async function cardPicture(width, height, date) {
  if (!menus.canvasReadable()) throw new Error(menus.UNREADABLE);
  const scale = width / CARD.WIDTH, H = height / scale, [ex, ey] = CARD.EDGE, sans = css("--sans");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  // (The chart's own ground under it all: the card reads as one piece.)
  g.fillStyle = engine.theme.background;
  g.fillRect(0, 0, width, height);
  await drawMark(g, scale, date);
  g.scale(scale, scale);
  // The headline, its ink's top on the top edge as the mark's is: "Studio", then the chart's name a line under it, cut
  // short of the edge only when it's longer than the card.
  const i = presetIndex(chart), name = i >= 0 ? presetName(/** @type {Preset[]} */ (presets)[i]) : titleOf(chart);
  g.font = `${BOLD} ${CARD.HEADLINE}px ${sans}`;
  g.letterSpacing = `${TRACKING * CARD.HEADLINE}px`;
  const said = fitted(g, name, CARD.WIDTH - 2 * ex), ink = g.measureText(said);
  const base = ey + g.measureText("Studio").actualBoundingBoxAscent, nameBase = base + LEADING * CARD.HEADLINE;
  // The address's line, its ink's bottom on the bottom edge, measured first: the chart stands on it.
  g.font = `510 ${CARD.TEXT}px ${sans}`;
  g.letterSpacing = "0px";
  const host = g.measureText(HOST), hostBase = H - ey - host.actualBoundingBoxDescent;
  // (The chart, its dates the lowest of its words, ends over the band where X lays its title.)
  const top = nameBase + ink.actualBoundingBoxDescent + GAP, box = { width: CARD.WIDTH - 2 * ex, height: Math.min(hostBase - host.actualBoundingBoxAscent - GAP, H - CARD.BAND[1]) - top };
  if (box.height < 4 * CARD.TEXT) throw new Error(`A card ${width}×${height} leaves the chart no room`);
  const shot = await takenAt((read) => laidOut({ width: box.width / K, height: box.height / K, sized: true, bare: true, ratio: K * scale }, read), true, () => untagged(chartShot));
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(shot, Math.round(ex * scale), Math.round(top * scale));
  g.restore();
  g.font = `${BOLD} ${CARD.HEADLINE}px ${sans}`;
  g.letterSpacing = `${TRACKING * CARD.HEADLINE}px`;
  g.fillStyle = css("--accent");
  g.fillText("Studio", ex, base);
  g.fillStyle = css("--ink");
  g.fillText(said, ex, nameBase);
  g.font = `510 ${CARD.TEXT}px ${sans}`;
  g.letterSpacing = "0px";
  g.fillStyle = css("--soft");
  g.textAlign = "right";
  g.fillText(HOST, CARD.WIDTH - ex, hostBase);
  return canvas;
}

/**
 * `shoot` with only the price lines' tags on: a stack of every line's would run off a card's short panes at its size.
 * @template T @param {() => T} shoot @returns {T}
 */
function untagged(shoot) {
  const lines = engine.panes.flatMap((pane) => pane.series).flatMap((series) => (series instanceof Line ? [series] : series instanceof Candles ? [series.line] : series instanceof Levels ? series.lines : []));
  const off = lines.filter((line) => line.tag && !(/** @type {any} */ (line).priceLine));
  for (const line of off) line.tag = false;
  try {
    return shoot();
  } finally {
    for (const line of off) line.tag = true;
  }
}
