// @ts-check
// The rate page's engine: an amount as typed and as read on the other side at the live price, and the page's motions
// (digits rolling to a new value, the rows trading places).
import { BitviewClient } from "/modules/bitview-client/index.js";
import { reduced } from "/modules/bitview-motion/reduced.js";
import { parts, SATS_PER_BTC } from "/modules/bitcoin-amount/index.js";

/** @typedef {"btc" | "usd"} Side */

export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";

export const client = new BitviewClient({ baseUrl: location.origin, memCache: false, browserCache: false });

/** Digits and the point only: what an amount's text says, without its grouping. */
export const bare = (/** @type {string} */ text) => text.replace(/[^\d.]/g, "");
const toCents = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeDollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Whole dollars, as the price is written: "$60,986". @param {number} amount */
export const dollars = (amount) => `$${wholeDollars.format(amount)}`;

/**
 * The ground: the realized cap (every coin at the price it last moved, summed) over bitcoin's whole history, on a log
 * scale, rising from the foot as warm land, far out of focus. Drawn when the series or the size or scheme change, never
 * animated, at a quarter of the page's pixels: it is out of focus, so more would only cost memory. The blur is baked
 * into the canvas (the land's shadow, blurred, then coloured), not a CSS filter: WebKit blurs only the part of a filtered
 * element that is on screen, so the screen's edges faded to black there; and not the context's own filter, which Safari
 * lacks. The land runs three blurs past the sides and the foot, so the blur never fades into a rim there.
 * @param {HTMLCanvasElement} canvas
 */
export function field(canvas) {
  /** @type {number[]} */ let logs = [];
  const dark = matchMedia("(prefers-color-scheme: dark)");
  // (The blur, 64 CSS px, in canvas pixels; the land drawn a canvas-and-more away, so only its shadow lands on it.)
  const scale = 4, blurCss = 64, sigma = blurCss / scale, past = 3 * sigma;
  const draw = () => {
    if (logs.length < 2) return;
    canvas.width = Math.ceil(canvas.clientWidth / scale);
    canvas.height = Math.ceil(canvas.clientHeight / scale);
    const [w, h] = [canvas.width, canvas.height], n = logs.length, away = w + 2 * past + 3 * sigma;
    const lo = Math.min(...logs), hi = Math.max(...logs), crest = 0.4;
    const x = (/** @type {number} */ i) => (i / (n - 1)) * w, y = (/** @type {number} */ v) => h * (1 - (1 - crest) * ((v - lo) / (hi - lo || 1)));
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    // (The land is drawn far off the canvas and only its shadow lands on it: a Gaussian blur every engine draws.)
    g.shadowColor = "black";
    g.shadowBlur = 2 * sigma;
    g.shadowOffsetX = away;
    g.translate(-away, 0);
    g.beginPath();
    g.moveTo(-past, h + past);
    g.lineTo(-past, y(logs[0]));
    logs.forEach((v, i) => g.lineTo(x(i), y(v)));
    g.lineTo(w + past, y(logs[n - 1]));
    g.lineTo(w + past, h + past);
    g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowColor = "transparent";
    // (Then coloured where it landed, the land's own gradient over the blurred shape.)
    const shade = g.createLinearGradient(0, h * crest, 0, h);
    const [top, foot] = dark.matches ? ["oklch(60% 0.17 48)", "oklch(36% 0.12 42)"] : ["oklch(80% 0.13 58)", "oklch(92% 0.06 70)"];
    shade.addColorStop(0, top);
    shade.addColorStop(1, foot);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
  };
  new ResizeObserver(draw).observe(canvas);
  dark.addEventListener("change", draw);
  return {
    /** @param {number[]} realizedCap in dollars, oldest first */
    series(realizedCap) {
      logs = realizedCap.filter((v) => v > 0).map(Math.log10);
      draw();
      // (It lands after the page has painted: a whole ground of colour arriving at once would flash.)
      return canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT }).finished;
    },
  };
}

/** The point as the visitor's numbers write it. */
const DECIMAL = /** @type {string} */ (new Intl.NumberFormat().formatToParts(0.5).find((p) => p.type === "decimal")?.value);
const DECIMALS = { usd: 2, btc: 8, sats: 0 };
/** The clipboard type the page marks its own copies with, holding the side copied from: their number is written with a
 * point and never grouped. */
const PAGE_COPY = "application/x-bitview-amount";
/** The unit each word or sign written beside a pasted number names; any other word refuses the paste. @type {Record<string, "usd" | "btc" | "sats">} */
const UNIT_OF = { $: "usd", "us$": "usd", usd: "usd", dollar: "usd", dollars: "usd", "₿": "btc", btc: "btc", bitcoin: "btc", bitcoins: "btc", sat: "sats", sats: "sats", satoshi: "sats", satoshis: "sats" };
/** A pasted amount: a number, k or m, and a unit word or sign before or after it (`UNIT_OF`). The number groups
 * thousands with a space, an apostrophe or a mark, and its decimals 2-3-3 with spaces, as bitcoin is written; anything
 * else (two numbers, a sentence) is refused rather than guessed. An m joined to a word is a prefix ("msat", "mBTC"), not
 * a million. */
const PASTED =
  /^(?:(?<before>[^\d\s.,]+)\s*)?(?<number>(?:\d{1,3}(?:[\p{Zs}'’.,]\d{3})+|\d+)(?:[.,](?:\d{2}\p{Zs}\d{3}(?:\p{Zs}\d{3})?|\d+))?|[.,]\d+)\s*(?:(?<times>k|m(?![a-z]))\s*)?(?<after>[^\d\s.,]+)?$/u;

/**
 * A pasted amount's value, in the unit it names, else `into`'s.
 * @param {string} text
 * @param {Side} into
 * @returns {{ value: number, unit: "usd" | "btc" | "sats" } | null}
 */
function readPasted(text, into) {
  const m = PASTED.exec(text.replace(/\p{Cf}/gu, "").trim().toLowerCase())?.groups;
  if (!m) return null;
  const units = [m.before, m.after].filter(Boolean).map((word) => UNIT_OF[word]);
  if (units.includes(undefined) || (units.length === 2 && units[0] !== units[1])) return null;
  const unit = units[0] ?? into, number = m.number.replace(/[\p{Zs}'’]/gu, "");
  const marks = number.replace(/[^.,]/g, ""), at = Math.max(number.lastIndexOf("."), number.lastIndexOf(","));
  let point = true;
  // (Both kinds written, "1.234,56" or "1,234.56": the last is the point when it's the only one of its kind; one kind
  // written more than once only groups.)
  if (marks.length > 1) point = new Set(marks).size === 2 && marks.indexOf(number[at]) === marks.length - 1;
  // (A lone mark that could group a thousand, "1.000" with no k or m, is the point only in a unit that holds three
  // decimals or more, written as the visitor writes their point.)
  else if (!m.times && /^[1-9]\d{0,2}[.,]\d{3}$/.test(number)) point = DECIMALS[unit] >= 3 && number[at] === DECIMAL;
  else if (!marks) point = false;
  const plain = point ? `${number.slice(0, at).replace(/[.,]/g, "")}.${number.slice(at + 1)}` : number.replace(/[.,]/g, "");
  return { value: Number(plain) * (m.times === "k" ? 1e3 : m.times === "m" ? 1e6 : 1), unit };
}

/** Typed bitcoin's sats: whole bitcoin and its decimals, read from the text so no float rounds a sat. @param {string} raw */
const satsOf = (raw) => {
  const [int, frac = ""] = raw.split(".");
  return Number(int || 0) * SATS_PER_BTC + Number(frac.padEnd(8, "0"));
};

/**
 * The two amounts: the one typed last, kept as typed, and the other read from it at the price. Both are typed as any
 * amount is, digits and a point: "1" in bitcoin is ₿1, "0.00164282" is ₿0.00 164 282.
 */
export class Amounts {
  /** Dollars per bitcoin. @type {number | null} */ price = null;
  /** @type {Side} */ lead = "usd";
  /** The lead amount as typed: digits and at most one point. */ raw = "100";

  /** @returns {number | null} */
  get sats() {
    if (this.lead === "btc") return satsOf(this.raw);
    return this.price ? Math.round((Number(this.raw || 0) * SATS_PER_BTC) / this.price) : null;
  }

  /** Read dollars that round to no cent but aren't nothing (one sat): written "<$0.01", as dollars stay whole cents and
   * "$0.00" would say a sat is free. */
  get underCent() {
    return this.lead === "btc" && this.cents === 0 && (this.sats ?? 0) > 0;
  }

  /** @returns {number | null} */
  get cents() {
    if (this.lead === "usd") return Math.round(Number(this.raw || 0) * 100);
    const sats = this.sats;
    return this.price && sats !== null ? Math.round((sats * this.price) / 1e6) : null;
  }

  /**
   * A side's amount as written, without its sign: dollars as typed or to the cent (under a cent, 0.01, its sign saying
   * so: `underCent`), bitcoin always in full ("0.00 164 282", "1.50 000 000"); "" with nothing typed, null with no price
   * yet.
   * @param {Side} side
   * @returns {string | null}
   */
  text(side) {
    if (!this.raw) return "";
    if (side === "usd") {
      if (this.lead === "usd") return wholeDollars.format(Number(this.raw.split(".")[0])) + (this.raw.includes(".") ? `.${this.raw.split(".")[1]}` : "");
      const c = this.cents;
      return c === null ? null : toCents.format((this.underCent ? 1 : c) / 100);
    }
    const s = this.sats;
    return s === null ? null : parts(s, "btc", { decimals: "exact", grouped: true }).number;
  }

  /**
   * A typed amount as digits and a point, or null when it can't be one: dollars to the cent and under 14 digits,
   * bitcoin to the sat and within the 21M supply.
   * @param {Side} side @param {string} text
   */
  clean(side, text) {
    const digits = bare(text);
    if (digits === "") return "";
    const [int, frac, ...more] = digits.split(".");
    if (more.length || (frac ?? "").length > DECIMALS[side]) return null;
    const head = int.replace(/^0+(?=\d)/, "") || "0", raw = frac === undefined ? head : `${head}.${frac}`;
    return (side === "usd" ? head.length <= 13 : satsOf(raw) <= 21e14) ? raw : null;
  }

  /**
   * Takes a pasted amount: into the side its unit names, else into `into`. Returns the side it went to, or null when it
   * isn't an amount.
   * @param {string} text @param {Side} into
   * @returns {Side | null}
   */
  paste(text, into) {
    const read = readPasted(text, into);
    return read && this.#take(read.value, read.unit);
  }

  /**
   * Takes an amount the page wrote itself (its address, its copy): a plain number with "." as its point, in `unit`.
   * @param {string} number @param {"usd" | "btc" | "sats"} unit
   * @returns {Side | null}
   */
  own(number, unit) {
    return /^(?:\d+\.?\d*|\.\d+)$/.test(number) ? this.#take(Number(number), unit) : null;
  }

  /**
   * Makes `value` in `unit` the lead amount, kept to the cent or the sat. @param {number} value @param {"usd" | "btc" | "sats"} unit
   * @returns {Side | null}
   */
  #take(value, unit) {
    // (Under 1e16, past every amount either side takes, so it stringifies without an exponent.)
    if (!(value < 1e16)) return null;
    const side = unit === "usd" ? "usd" : "btc";
    const raw =
      side === "usd"
        ? this.clean("usd", String(Math.round(value * 100) / 100))
        : this.clean("btc", bare(parts(Math.round(unit === "sats" ? value : value * SATS_PER_BTC), "btc").number));
    if (!raw) return null;
    [this.lead, this.raw] = [side, raw];
    return side;
  }
}

const LINE = 1.2;
/**
 * Draws `text` into `el`, a character a span. With `roll` (1 the value went up, -1 down), each digit that changed
 * rolls: `spin`, as an odometer through every digit between (an amount moved by typing), else one step from the old
 * (the live price ticking, quiet). With `enter`, the character at that place grows in from the baseline (typed). `dim`:
 * how many characters at each end are faint.
 * @param {HTMLElement} el
 * @param {string} text
 * @param {{ roll?: number, spin?: boolean, enter?: number, dim?: [number, number] }} [how]
 */
export function drawText(el, text, { roll = 0, spin = false, enter = -1, dim = [0, 0] } = {}) {
  const was = el.dataset.text ?? "";
  el.dataset.text = text;
  // (Digits are matched by their place from the point, so 99.50 → 100.10 rolls each place, not each index.)
  const point = (/** @type {string} */ t) => (t.indexOf(".") + 1 || t.length + 1) - 1;
  const shift = point(was) - point(text), old = [...el.children];
  // (A digit still rolling never snaps: one already heading to its new character keeps its strip, and one sent elsewhere
  // starts from where it shows, read from its strip as the digit leaving, the one coming in, how far it has come, and
  // the way the strip runs.)
  const onScreen = old.map((span) => {
    const strip = /** @type {HTMLElement | null} */ (span.querySelector(".strip"));
    if (!strip) return undefined;
    const style = getComputedStyle(strip), digits = strip.textContent?.split("\n") ?? [], runs = Number(strip.dataset.runs);
    const at = -new DOMMatrix(style.transform).m42 / (parseFloat(style.fontSize) * LINE), top = Math.min(Math.floor(at), digits.length - 2);
    const [leaving, coming, come] = runs < 0 ? [digits[top + 1], digits[top], top + 1 - at] : [digits[top], digits[top + 1], at - top];
    return { leaving, coming, come, runs };
  });
  const spans = [...text].map((ch, i) => {
    const kept = onScreen[i + shift] && was[i + shift] === ch ? old[i + shift] : undefined;
    const span = kept ?? document.createElement("span");
    span.className = `${i < dim[0] || i >= text.length - dim[1] ? "ch dim" : "ch"}${kept ? " rolling" : ""}`;
    if (!kept) span.textContent = ch;
    return span;
  });
  el.replaceChildren(...spans);
  if ((!roll && enter < 0) || reduced()) {
    if (roll && !spin && was !== text) el.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 160, easing: EASE_OUT });
    return;
  }
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = spans[i], ch = text[i], now = onScreen[i + shift], prev = was[i + shift];
    if (!/\d/.test(ch) || span === old[i + shift]) continue;
    if (i === enter) {
      span.style.transformOrigin = "0 85%";
      span.animate([{ opacity: 0, transform: "scale(0.5)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE_OUT });
    } else if (roll && !now && prev === undefined) {
      span.animate([{ opacity: 0, transform: `translateY(${0.3 * roll}em)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: EASE_OUT });
    } else if (roll && (now || (prev !== ch && /\d/.test(prev)))) {
      // A strip of digits from the old to the new, stepping the way the value went (9 → 0 rising), slid past: a spin
      // through every digit between, a tick in one step. One caught mid-roll starts with the two digits it shows, in the
      // way it now goes, from the very spot.
      const to = Number(ch);
      const path = (/** @type {number} */ from) =>
        spin ? Array.from({ length: (((roll * (to - from)) % 10) + 10) % 10 + 1 }, (_, k) => (from + roll * k + 10) % 10) : from === to ? [to] : [from, to];
      const back = !!now && now.runs !== roll, come = !now ? 0 : back ? 1 - now.come : now.come;
      const digits = !now ? path(Number(prev)) : [Number(back ? now.coming : now.leaving), ...path(Number(back ? now.leaving : now.coming))];
      const steps = digits.length - 1;
      const strip = document.createElement("i");
      strip.className = "strip";
      strip.dataset.runs = String(roll);
      strip.textContent = (roll > 0 ? digits : digits.reverse()).join("\n");
      span.classList.add("rolling");
      span.replaceChildren(strip, ch);
      const end = roll > 0 ? -steps * LINE : 0, start = roll > 0 ? -come * LINE : -(steps - come) * LINE;
      strip
        .animate([{ transform: `translateY(${start}em)` }, { transform: `translateY(${end}em)` }], { duration: spin ? 300 : 220, easing: EASE_OUT, fill: "both" })
        .finished.then(
          () => (span.classList.remove("rolling"), strip.remove()),
          () => {},
        );
    }
  }
}

/**
 * Moves each element from where it showed before `change` to where it lies after, as one motion from where it is now
 * (so a second swap mid-flight turns back from the spot on screen), dipping as the rows cross.
 * @param {HTMLElement[]} els
 * @param {() => void} change
 */
export function flip(els, change) {
  const before = els.map((el) => ({ top: el.getBoundingClientRect().top, opacity: getComputedStyle(el).opacity }));
  for (const el of els) for (const a of el.getAnimations()) a.cancel();
  change();
  els.forEach((el, i) => {
    if (reduced()) return void el.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 200, easing: EASE_OUT });
    const dy = before[i].top - el.getBoundingClientRect().top;
    el.animate(
      [
        { transform: `translateY(${dy}px)`, opacity: before[i].opacity },
        { transform: `translateY(${dy / 2}px) scale(0.96)`, opacity: 0.5, offset: 0.5 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 300, easing: EASE_IN_OUT },
    );
  });
}

/**
 * Runs `act` as `button` is pressed, and keeps the focus where it is. A finger acts as it lands: on the iPhone, after a
 * delete, a touch over the caret's column is held by the text's own gestures and its release only arrives with the next
 * touch. A tap makes no click: its click goes to the likeliest target near the finger (WebKit's touch adjustment), next
 * to an amount that is the amount, which it would focus. The keyboard's click, which has no pointer, acts.
 * @param {HTMLElement} button @param {() => void} act
 */
export function pressed(button, act) {
  button.addEventListener("pointerdown", (press) => {
    if (press.button !== 0) return;
    press.preventDefault();
    act();
  });
  button.addEventListener("touchend", (end) => end.preventDefault());
  button.addEventListener("click", (click) => click.detail === 0 && act());
}

/** Whether a typed comma is the point: on a touch-only device, whose decimal pad has the one point key its region
 * writes, and wherever the visitor's numbers write the point so; elsewhere it is refused, as any key that isn't a digit
 * or the point (the amount draws its own grouping). */
const commaIsPoint = () => !matchMedia("(any-pointer: fine)").matches || DECIMAL === ",";

const shake = (/** @type {HTMLElement} */ box) =>
  box.animate([{ translate: "0" }, { translate: "4px" }, { translate: "-3px" }, { translate: "0" }], { duration: 160, easing: EASE_OUT });

/**
 * An amount, typed as any field: an input whose text is see-through, over a mirror that draws it (so digits can dim and
 * roll), the caret and selection the input's own. Typing keeps the caret by the digit, a gap deleted takes the digit
 * beside it, a comma is the point where the visitor means it so (`commaIsPoint`), and a pasted amount goes where its unit says.
 * @param {HTMLElement} box holding `input` and `.mirror`
 * @param {Side} side
 * @param {Amounts} amounts
 * @param {(edit: { side: Side, caret: number, enter: boolean }) => void} changed
 */
export function typed(box, side, amounts, changed) {
  const input = /** @type {HTMLInputElement} */ (box.querySelector("input"));
  const edit = (/** @type {string} */ type, /** @type {string | null} */ data) => {
    // (A key on an amount read at the price starts a new one, wherever the caret: what was read isn't the visitor's
    // number to edit, and iOS drops the selection made on entry when its tap's caret lands. A cut takes only what it cut.)
    const digitOrPoint = /^[\d.]$/.test(data ?? "");
    const fresh = type === "deleteByCut" ? null : type.startsWith("delete") ? "" : digitOrPoint ? data : null;
    if (amounts.lead !== side && fresh !== null) input.value = fresh;
    const value = input.value, at = input.selectionStart ?? value.length, shown = input.dataset.shown ?? "";
    let before = bare(value.slice(0, at)).length, edited = bare(value), raw = amounts.clean(side, value);
    const was = bare(shown);
    // A gap or comma deleted alone: the digit beside it goes instead.
    if (raw !== null && edited === was && value !== shown) {
      if (type === "deleteContentBackward" && before > 0) [edited, before] = [was.slice(0, before - 1) + was.slice(before), before - 1];
      else if (type === "deleteContentForward") edited = was.slice(0, before) + was.slice(before + 1);
      raw = amounts.clean(side, edited);
    }
    // (A typed key that isn't a digit or the point can't land.)
    if (type === "insertText" && !digitOrPoint) raw = null;
    if (raw === null) {
      const back = Math.max(0, at - (value.length - shown.length));
      input.value = shown;
      input.setSelectionRange(back, back);
      shake(box);
      return;
    }
    [amounts.lead, amounts.raw] = [side, raw];
    // (Leading zeros the cleaning dropped, or the 0 it put before a point, move the caret by as many.)
    const caret = Math.min(Math.max(before + raw.length - edited.length, 0), raw.length);
    changed({ side, caret, enter: type.startsWith("insert") });
  };
  const point = (/** @type {Event} */ e) => {
    e.preventDefault();
    input.setRangeText(".", input.selectionStart ?? 0, input.selectionEnd ?? 0, "end");
    edit("insertText", ".");
  };
  // (A numpad's decimal key is the point whatever it types: European layouts type "," there.)
  input.addEventListener("keydown", (e) => e.code === "NumpadDecimal" && e.key === "," && point(e));
  input.addEventListener("beforeinput", (e) => e.inputType === "insertText" && e.data === "," && commaIsPoint() && point(e));
  input.addEventListener("input", (e) => edit(/** @type {InputEvent} */ (e).inputType ?? "insertText", /** @type {InputEvent} */ (e).data));
  // (A copy or cut is the bare number, without the grouping, so it pastes into a wallet or a sum as one; a selection
  // with no digit in it is copied as the browser would.)
  for (const kind of /** @type {const} */ (["copy", "cut"]))
    input.addEventListener(kind, (e) => {
      const from = input.selectionStart ?? 0, to = input.selectionEnd ?? 0, number = bare(input.value.slice(from, to));
      if (!/\d/.test(number) || !e.clipboardData) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", number);
      e.clipboardData.setData(PAGE_COPY, side);
      if (kind === "cut") {
        input.setRangeText("", from, to, "end");
        edit("deleteByCut", null);
      }
    });
  input.addEventListener("paste", (e) => {
    e.preventDefault();
    const text = e.clipboardData?.getData("text") ?? "", copiedFrom = e.clipboardData?.getData(PAGE_COPY);
    // (The page's own copy goes back to the side it came from, as written.)
    const went = copiedFrom === "btc" || copiedFrom === "usd" ? amounts.own(text, copiedFrom) : amounts.paste(text, side);
    if (went) changed({ side: went, caret: amounts.raw.length, enter: false });
    else shake(box);
  });
  return input;
}

/** Where the caret goes in `text` to sit after its `n`th digit or point. @param {string} text @param {number} n */
export function caretAt(text, n) {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i++) if (/[\d.]/.test(text[i]) && ++seen === n) return i + 1;
  return text.length;
}

/** Shrinks an amount's type to fit the room it has, never past its own size. @param {HTMLElement} box @param {HTMLElement} mirror */
export function fit(box, mirror) {
  box.style.fontSize = "";
  const base = parseFloat(getComputedStyle(box).fontSize);
  const natural = mirror.offsetLeft + mirror.scrollWidth;
  box.style.fontSize = `${Math.max(base * 0.45, Math.min(base, (base * box.clientWidth) / Math.max(natural, 1)))}px`;
}
