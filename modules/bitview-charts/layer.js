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

const adopted = new Set();
/** Its rules under the page's (`:where`, first): any of the page's own wins. Once each. @param {string} css */
export function adopt(css) {
  if (adopted.has(css)) return;
  adopted.add(css);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [sheet, ...document.adoptedStyleSheets];
}
