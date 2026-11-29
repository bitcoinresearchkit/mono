// @ts-check
// A showcase's launch, loaded first in each head, holding the page only for what must come before it: bitviewLaunch,
// whose ready() a data-wait page calls once drawn, and on iOS's home screen the launch itself (app.js), written in
// parser-blocking so its orange is in the first frame. Only iOS has it (navigator.standalone): an Android install has
// no launch screen to hand over from. The rest waits (late.js); the names and icon are the page's HTML (scripts/home.mjs).
(() => {
  const script = /** @type {HTMLScriptElement} */ (document.currentScript), base = new URL(".", script.src).href;
  /** @type {any} */ (window).bitviewLaunch = { ready: () => {}, script };
  if (/** @type {any} */ (navigator).standalone) document.write(`<script src="${base}app.js"></script>`);
  document.head.append(Object.assign(document.createElement("script"), { src: `${base}late.js`, async: true }));
})();
