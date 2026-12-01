// @ts-check
// What a served series is, on any page: one small card beside its name with the words the server's catalog serves (its
// description's first paragraph, the same the API and Studio give), a link to its page in the catalog and, if the page
// gives one, an action. A name in prose is a defined term (`term`, dotted): a link to that page, so it wraps as words
// do and a modified click (a new tab) still goes there; a control of the page's own, as a ranking's row, opens the card
// too (`define`). A press opens it and keeps it; a pointer resting on a name opens it too, and
// moving between names moves it along. A press outside, Esc, a scroll or a second press closes it. A table's row
// (a ranking's) has no card: its words open in the row itself, pushing the rows below down (`toggle`).
//
// The card is the page's one popover, a manual one opened from its name (`showPopover({ source })`, so Tab goes from
// the name into it) and closed by its own exit first (`leave`): a popover the browser closes leaves the screen at once
// in Safari, which has no `overlay`. It sits under its name, above it when there's no room below, held inside the
// screen's edges by CSS anchor positioning, so it never covers the name and scrolls with it. Its words are read before
// it's asked for (`define` reads those of the names within a screen at idle, the rest as they come near), so it opens
// at its final size. The numbers and their sources:
// brain notes mono/popover-craft-20261130.md.

/** The card's distance from its name and from the screen's edges, and its words' from its sides, px. */
const GAP = 6, EDGE = 16, PAD = 12;
/**
 * A pointer resting on a name opens its card after HOVER_OPEN ms; one that leaves name and card closes it HOVER_CLOSE
 * ms later, its way to the card; and for WARM ms after a card closed, the next opens at once.
 */
const HOVER_OPEN = 300, HOVER_CLOSE = 300, WARM = 300;
/** A name that comes under a resting pointer within this many ms of a scroll was brought there by the scroll, not asked for. */
const SCROLLED = 300;
/** Opening and closing the card, ms, on the site's ease-out. */
const IN = 160, OUT = 110, EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
/** Opening and closing a row's words in it, ms: they move the rows below a real distance, so a little longer. */
const ROW_IN = 180, ROW_OUT = 120;

const sheet = new CSSStyleSheet();
sheet.replaceSync(`
/* (How far a row's content sits in from its highlight's edges, on every page's rows: the open row's words too.) */
:root {
  --row-inset: 10px;
}
.term {
  color: inherit;
  cursor: pointer;
  text-decoration: underline dotted;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.22em;
  text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
}
/* (Tinted from the touch, not the lift; iOS's grey flash and double-tap wait off.) */
[data-term] {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}
.term:is(:active, [data-pressed]) {
  border-radius: 3px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  background: color-mix(in srgb, currentColor 12%, transparent);
}
@media (hover: hover) {
  .term:hover {
    text-decoration-color: currentColor;
  }
}
.term[aria-expanded="true"] {
  text-decoration-style: solid;
  text-decoration-color: currentColor;
}
#term-card {
  --w: min(320px, 100% - ${2 * EDGE}px);
  position: fixed;
  inset: auto;
  /* (Under the name's row, its words starting where the name's do; the row is the default anchor, the one a scroll moves
     it with.) */
  position-anchor: --term-box;
  top: calc(anchor(bottom) + ${GAP}px);
  left: clamp(${EDGE}px, anchor(--term left) - ${PAD + 1}px, 100% - ${EDGE}px - var(--w));
  position-try-fallbacks: flip-block;
  width: var(--w);
  margin: 0;
  padding: 10px ${PAD}px 0;
  border: 1px solid var(--rule, color-mix(in srgb, CanvasText 12%, transparent));
  border-radius: 8px;
  color: var(--text, CanvasText);
  /* (Dark, a lifted surface lighter than its ground, as dark popovers are.) */
  background: light-dark(var(--paper, Canvas), color-mix(in srgb, var(--paper, Canvas), white 7%));
  box-shadow: 0 16px 24px -8px rgb(0 0 0 / 0.1);
  font: 400 13.5px/1.42 var(--sans, system-ui, sans-serif);
  text-align: left;
  text-wrap: pretty;
  white-space: normal;
  /* (Grown from where it was asked for, out faster than in; while leaving it's still shown, \`data-leaving\`, so a
     press mid-way turns it back from where it is. Opened warm, it's there at once.) */
  transition: opacity ${IN}ms ${EASE}, scale ${IN}ms ${EASE};
}
/* (Under a list's row, as a board's, it spans the row: whole rows covered, never slivers of them at its edge; its words
   still where the name's are.) */
[data-term-under] {
  visibility: hidden;
}
#term-card[data-across] {
  left: anchor(--term-box left);
  width: anchor-size(--term-box width);
  padding-left: calc(var(--term-in) - 1px);
}
/* (A phone has no room beside it worth leaving: it spans the screen.) */
@media (width < 440px) {
  #term-card {
    --w: calc(100% - ${2 * EDGE}px);
  }
}
#term-card[data-leaving] {
  /* (Held where it's seen: a remembered flip would turn its held top into a bottom and throw it.) */
  position-try-fallbacks: none;
  opacity: 0;
  transition-duration: ${OUT}ms;
}
#term-card[data-warm] {
  transition: none;
}
@starting-style {
  #term-card:popover-open {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: no-preference) {
  #term-card[data-leaving] {
    scale: 0.96;
  }
  @starting-style {
    #term-card:popover-open {
      scale: 0.96;
    }
  }
}
#term-card p {
  margin: 0;
}
.term-ways {
  display: flex;
  flex-wrap: wrap;
  column-gap: 18px;
}
.term-ways :is(a, button) {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  color: var(--ink, CanvasText);
  font: 500 13px/1 var(--sans, system-ui, sans-serif);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
}
.term-ways [hidden] {
  display: none;
}
/* A table's row opens its words in it, under its name, pushing the rows below down as one: part of the row, never
   over the rows (Apple's expanding rows, GitHub's diff rows). The track grows from none, so nothing is measured. */
[data-term-body] {
  position: relative;
  z-index: 1;
  display: grid;
  grid-column: 1 / -1;
  grid-template-rows: 1fr;
  transition: grid-template-rows ${ROW_IN}ms ${EASE};
  color: var(--text, CanvasText);
  font: 400 13.5px/1.42 var(--sans, system-ui, sans-serif);
  text-align: start;
  text-wrap: pretty;
  white-space: normal;
}
[data-term-body] > div {
  min-height: 0;
  overflow: hidden;
  transition: opacity ${ROW_IN}ms ${EASE};
}
[data-term-body] > div > div {
  padding: 4px var(--row-inset) 0 var(--term-in, 0px);
}
/* (Words a reading line long, however wide the row they span.) */
:is(#term-card[data-across], [data-term-body]) p {
  max-width: 62ch;
}
[data-term-body] p {
  margin: 0;
}
[data-term-body][data-leaving] {
  grid-template-rows: 0fr;
  transition-duration: ${ROW_OUT}ms;
}
[data-term-body][data-leaving] > div {
  opacity: 0;
  transition-duration: ${ROW_OUT}ms;
}
@starting-style {
  [data-term-body] {
    grid-template-rows: 0fr;
  }
  [data-term-body] > div {
    opacity: 0;
  }
}
/* (Put back where it was, its row moved by a sort: no motion.) */
[data-term-body][data-still],
[data-term-body][data-still] > div {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-term-body],
  [data-term-body] > div {
    transition: none;
  }
}
tr[data-term-row] > td {
  height: auto;
  padding: 0;
  text-align: start;
}
`);
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

/** @type {Promise<import("/modules/bitview-client/core.js").BitviewClientBase> | undefined} */
let client;
/** The site's API client, which asks again through a server's brief failure; read with the first words, off the page's first load. */
const api = () => (client ??= import("/modules/bitview-client/core.js").then(({ BitviewClientBase }) => new BitviewClientBase({ baseUrl: location.origin, memCache: false, browserCache: false })).catch((error) => {
  // (A failed load is tried again with the next words, not kept failed.)
  client = undefined;
  throw error;
}));
/** Each series' first paragraph, asked once a page, and those read so far. @type {Map<string, Promise<string>>} */
const read = new Map();
/** @type {Map<string, string>} */
const known = new Map();
/** What a series is, in the words its description opens with; a series the server describes in none says so. */
export function described(/** @type {string} */ id) {
  let words = read.get(id);
  if (!words) {
    words = api().then((client) => client.get(`/api/series/${encodeURIComponent(id)}`)).then(async (response) => {
      const { description } = await response.json();
      const first = description ? description.split("\n\n")[0] : "Bitview serves no description of it yet.";
      return known.set(id, first), first;
    });
    // (One that failed is asked again next time, not kept failed.)
    words.catch(() => read.delete(id));
    read.set(id, words);
  }
  return words;
}
/** The names' series still to read, read together once the page is idle. @type {Set<string> | null} */
let unread = null;
function readSoon(/** @type {string} */ id) {
  if (known.has(id)) return;
  if (unread) return void unread.add(id);
  unread = new Set([id]);
  // (Safari has no requestIdleCallback.)
  const idle = globalThis.requestIdleCallback ?? ((/** @type {() => void} */ run) => setTimeout(run, 50));
  idle(() => {
    for (const each of /** @type {Set<string>} */ (unread)) described(each).catch(console.error);
    unread = null;
    // (Names the page has since written again are let go.)
    for (const name of watched) if (!name.isConnected) near?.unobserve(name), watched.delete(name);
  });
}
/**
 * Names a screen away or nearer have their words read; the rest wait until they come that near, so a page of hundreds
 * (Bottoms' ranking) asks only for what a reader can reach, and a name is read before it can be pressed.
 */
let near = /** @type {IntersectionObserver | null} */ (null);
const watched = new Set();
function readNear(/** @type {HTMLElement} */ control) {
  near ??= new IntersectionObserver((seen) => {
    for (const { isIntersecting, target } of seen) if (isIntersecting) near?.unobserve(target), watched.delete(target), readSoon(/** @type {string} */ (/** @type {HTMLElement} */ (target).dataset.term));
  }, { rootMargin: "100% 0px" });
  watched.add(control), near.observe(control);
}

/** The card, made with the first name. @type {HTMLElement | null} */
let card = null;
/** The name it's open beside, and whether a press opened it (a resting pointer's card goes when the pointer does). */
let at = /** @type {HTMLElement | null} */ (null), held = false;
/** Where the press or pointer that asked for it was, for it to grow from there; until when a card opens at once. */
let askedX = /** @type {number | null} */ (null), warmUntil = 0, scrolledAt = -Infinity;
/** A hover's pending open or close, the name waiting for its words (and whether a press asked), and the name a mouse press opened it from. */
let timer = 0, waiting = /** @type {{ t: HTMLElement, press: boolean } | null} */ (null), downOn = /** @type {HTMLElement | null} */ (null);
const isOpen = () => !!card?.matches(":popover-open") && !("leaving" in card.dataset);

function made() {
  if (card) return card;
  const c = (card = document.createElement("div"));
  (c.id = "term-card"), (c.popover = "manual"), c.setAttribute("role", "dialog");
  // (The page's action takes the reader elsewhere: the card goes first.)
  parts(c).addEventListener("click", () => { const run = at && actions.get(at)?.run, id = at?.dataset.term; leave(), run?.(/** @type {string} */ (id)); });
  document.body.append(c);
  c.addEventListener("toggle", (event) => {
    if (/** @type {ToggleEvent} */ (event).newState === "open" || !at) return;
    delete c.dataset.leaving, c.style.removeProperty("top"), c.style.removeProperty("left"), unveil();
    anchored(at, false), at.setAttribute("aria-expanded", "false"), (at = null), (held = false), (warmUntil = performance.now() + WARM);
  });

  document.addEventListener("click", (event) => {
    const t = termOf(event);
    if (!t || apart(event)) return;
    event.preventDefault();
    if (inRow(t)) return void (leave(), toggle(t));
    // (A mouse press opened it already, at the press: its click is that same press.)
    if (t === downOn) return void (downOn = null);
    if (t === at && held && isOpen()) return void leave();
    // (A click with no press before it, `detail` 0, is a key's: it grows from the name.)
    if (!event.detail) askedX = null;
    show(t, true);
  });
  // (A press outside it closes it as the press lifts, not if it became a scroll; a press on a name is that name's.)
  let outside = false, pressed = /** @type {HTMLElement | null} */ (null);
  const unpress = () => pressed && (delete pressed.dataset.pressed, (pressed = null));
  addEventListener("pointerdown", (event) => {
    const t = termOf(event);
    outside = isOpen() && !t && !c.contains(/** @type {Node} */ (event.target));
    if (t) ((pressed = t).dataset.pressed = ""), (askedX = event.clientX);
    downOn = null;
    // (A row opens on the lift, as a list's do; its words are asked for now if they're not read yet.)
    if (t && inRow(t)) return void described(/** @type {string} */ (t.dataset.term)).catch(() => {});
    // (A mouse opens it on the press, not the click (Rauno's menus); a finger's press may yet be a scroll.)
    if (t && event.pointerType === "mouse" && !apart(event) && !(t === at && held && isOpen())) (downOn = t), show(t, true);
  }, true);
  // (A press that ends off its name has no click to spend `downOn`: it goes once this lift's click would have come.)
  addEventListener("pointerup", () => (outside && leave(), (outside = false), unpress(), downOn && setTimeout(() => (downOn = null))), true);
  addEventListener("pointercancel", () => ((outside = false), unpress()), true);
  addEventListener("keydown", (event) => event.key === "Escape" && (leave(), under && (document.activeElement === under || body?.contains(document.activeElement)) && fold()));
  // (Focus going elsewhere than the card or its name lets it go, as Radix's layers do: Tab past it, or a key on another control.)
  addEventListener("focusin", (event) => { const to = /** @type {Node} */ (event.target); isOpen() && to !== at && !c.contains(to) && leave(); });
  // (A scroll is the motion: the card goes at once, as iOS's previews drop, with no exit drawn over a moving page.)
  addEventListener("scroll", () => ((scrolledAt = performance.now()), leave(true)), { passive: true });

  // A pointer that hovers (never a finger): resting on a name opens its card, moving to another moves it there, and
  // leaving both name and card lets it go, unless a press is holding it.
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch" || held) return;
    const t = floating(event);
    if (c.contains(/** @type {Node} */ (event.target)) || (t && t === at && isOpen())) return void clearTimeout(timer);
    if (!t || performance.now() - scrolledAt < SCROLLED) return;
    clearTimeout(timer), (askedX = event.clientX);
    const now = isOpen() || performance.now() < warmUntil;
    timer = setTimeout(() => show(t, false), now ? 0 : HOVER_OPEN);
  });
  document.addEventListener("pointerout", (event) => {
    if (event.pointerType === "touch" || held) return;
    const from = /** @type {Element} */ (event.target), to = /** @type {Element | null} */ (event.relatedTarget);
    if (!(floating(event) || c.contains(from)) || (to && (to.closest("[data-term]") || c.contains(to)))) return;
    clearTimeout(timer);
    if (waiting && !waiting.press) waiting = null;
    if (isOpen()) timer = setTimeout(leave, HOVER_CLOSE);
  });
  return c;
}
/** A press meant for the link itself (a new tab or window, a download), which the card leaves alone. */
const apart = (/** @type {MouseEvent} */ event) => event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
const termOf = (/** @type {Event} */ event) => /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest?.("[data-term]"));
/** The name under a pointer whose card a hover opens: a row's never (its words would push the rows away under it). */
const floating = (/** @type {Event} */ event) => { const t = termOf(event); return t && !inRow(t) ? t : null; };
/** The action a page gave a name's card, by its control. @type {WeakMap<HTMLElement, Action>} */
const actions = new WeakMap();
/** What a control's card sits under, when not the control: its row, where the whole row is the target. @type {WeakMap<HTMLElement, HTMLElement>} */
const beside = new WeakMap();
const boxOf = (/** @type {HTMLElement} */ t) => beside.get(t) ?? t;
/** Name `t` made the card's anchors, `--term` its words and `--term-box` what the card sits under, or let go of. */
function anchored(/** @type {HTMLElement} */ t, /** @type {boolean} */ on) {
  const box = boxOf(t);
  for (const el of new Set([t, box])) on ? el.style.setProperty("anchor-name", [el === t && "--term", el === box && "--term-box"].filter(Boolean).join(", ")) : el.style.removeProperty("anchor-name");
}
/** @typedef {{ label: string, run: (id: string) => void }} Action a card's button: its words, and what it does with the series' id */

/**
 * The card shown beside name `t`, `press`ed or hovered: opened, grown from where it was asked for; or, open already,
 * at that name at once, the one card with no way out and in again (once one is open the next opens with no delay and
 * no motion: Emil's tooltips, Radix's skip delay); or brought back as it was leaving. Words not read yet are waited for, so it opens at its
 * final size; meanwhile the press's tint is the answer.
 */
function show(/** @type {HTMLElement} */ t, /** @type {boolean} */ press) {
  const c = made(), id = /** @type {string} */ (t.dataset.term), words = known.get(id);
  clearTimeout(timer);
  // (A name the page wrote again since it was asked for is gone: the new one is asked for afresh.)
  if (!t.isConnected) return;
  if (words === undefined) {
    const ask = (waiting = { t, press: press || (waiting?.t === t && waiting.press) });
    const then = (/** @type {string} */ said) => waiting === ask && ((waiting = null), known.has(id) ? show(t, ask.press) : fill(c, t, said) || open(t, ask.press));
    return void described(id).then(then, (error) => then(`What it is couldn't be read (${error instanceof Error ? error.message : error}).`));
  }
  waiting = null;
  fill(c, t, words);
  open(t, press);
}
function open(/** @type {HTMLElement} */ t, /** @type {boolean} */ press) {
  const c = /** @type {HTMLElement} */ (card), shown = c.matches(":popover-open");
  held ||= press;
  if (at && at !== t) anchored(at, false), at.setAttribute("aria-expanded", "false");
  (at = t), anchored(t, true), t.setAttribute("aria-expanded", "true");
  c.toggleAttribute("data-warm", !shown && !press && performance.now() < warmUntil), c.setAttribute("aria-label", /** @type {string} */ (t.dataset.name));
  const row = boxOf(t), across = row.localName === "li";
  c.toggleAttribute("data-across", across);
  if (across) c.style.setProperty("--term-in", `${t.getBoundingClientRect().left - row.getBoundingClientRect().left}px`);
  // (In the colours of where its name is: a dark board's names get a dark card.)
  c.style.colorScheme = getComputedStyle(t).colorScheme;
  delete c.dataset.leaving, c.style.removeProperty("top"), c.style.removeProperty("left");
  // (Hidden and shown again in one task, no frame between: the browser takes this name as its opener, for Tab.)
  if (shown) c.hidePopover();
  c.showPopover({ source: t });
  // (Across a list's rows, it hides those it lies over, so none shows a sliver at its edge; they're back as it goes.)
  unveil();
  if (across) {
    const top = parseFloat(getComputedStyle(c).top), bottom = top + c.offsetHeight;
    for (const other of /** @type {HTMLCollectionOf<HTMLElement>} */ (/** @type {HTMLElement} */ (row.parentElement).children)) {
      const q = other.getBoundingClientRect();
      if (other !== row && q.bottom > top + 1 && q.top < bottom - 1) veiled.push(other), (other.dataset.termUnder = "");
    }
  }
  if (shown) return;
  const box = c.getBoundingClientRect(), r = boxOf(t).getBoundingClientRect(), x = Math.min(Math.max(askedX ?? r.left + Math.min(r.width, 40) / 2, box.left), box.right) - box.left;
  c.style.transformOrigin = `${Math.round(x)}px ${box.top >= r.bottom - 1 ? "0" : "100%"}`;
}
/** The rows a card across a list lies over, hidden meanwhile. @type {HTMLElement[]} */
let veiled = [];
const unveil = () => { for (const row of veiled.splice(0)) delete row.dataset.termUnder; };
const catalogOf = (/** @type {string} */ id) => `/catalog/?series=${encodeURIComponent(id)}`;
/** What a card or a row's opening says, in `into`: the words, then the page's action (returned) and the catalog link. */
function parts(/** @type {HTMLElement} */ into) {
  const text = document.createElement("p"), ways = document.createElement("div"), act = document.createElement("button"), link = document.createElement("a");
  (ways.className = "term-ways"), (act.type = "button"), ways.append(act, link), into.append(text, ways);
  return act;
}
/** `into`'s parts filled for name `t`. */
function fill(/** @type {HTMLElement} */ into, /** @type {HTMLElement} */ t, /** @type {string} */ words) {
  const [text, ways] = /** @type {HTMLElement[]} */ ([...into.children]), [act, link] = /** @type {HTMLElement[]} */ ([...ways.children]), id = /** @type {string} */ (t.dataset.term), action = actions.get(t), name = /** @type {string} */ (t.dataset.name);
  // (No title: the name is right beside it.)
  text.textContent = untitled(words, name);
  (act.hidden = !action), (act.textContent = action?.label ?? "");
  Object.assign(link, { href: catalogOf(id), textContent: "Its page in the catalog" });
}

/** A description's words without the name it opens with ("CVDD: the …" beside "CVDD"), a capital first. */
function untitled(/** @type {string} */ words, /** @type {string} */ name) {
  const rest = words.toLowerCase().startsWith(`${name.toLowerCase()}: `) ? words.slice(name.length + 2) : words;
  return rest[0].toUpperCase() + rest.slice(1);
}

/** The leave the card is on, counted so one that was turned back never hides it later. */
let leaves = 0;
/**
 * The card let go by its exit, still shown, then hidden, or hidden `now`; focus in it goes back to its name. It's held
 * where it's seen meanwhile, so a name the page writes again under it (a sort) can't throw it.
 */
function leave(now = false) {
  const c = card;
  clearTimeout(timer), (waiting = null);
  if (!c || !c.matches(":popover-open")) return;
  // (Asked to go at once, or its row written again under it with nowhere left to leave from.)
  if (now || !at?.isConnected) return void (++leaves, hide(c));
  if (!isOpen()) return;
  // (Where it's laid out, not where its scale shows it, so a leave mid-entry doesn't nudge it.)
  const mine = ++leaves, { top, left } = getComputedStyle(c);
  c.style.setProperty("top", top), c.style.setProperty("left", left), delete c.dataset.warm, (c.dataset.leaving = ""), unveil();
  Promise.allSettled(c.getAnimations().map((a) => a.finished)).then(() => {
    if (mine === leaves && "leaving" in c.dataset) hide(c);
  });
}
/** The card hidden, focus in it back on its name. */
function hide(/** @type {HTMLElement} */ c) {
  const back = c.contains(document.activeElement) ? at : null;
  c.hidePopover(), back?.focus({ preventScroll: true });
}

// A table's row (a `tr`, or a `role="row"` the page lays out itself) opens its words in it instead: one row at a time,
// pressed again to close, the row pressed held where it is under the finger, the rows below pushed down as one.

/** The words open in a row (made with the first), the name they're open under, and the step the opening is on. */
let body = /** @type {HTMLElement | null} */ (null), under = /** @type {HTMLElement | null} */ (null), turns = 0, anchoring = 0;
/** The name pressed while its words were still being read: they open once read, if it's still the one asked for. */
let pending = /** @type {HTMLElement | null} */ (null);
// (A table's rows only: a board's fixed column of labels, as Bottoms' top ten, has no room to grow and keeps the card.)
const inRow = (/** @type {HTMLElement} */ t) => boxOf(t).matches("tr, [role=row]");
/** In a table, the words sit in a row of their own under the name's, one cell across it. */
const holder = (/** @type {HTMLElement} */ b) => /** @type {HTMLElement} */ (b.closest("tr[data-term-row]") ?? b);
function bodyMade() {
  if (body) return body;
  const b = (body = document.createElement("div")), clip = b.appendChild(document.createElement("div")), words = clip.appendChild(document.createElement("div"));
  (b.id = "term-row"), (b.dataset.termBody = "");
  parts(words).addEventListener("click", () => { const id = under?.dataset.term; under && actions.get(under)?.run(/** @type {string} */ (id)); });
  // (A new width can show or hide a table's columns: the words' cell then spans those shown. Only the width: a phone's
  // bar coming and going as it scrolls changes the height.)
  let wide = innerWidth;
  addEventListener("resize", () => {
    const row = under && boxOf(under), cell = /** @type {HTMLTableCellElement | null} */ (b.parentElement);
    if (innerWidth === wide || ((wide = innerWidth), !under)) return;
    const n = row?.localName === "tr" && cell ? span(/** @type {HTMLTableRowElement} */ (row)) : 0;
    if (n && cell && cell.colSpan !== n) cell.colSpan = n;
    /** @type {HTMLElement} */ (body).style.setProperty("--term-in", inset(under));
  });
  return b;
}
/** How far in name `t` starts in its row, where the words start too: read with the row's place, in one layout. */
function inset(/** @type {HTMLElement} */ t) {
  const row = boxOf(t);
  return `${t.getBoundingClientRect().left - row.getBoundingClientRect().left - row.clientLeft - parseFloat(getComputedStyle(row).paddingLeft)}px`;
}
/** How many columns a table's row shows: a cell a narrow screen hides would be a new, empty column squeezing the others. */
const span = (/** @type {HTMLTableRowElement} */ row) => [...row.cells].reduce((n, c) => n + (c.getClientRects().length && c.colSpan), 0);
/** Name `t`'s row opened, or closed when it's open, or brought back as it was closing. */
function toggle(/** @type {HTMLElement} */ t) {
  const b = bodyMade(), id = /** @type {string} */ (t.dataset.term), words = known.get(id);
  if (t === under) return void ("leaving" in b.dataset ? (++turns, delete b.dataset.leaving, t.setAttribute("aria-expanded", "true")) : fold());
  if (words !== undefined) return void ((pending = null), unfold(t, words));
  pending = t;
  const then = (/** @type {string} */ said) => pending === t && ((pending = null), unfold(t, said));
  described(id).then(then, (error) => then(`What it is couldn't be read (${error instanceof Error ? error.message : error}).`));
}
/** Name `t`'s words opened in its row, any other row's closed at once, the pressed row kept where it was on screen. */
function unfold(/** @type {HTMLElement} */ t, /** @type {string} */ words) {
  if (!t.isConnected) return;
  const b = bodyMade(), row = boxOf(t), before = row.getBoundingClientRect().top, inward = inset(t), root = /** @type {HTMLElement} */ (document.scrollingElement);
  // (The opening holds the row itself; the browser's scroll anchoring on top of it moved it again in WebKit, by a few
  // px, a frame later.)
  (root.style.overflowAnchor = "none"), clearTimeout(anchoring);
  anchoring = setTimeout(() => root.style.removeProperty("overflow-anchor"), ROW_IN);
  ++turns, under?.setAttribute("aria-expanded", "false"), under?.removeAttribute("aria-controls"), holder(b).remove(), delete b.dataset.leaving;
  fill(/** @type {HTMLElement} */ (b.firstElementChild?.firstElementChild), t, words), b.setAttribute("aria-label", /** @type {string} */ (t.dataset.name)), b.style.setProperty("--term-in", inward);
  place(t);
  const top = row.getBoundingClientRect().top, from = b.getBoundingClientRect(), moved = top - before;
  // (A row open above it closed: the page goes back by as much, so this one stays under the finger.)
  if (moved) scrollBy({ top: moved, behavior: "instant" });
  // (Near the screen's foot, the page moves up to show the words, never taking the row above a quarter of the screen.)
  const by = Math.min(from.top - moved + /** @type {HTMLElement} */ (b.firstElementChild?.firstElementChild).offsetHeight + EDGE - innerHeight, before - innerHeight / 4);
  if (by > 0) scrollBy({ top: by, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}
/** The open words put in name `t`'s row (or in their own row under it), `t` the name they're open under. */
function place(/** @type {HTMLElement} */ t) {
  const b = /** @type {HTMLElement} */ (body), row = boxOf(t);
  if (row.localName === "tr") {
    const tr = /** @type {HTMLTableRowElement} */ (b.closest("tr") ?? document.createElement("tr")), cell = tr.cells[0] ?? tr.insertCell();
    (tr.dataset.termRow = ""), (cell.colSpan = span(/** @type {HTMLTableRowElement} */ (row))), cell.append(b), row.after(tr), b.removeAttribute("role");
  } else row.append(b), b.setAttribute("role", "cell"), (b.style.marginTop = `${-(parseFloat(getComputedStyle(row).rowGap) || 0)}px`);
  (under = t), t.setAttribute("aria-expanded", "true"), t.setAttribute("aria-controls", b.id);
  rows.disconnect(), rows.observe((list = /** @type {Node} */ (row.parentNode)), { childList: true });
}
/** The open row closed by its exit, then taken out; focus in it goes back to its name. */
function fold() {
  const b = body, t = under;
  if (!b || !t) return;
  if (b.contains(document.activeElement)) t.focus({ preventScroll: true });
  const mine = ++turns;
  t.setAttribute("aria-expanded", "false"), (b.dataset.leaving = "");
  Promise.allSettled(b.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => mine === turns && drop());
}
function drop() {
  rows.disconnect(), holder(/** @type {HTMLElement} */ (body)).remove(), under?.removeAttribute("aria-controls"), (under = null);
}
/**
 * The page writing its rows again (a sort, a search) under the open words: they go back under their row's name, in its
 * new place, at once; if it's gone from the list, they go with it.
 */
const rows = new MutationObserver(() => {
  const b = /** @type {HTMLElement} */ (body), t = /** @type {HTMLElement} */ (under), row = boxOf(t);
  if (row.parentNode === list && (row.localName === "tr" ? row.nextElementSibling === holder(b) : b.parentNode === row)) return;
  const again = row.parentNode === list ? t : /** @type {HTMLElement | null} */ (/** @type {Element} */ (list).querySelector(`[data-term="${CSS.escape(/** @type {string} */ (t.dataset.term))}"]`));
  if (!again || "leaving" in b.dataset) return void (t.setAttribute("aria-expanded", "false"), drop());
  // (With no motion: its style is settled while still, so it isn't taken for a new opening.)
  (b.dataset.still = ""), place(again), getComputedStyle(/** @type {Element} */ (b.firstElementChild)).opacity, delete b.dataset.still;
});
/** The list the open row is in. @type {Node | null} */
let list = null;

/**
 * A button of the page's that opens the card of series `id`, named `name`, with the page's `action` if any; the card
 * sits beside `box`, the control unless the page makes a larger thing its target. A `box` that is a table's row (`tr`
 * or `role="row"`) opens the words in the row instead.
 */
export function define(/** @type {HTMLElement} */ control, /** @type {string} */ id, /** @type {string} */ name, action = /** @type {Action | undefined} */ (undefined), box = /** @type {HTMLElement} */ (control)) {
  made(), (control.dataset.term = id), (control.dataset.name = name), control.setAttribute("aria-expanded", "false");
  if (action) actions.set(control, action);
  if (box !== control) beside.set(control, box);
  return readNear(control), control;
}
/**
 * A series' name in prose as a defined term: `name` the words shown, `id` the series it is; its card under `box` when
 * that's the block the name heads (a page's answer), not under the name's own line.
 */
export function term(/** @type {string} */ id, /** @type {string} */ name, action = /** @type {Action | undefined} */ (undefined), box = /** @type {HTMLElement | undefined} */ (undefined)) {
  const t = Object.assign(document.createElement("a"), { className: "term", href: catalogOf(id), textContent: name });
  return define(t, id, name, action, box);
}
