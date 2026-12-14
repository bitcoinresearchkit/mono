// @ts-check
// The Miners pages behind one entry: a pool's page at /miners/<slug>/, the main page at /miners/.
import { slugHere } from "./kit.js";

const app = /** @type {HTMLElement} */ (document.getElementById("app"));
// (The address's words the server wrote, for a reader without JavaScript: this one gets the page as it builds.)
document.getElementById("page-info")?.remove();
try {
  await (slugHere ? (await import("./pool.js")).pool(app, slugHere) : (await import("./main.js")).main(app));
} catch (error) {
  // Every ask of a pool's page fails for a pool that doesn't exist, so only the pool's own route says which it was.
  const unknown = slugHere && (await fetch(`/api/v1/mining/pool/${slugHere}`).then((r) => r.status === 404, () => false));
  app.replaceChildren(Object.assign(document.createElement("p"), { className: "failed", textContent: unknown ? `No pool called ${slugHere}.` : `This page couldn't read Bitview's API: ${error}` }));
  if (!unknown) throw error;
} finally {
  // (An app launched from the home screen holds its launch screen until the page is drawn, or has said why not.)
  /** @type {any} */ (window).bitviewLaunch?.ready();
}
// (Failed isn't drawn: a throw above never reaches here, so data-drawing stays and a page shot fails.)
document.documentElement.removeAttribute("data-drawing");
