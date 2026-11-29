// @ts-check
// What a ranking page's worker couldn't read, said in the note under the ranking's head, each part with a way to read
// it again; and the page said drawn (data-drawing off, which home.mjs's page shot waits on) only once nothing is missed.

/**
 * The parts the worker said missed (its layers), said in `note` after the page's own words, each with a "Try again"
 * that asks the worker for it again (`{ again: layer }`), "Trying again…" until it answers. `without` says, by layer,
 * what going without it means; `changed` is told each time the note is made again (a page's own retry says what it does).
 * @param {HTMLElement} note @param {Worker} worker @param {Record<string, string>} without
 */
export function missedNote(note, worker, without, changed = () => {}) {
  /** By layer: what going without it means and why, and whether it's being read again. @type {Map<string, { said: string, trying: boolean }>} */
  const missed = new Map();
  let words = "", done = false, failed = false;
  // (Drawn whole once the worker is done, nothing it read is missed and the page hasn't failed: a shot of a page left
  // without a part, or failed, fails too.)
  const whole = () => done && !failed && !missed.size && document.documentElement.removeAttribute("data-drawing");
  const show = () => {
    // (A button with focus keeps it as the note is made again.)
    const focused = /** @type {HTMLElement} */ (document.activeElement).dataset?.layer;
    note.replaceChildren(words, ...[...missed].flatMap(([layer, { said, trying }]) => {
      const again = Object.assign(document.createElement("button"), { type: "button", className: "again", textContent: trying ? "Trying again…" : "Try again" });
      (again.dataset.layer = layer), again.setAttribute("aria-disabled", String(trying));
      return [` ${said} `, again];
    }));
    // (Its part read, the button goes: focus to the chart, where the part now is.)
    if (focused) /** @type {HTMLElement | null} */ (note.querySelector(`[data-layer="${focused}"]`) ?? document.getElementById("chart"))?.focus({ preventScroll: true });
    changed();
  };
  /** A part said missed asked for again, unless it already is: "Trying again…" until the worker answers. */
  const again = (/** @type {string} */ layer) => {
    const left = missed.get(layer);
    if (left && !left.trying) (left.trying = true), show(), worker.postMessage({ again: layer });
  };
  note.addEventListener("click", (event) => {
    const layer = /** @type {HTMLElement} */ (event.target).dataset.layer;
    if (layer) again(layer);
  });
  return {
    /** The note made again with the page's own words (its parts left out after them). */
    say: (/** @type {string} */ said) => void ((words = said), show()),
    missed: (/** @type {string} */ layer, /** @type {string} */ why) => void (missed.set(layer, { said: `${without[layer]} (${why}).`, trying: false }), show()),
    /** A part in after all: whether it had been said missed. */
    got: (/** @type {string} */ layer) => missed.delete(layer) && (show(), whole(), true),
    has: (/** @type {string} */ layer) => missed.has(layer),
    /** A part said missed asked for again, as its button in the note does (a page's own retry for it). */
    again,
    /** Whether a part said missed is being read again. */
    trying: (/** @type {string} */ layer) => !!missed.get(layer)?.trying,
    /** The worker's every part in or said missed. */
    done: () => void ((done = true), whole()),
    /** The page failed (its own banner says why): never drawn whole. */
    failed: () => void ((failed = true), document.documentElement.setAttribute("data-drawing", "")),
  };
}
