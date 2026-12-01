// @ts-check
// The rate page's engine: an amount as typed and as read on the other side at the live price, and the page's motions
// (digits rolling to a new value, the rows trading places).
import { BitviewClient } from "/modules/bitview-client/index.js";
import { reduced } from "/modules/motion/reduced.js";
import { parts, SATS_PER_BTC } from "/modules/bitcoin-amount/index.js";

/** @typedef {"btc" | "usd"} Side */

export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";

export const client = new BitviewClient({ baseUrl: location.origin, memCache: false, browserCache: false });

/** Digits and the point only: what an amount's text says, without its grouping. */
export const bare = (/** @type {string} */ text) => text.replace(/[^\d.]/g, "");
const toCents = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeDollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Whole dollars, as the price and the peak are written: "$60,986". @param {number} amount */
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
      canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT });
    },
  };
}

/**
 * A pasted amount: its number (with k and m read), whether it was written with a point (so "1.0" is bitcoin, as typing
 * "1." is), and the unit it names, if it names one.
 * @param {string} text
 */
function readPasted(text) {
  const t = text.toLowerCase();
  const unit = /sat/.test(t) ? "sats" : /btc|bitcoin|₿/.test(t) ? "btc" : /\$|usd|dollar/.test(t) ? "usd" : null;
  const m = t.match(/(\d[\d,\s ]*(?:\.[\d  ]*\d)?|\.\d+)\s*([km](?![a-z]))?/);
  if (!m) return null;
  let number = m[1].replace(/[\s ]/g, "");
  // (One comma not followed by three digits is a decimal comma: 0,5 BTC.)
  number = /^\d+,(\d{1,2}|\d{4,})$/.test(number) ? number.replace(",", ".") : number.replace(/,/g, "");
  const value = Number(number) * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1);
  return Number.isFinite(value) ? { value, point: number.includes(".") && !m[2], unit: /** @type {"sats" | "btc" | "usd" | null} */ (unit) } : null;
}

/** Typed bitcoin's sats: digits alone are sats, digits with a point whole bitcoin and its decimals. @param {string} raw */
const satsOf = (raw) => {
  if (!raw.includes(".")) return Number(raw || 0);
  const [int, frac] = raw.split(".");
  return Number(int || 0) * SATS_PER_BTC + Number(frac.padEnd(8, "0"));
};
/** Whether typed bitcoin can be an amount: one point, at most 8 decimals, within the 21M supply. @param {string} raw */
const fits = (raw) => {
  const [, frac, ...more] = raw.split(".");
  return !more.length && (frac ?? "").length <= 8 && satsOf(raw) <= 21e14;
};

/**
 * The two amounts: the one typed last, kept as typed, and the other read from it at the price. Bitcoin is keyed like a
 * till: digits alone are sats filling in from the right ("164282" is ₿0.00 164 282); a point makes the digits before it
 * whole bitcoin ("1." is ₿1, "0.5" half of one). So "1" is one sat and "1." one bitcoin, and neither is guessed.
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

  /** Typed dollars as digits and a point, or null when they can't be an amount: a 3rd decimal, a 14th digit. @param {string} text */
  clean(text) {
    const digits = bare(text);
    if (digits === "") return "";
    const [int, frac, ...more] = digits.split(".");
    if (more.length || (frac ?? "").length > 2) return null;
    const head = int.replace(/^0+(?=\d)/, "") || "0";
    return head.length > 13 ? null : frac === undefined ? head : `${head}.${frac}`;
  }

  /**
   * Bitcoin keyed at its end: a digit, the point, or "" to delete the last. A key on a selection or on a read amount
   * starts a new amount: what was read isn't the visitor's number to carry on (and iOS drops a selection made on focus
   * when the tap's caret lands). Returns false when the key can't land.
   * @param {string} key @param {boolean} fresh
   */
  key(key, fresh) {
    let raw = fresh || this.lead !== "btc" ? "" : this.raw;
    if (key === "") raw = raw.slice(0, -1);
    else if (key === ".") {
      if (raw.includes(".")) return false;
      raw = `${raw || "0"}.`;
    } else raw = raw === "0" ? key : raw + key;
    if (!fits(raw)) return false;
    [this.lead, this.raw] = ["btc", raw];
    return true;
  }

  /**
   * Whether typed bitcoin is whole digits that may be meant as whole bitcoin ("1" meant as ₿1), which the page offers to
   * make so. Up to 999: under $1 in sats, where people rarely mean sats, against bitcoin counts people do type; past it
   * the digits are a sats amount, and an offer of ₿164,282 at every key would only be noise.
   */
  get couldBeWhole() {
    return this.lead === "btc" && /^[1-9]\d{0,2}$/.test(this.raw);
  }

  /**
   * Takes a pasted amount: into the side its unit names, else into `into`; bitcoin with no unit is read as typed (whole
   * digits sats, a point bitcoin). Returns the side it went to, or null when it isn't an amount.
   * @param {string} text @param {Side} into
   * @returns {Side | null}
   */
  paste(text, into) {
    const read = readPasted(text);
    if (!read) return null;
    const side = read.unit === "usd" ? "usd" : read.unit ? "btc" : into;
    let raw;
    if (side === "usd") raw = read.value < 1e13 ? this.clean(String(Math.round(read.value * 100) / 100)) : null;
    else if (read.unit === "sats" || (!read.unit && !read.point)) raw = String(Math.round(read.value));
    else {
      const btc = bare(parts(Math.round(read.value * SATS_PER_BTC), "btc").number);
      raw = btc.includes(".") ? btc : `${btc}.`;
    }
    if (raw === null || (side === "btc" && !fits(raw))) return null;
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

const shake = (/** @type {HTMLElement} */ box) =>
  box.animate([{ translate: "0" }, { translate: "4px" }, { translate: "-3px" }, { translate: "0" }], { duration: 160, easing: EASE_OUT });

/**
 * Where the caret sits after an edit, as the digits and point before it (`caretAt`): typed bitcoin without a point fills
 * in from the right, so its caret is at the very end.
 * @param {Amounts} amounts
 */
export const typedEnd = (amounts) => (amounts.lead === "btc" && !amounts.raw.includes(".") ? Infinity : amounts.raw.length);

/**
 * @param {HTMLInputElement} input @param {Side} side @param {Amounts} amounts
 * @param {(edit: { side: Side, caret: number, enter: boolean }) => void} changed
 */
const pasted = (input, side, amounts, changed) =>
  input.addEventListener("paste", (e) => {
    e.preventDefault();
    const went = amounts.paste(e.clipboardData?.getData("text") ?? "", side);
    if (went) changed({ side: went, caret: typedEnd(amounts), enter: false });
  });

/**
 * The dollar amount, typed as any field: an input whose text is see-through, over a mirror that draws it (so digits can
 * dim and roll), the caret the input's own. Typing keeps the caret by the digit, a gap deleted takes the digit beside it,
 * a comma is the point (as iOS's decimal pad types it), and a pasted amount goes where its unit says.
 * @param {HTMLElement} box holding `input` and `.mirror`
 * @param {Amounts} amounts
 * @param {(edit: { side: Side, caret: number, enter: boolean }) => void} changed
 */
export function typed(box, amounts, changed) {
  const input = /** @type {HTMLInputElement} */ (box.querySelector("input"));
  const edit = (/** @type {string} */ type, /** @type {string | null} */ data) => {
    // (A key on a read amount starts a new one, as on the bitcoin side: what was read isn't the visitor's number to
    // carry on, and a price tick may have redrawn it under the selection made on focus.)
    if (amounts.lead !== "usd" && (type.startsWith("delete") || /^[\d.]$/.test(data ?? ""))) input.value = type.startsWith("delete") ? "" : (data ?? "");
    const value = input.value, at = input.selectionStart ?? value.length, shown = input.dataset.shown ?? "";
    let before = bare(value.slice(0, at)).length, edited = bare(value), raw = amounts.clean(value);
    const was = bare(shown);
    // A gap or comma deleted alone: the digit beside it goes instead.
    if (raw !== null && edited === was && value !== shown) {
      if (type === "deleteContentBackward" && before > 0) [edited, before] = [was.slice(0, before - 1) + was.slice(before), before - 1];
      else if (type === "deleteContentForward") edited = was.slice(0, before) + was.slice(before + 1);
      raw = amounts.clean(edited);
    }
    // (A typed key that isn't a digit or the point can't land, as on the bitcoin side.)
    if (type === "insertText" && !/^[\d.]$/.test(data ?? "")) raw = null;
    if (raw === null) {
      const back = Math.max(0, at - (value.length - shown.length));
      input.value = shown;
      input.setSelectionRange(back, back);
      shake(box);
      return;
    }
    [amounts.lead, amounts.raw] = ["usd", raw];
    // (Leading zeros the cleaning dropped, or the 0 it put before a point, move the caret by as many.)
    const caret = Math.min(Math.max(before + raw.length - edited.length, 0), raw.length);
    changed({ side: "usd", caret, enter: type.startsWith("insert") });
  };
  input.addEventListener("beforeinput", (e) => {
    if (e.inputType === "insertText" && e.data === ",") {
      e.preventDefault();
      input.setRangeText(".", input.selectionStart ?? 0, input.selectionEnd ?? 0, "end");
      edit("insertText", ".");
    }
  });
  input.addEventListener("input", (e) => edit(/** @type {InputEvent} */ (e).inputType ?? "insertText", /** @type {InputEvent} */ (e).data));
  pasted(input, "usd", amounts, changed);
  return input;
}

/**
 * The bitcoin amount, keyed like a till: every key lands at the typed end, whatever the caret; a selection (a read
 * amount is selected whole on focus) is replaced. Digits, the point (a comma too, as iOS's decimal pad types it) and
 * deletion only; anything that can't land shakes the row.
 * @param {HTMLElement} box holding `input` and `.mirror`
 * @param {Amounts} amounts
 * @param {(edit: { side: Side, caret: number, enter: boolean }) => void} changed
 */
export function tilled(box, amounts, changed) {
  const input = /** @type {HTMLInputElement} */ (box.querySelector("input"));
  input.addEventListener("beforeinput", (e) => {
    if (e.inputType === "insertFromPaste") return;
    e.preventDefault();
    let fresh = input.selectionStart !== input.selectionEnd;
    const keys = e.inputType.startsWith("delete") ? [""] : [...(e.data ?? "")].map((k) => (k === "," ? "." : k));
    let landed = false;
    for (const key of keys) {
      if (!/^[\d.]?$/.test(key) || !amounts.key(key, fresh)) {
        shake(box);
        break;
      }
      [fresh, landed] = [false, true];
    }
    if (landed) changed({ side: "btc", caret: typedEnd(amounts), enter: keys[0] !== "" });
  });
  pasted(input, "btc", amounts, changed);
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
