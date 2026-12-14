// @ts-check
// The line a reader chose on a ranking page, drawn on its hero beside the page's own: a line's name pressed (any
// `.pick[data-id]`, a row or a chip) draws it and brings the chart into view, every time, unless it says to stay
// (`data-stay`: a ranking's row, which describes the line where it is and brings the chart on asking, `view`); its
// chip (`#picked`) takes it off. One that couldn't be read is asked for again by pressing a retry (any `[data-retry]`). The choice is one id in the address (`?line=`), so a link shares
// it; choosing from none is a step in the history, so Back undoes it.

import { reduced } from "/modules/bitview-motion/reduced.js";

/**
 * The choice, said to the page through `changed` whenever it moves; the page says it back with `said`. `own`: the line
 * the page shows unchosen, if any, once it knows it: pressing its name chooses none (a link to it, the page drops).
 * @param {() => void} changed @param {() => string | null} [own]
 */
export function chooser(changed, own = () => null) {
  const asked = () => new URLSearchParams(location.search).get("line");
  const me = {
    /** The chosen line's id, or null. @type {string | null} */
    id: asked(),
    /** The chosen line when its read failed: a retry asks again. @type {string | null} */
    unread: null,
    /** The name it was chosen from: focus goes back to it when its chip goes. @type {HTMLElement | null} */
    from: null,
    /**
     * The choice said in the address and on every name's button (`tone`: a colour the page gives the pressed ones),
     * and focus brought back to the name it was chosen from when its chip (`shown` no more) had it.
     */
    said(/** @type {string} */ tone, /** @type {boolean} */ shown) {
      // (Its own part of the address alone: another's, as a picker's, stays.)
      const query = new URLSearchParams(location.search);
      me.id ? query.set("line", me.id) : query.delete("line");
      const address = `${location.pathname}${query.size ? `?${query}` : ""}${location.hash}`;
      if (address !== location.pathname + location.search + location.hash) history.replaceState(history.state, "", address);
      // (Only the names whose state changes: hundreds of rows.)
      for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.pick[aria-pressed="true"]'))) b.setAttribute("aria-pressed", "false"), (b.dataset.tone = "");
      if (me.id) for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(`.pick[data-id="${CSS.escape(me.id)}"]`))) b.setAttribute("aria-pressed", "true"), (b.dataset.tone = tone);
      const chip = /** @type {HTMLElement} */ (document.getElementById("picked")), from = me.from;
      if (!shown && document.activeElement === chip) {
        const back = from?.isConnected ? from : from && /** @type {HTMLElement | null} */ (document.querySelector(`.pick[data-id="${CSS.escape(/** @type {string} */ (from.dataset.id))}"]`));
        /** @type {HTMLElement} */ (back ?? document.getElementById("chart")).focus({ preventScroll: true });
      }
    },
  };
  /**
   * The chart brought into view when it's out of it, focus following the view: to the chip, which names the line chosen,
   * or to the chart with none; else focus stays on the name.
   */
  const view = () => {
    const chart = /** @type {HTMLElement} */ (document.getElementById("chart")), at = chart.getBoundingClientRect();
    if (at.top < 0 || at.bottom > innerHeight) scrollTo({ top: 0, behavior: reduced() ? "instant" : "smooth" }), /** @type {HTMLElement} */ (me.id ? document.getElementById("picked") : chart).focus({ preventScroll: true });
  };
  /** While a step back of the page's own is under way, what runs once it's applied. @type {(() => void) | null} */
  let back = null;
  /**
   * The choice taken off, the reader kept where they are and the chart brought into view: by a step back when choosing
   * made one, so Back and the chip agree. (That step puts back the scroll the line was chosen at, down at the table when
   * the chart isn't beside it, so the reader's own is put back over it.)
   */
  const off = (stay = false) => {
    const at = scrollY, then = () => (scrollTo({ top: at, behavior: "instant" }), stay || view());
    history.state?.chose ? ((back = then), history.back()) : ((me.id = null), changed(), then());
  };
  // A name pressed: its line drawn (the page's own: none chosen) and the chart brought into view; the chip: the choice
  // taken off; a retry: the line asked again. None while the page's own step back is under way: a second step would
  // leave the page.
  document.addEventListener("click", (event) => {
    const b = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest?.(".pick[data-id], #picked, [data-retry]"));
    if (!b || back) return;
    if (b.dataset.retry !== undefined) {
      const focused = document.activeElement === b;
      (me.unread = null), changed();
      // (A retry that goes while its line is read again: focus to the chip, which names it. Asked of the button, not of
      // activeElement: WebKit and Firefox move focus off a hidden button only later.)
      if (focused && !b.checkVisibility()) /** @type {HTMLElement} */ (document.getElementById("picked")).focus({ preventScroll: true });
      return;
    }
    if (b.id === "picked") return void off();
    const id = b.dataset.id === own() ? null : /** @type {string} */ (b.dataset.id), stay = b.dataset.stay !== undefined;
    if (!id) return void (me.id ? off(stay) : stay || view());
    if (id !== me.id) {
      // (The entry starts at the scroll it was chosen at: a reload before the next scroll ends has a place to hold.)
      if (!me.id) /** @type {any} */ (window).entryPlace.start(undefined, scrollY, { state: { chose: true } });
      (me.id = id), (me.unread = null), (me.from = b), changed();
    }
    if (!stay) view();
  });
  // (A step back the page took runs its `then` a frame later: the browser puts back the step's scroll right after
  // popstate, in the same task (HTML: fire popstate, then restore persisted state), so a view any sooner is undone.)
  addEventListener("popstate", () => {
    const then = back;
    (back = null), (me.id = asked()), changed();
    if (then) requestAnimationFrame(then);
  });
  return Object.assign(me, { view });
}
