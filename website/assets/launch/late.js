// @ts-check
// What a page's launch needs only once it's in: Safari's launch screen for an app added from it, and the newer-version
// notice (version.js, after load). Loaded by launch.js without holding the page.
(() => {
  const ORANGE = "#e65b00";
  const script = /** @type {HTMLScriptElement} */ (/** @type {any} */ (window).bitviewLaunch.script);
  const asset = (/** @type {string} */ path) => new URL(`../${path}`, script.src).href;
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
  const loaded = () => document.head.append(Object.assign(document.createElement("script"), { src: asset("version/version.js") }));
  document.readyState === "complete" ? loaded() : addEventListener("load", loaded, { once: true });
})();
