// @ts-check
// What a page's launch needs only once it's in: its manifest, Safari's launch screen for an app added from it, and the
// newer-version notice (version.js, after load). Loaded by launch.js without holding the page.
(() => {
  const ORANGE = "#e65b00";
  const script = /** @type {HTMLScriptElement} */ (/** @type {any} */ (window).bitviewLaunch.script);
  const asset = (/** @type {string} */ path) => new URL(`../${path}`, script.src).href;
  const folder = script.dataset.app ? location.pathname.replace(/^(\/[^/]+).*$/, "$1/") : "/", start = `${location.origin}${folder}`;
  const link = (/** @type {string} */ rel, /** @type {string} */ href) => document.head.append(Object.assign(document.createElement("link"), { rel, href }));
  const once = (/** @type {DocumentReadyState} */ state, /** @type {string} */ event, /** @type {() => void} */ run) =>
    document.readyState === state || document.readyState === "complete" ? run() : addEventListener(event, run, { once: true });
  once("interactive", "DOMContentLoaded", () => {
    // (Its names and icon as home.mjs writes them into the head, for iOS's home screen.)
    const meta = (/** @type {string} */ name) => /** @type {HTMLMetaElement | null} */ (document.querySelector(`meta[name="${name}"]`))?.content;
    const icon = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[rel="apple-touch-icon"]'))?.href;
    const manifest = {
      id: start, name: meta("application-name"), short_name: meta("apple-mobile-web-app-title"), description: meta("description"), start_url: start, scope: start, display: "standalone",
      theme_color: "#08090a", background_color: ORANGE, icons: [{ src: icon, sizes: "512x512", type: "image/png" }],
    };
    link("manifest", `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`);
  });
  // iOS takes its launch screen from the page when it's added: made as the page starts (this script isn't held past
  // load), else an app added earlier launches white for good. Safari only: a tab says navigator.standalone false.
  if (/** @type {any} */ (navigator).standalone === false) {
    setTimeout(() => {
      const canvas = document.createElement("canvas"), context = canvas.getContext("2d"), link = document.createElement("link");
      canvas.width = Math.round(screen.width * devicePixelRatio);
      canvas.height = Math.round(screen.height * devicePixelRatio);
      if (!context) return;
      context.fillStyle = ORANGE;
      context.fillRect(0, 0, canvas.width, canvas.height);
      link.rel = "apple-touch-startup-image";
      link.href = canvas.toDataURL("image/png");
      document.head.append(link);
    });
  }
  once("complete", "load", () => document.head.append(Object.assign(document.createElement("script"), { src: asset("version/version.js") })));
})();
