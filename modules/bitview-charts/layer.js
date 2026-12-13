// @ts-check

/**
 * Out of what's read: the plot's words are its legends' and the page's to say.
 * @param {string} name what it draws, for a page that picks one layer out ("pane", "time-axis", "crosshair", "over")
 * @param {string} css
 */
export function layer(name, css) {
  const canvas = document.createElement("canvas");
  canvas.dataset.layer = name;
  canvas.style.cssText = css;
  canvas.ariaHidden = "true";
  return canvas;
}
