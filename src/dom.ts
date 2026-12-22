import {
  DEFAULT_MOTION,
  curveTiming,
  type GlyphMotion,
  type Diff,
  diff,
  rollsUp,
  springEasing,
  staggerDelay,
  type MotionConfig,
  type Trend,
} from "./core";

export type NumericTextOptions = Partial<Pick<MotionConfig, "duration" | "stagger">> & {
  /** Replace the fitted per-property curves (advanced). */
  motion?: Partial<Pick<MotionConfig, "exit" | "enter">>;
  /** Which way digits roll. `auto` compares the numeric values. */
  trend?: Trend;
  /** Format numbers with `Intl.NumberFormat`. */
  format?: Intl.NumberFormatOptions;
  locale?: string | string[];
  /** Respect `prefers-reduced-motion` (default true). */
  respectReducedMotion?: boolean;
  /** Let long text wrap at its container's edge, instead of staying on one line (default false). */
  wrap?: boolean;
  /** Glyphs start to move. Not called when the text just swaps. */
  onRollStart?(detail: { from: string; to: string }): void;
  /** An update is done and the element holds plain text again. `animated` is false when it just swapped. */
  onRollEnd?(detail: { value: string; animated: boolean }): void;
};

export type NumericTextHandle = {
  /** Change the text; animates from the current value. */
  update(value: string | number): void;
  /** Change the text without animating. */
  set(value: string | number): void;
  readonly value: string;
  /** Update motion/format options. An explicit `undefined` resets one to its default. */
  configure(options: NumericTextOptions): void;
  /** Stop, leave plain text and undo the inline style. Later updates just swap the text. */
  destroy(): void;
};

/** Where a glyph sits, in the host's own px: `y` is the top of its line, 0 for the first one. */
type Box = { x: number; y: number };

type Measured = { boxes: Box[]; width: number; height: number };

/** An element in the glyph layer: one rolling glyph, or a run of unchanged ones (`n` graphemes from `i`). */
type Item = { el: HTMLElement; i: number; n: number; entering: boolean; slides: Slide[]; anims: Animation[] };

type Slide = { dx: number; dy: number; anim: Animation };

type Timing = ReturnType<typeof curveTiming>;

/** A transition waiting for the next flush. */
type Job = {
  host: HTMLElement;
  /** What to animate, or null when there's nothing to see: the text swaps instead. */
  plan(visible: boolean): Diff | null;
  /** Whether the text wraps, so it can only be measured in place. */
  wraps(): boolean;
  /** Puts plain text in the host's flow to measure it; `null` ends that. */
  lay(text: string | null): HTMLElement | null;
  play(d: Diff, a: Measured, b: Measured): void;
};

// Updates made in the same tick are measured together: one layout pass for all of
// them, instead of one per element.
const queue = new Set<Job>();

const HIDDEN = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;";

function flush() {
  const jobs = [...queue];
  queue.clear();
  // Off-screen updates are the cheapest ones: they stop here.
  const seen = jobs.map((job) => onScreen(job.host));
  const work = jobs.flatMap((job, i) => {
    const d = job.plan(seen[i]!);
    if (!d) return [];
    const { host } = job;
    const wraps = job.wraps();
    const probe = (parts: string[]) => host.appendChild(span(`${HIDDEN}white-space:pre`, parts.join("")));
    const els = wraps ? [job.lay(d.from.join(""))!] : [probe(d.from), probe(d.to)];
    // client rects include ancestor transforms (a zoomed canvas, a scaled preview); this ruler tells by how much.
    // Last, since laying out wrapped text empties the host
    const ruler = host.appendChild(span(`${HIDDEN}width:100px;height:0`));
    return [{ job, d, wraps, ruler, els, sizes: [] as Measured[] }];
  });
  const range = document.createRange();
  const read = (w: (typeof work)[number], el: HTMLElement) =>
    w.sizes.push(measure(el, w.sizes.length ? w.d.to : w.d.from, range, w.ruler.getBoundingClientRect().width / 100, w.wraps));
  for (const w of work) for (const el of w.els) read(w, el);
  // wrapped text takes a second pass, with the new text in place
  const wrapped = work.filter((w) => w.wraps);
  for (const w of wrapped) w.els = [w.job.lay(w.d.to.join(""))!];
  for (const w of wrapped) read(w, w.els[0]!);
  for (const w of work) {
    w.ruler.remove();
    if (w.wraps) w.job.lay(null);
    else for (const el of w.els) el.remove();
  }
  for (const w of work)
    try {
      w.job.play(w.d, w.sizes[0]!, w.sizes[1]!);
    } catch (e) {
      // (a broken `motion` option, say) show the text anyway, and don't take the others down
      w.job.plan(false);
      reportError(e);
    }
}

function onScreen(host: HTMLElement): boolean {
  if (document.visibilityState === "hidden") return false;
  const r = host.getBoundingClientRect();
  // no box of its own (empty text, display: contents): can't tell
  if (!r.width && !r.height) return true;
  return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

function span(css: string, text?: string): HTMLElement {
  const el = document.createElement("span");
  el.style.cssText = css;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Reads every glyph's box. `k` is the scale of the client rects, 0 when the host isn't rendered. */
function measure(el: HTMLElement, parts: string[], range: Range, k: number, wraps: boolean): Measured {
  if (!k) return { boxes: [], width: 0, height: 0 };
  const origin = el.getBoundingClientRect();
  const node = el.firstChild;
  let i = 0;
  const rects = parts.map((g) => {
    range.setStart(node!, i);
    range.setEnd(node!, (i += g.length));
    return range.getBoundingClientRect();
  });
  // Lines: glyphs of a fallback font (emoji) sit a little higher or lower than their neighbours,
  // so a line's top is read from a glyph as tall as the first one, if it has any.
  const tall = rects[0]?.height ?? 0;
  const tops: number[] = [];
  const middles: number[] = [];
  let line = 0;
  const lines = rects.map((r, n) => {
    const middle = r.top + r.height / 2;
    if (n && (parts[n - 1] === "\n" || (wraps && r.width > 0 && middle - (middles[line] ?? middle) > r.height * 0.4))) line++;
    middles[line] ??= middle;
    if (Math.abs(r.height - tall) < 0.5) tops[line] ??= r.top;
    return line;
  });
  const top = (n: number) => ((tops[n] ?? middles[n]! - tall / 2) - (tops[0] ?? origin.top)) / k;
  let { left, right } = origin;
  if (wraps) {
    // spaces at the end of a wrapped line hang outside it
    const ink = rects.filter((_, n) => /\S/.test(parts[n]!));
    left = Math.min(...ink.map((r) => r.left));
    right = Math.max(...ink.map((r) => r.right));
    if (!ink.length) left = right = origin.left;
  }
  return {
    boxes: rects.map((r, n) => ({ x: (r.left - left) / k, y: top(lines[n]!) })),
    width: (right - left) / k,
    height: rects.length ? top(line) : 0,
  };
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

let supported: boolean | undefined;
/** `linear()` easing and the individual transform properties: without them the text just swaps. */
const canAnimate = () =>
  (supported ??=
    typeof CSS !== "undefined" &&
    !!CSS.supports?.("transition-timing-function", "linear(0,1)") &&
    CSS.supports("translate", "1px") &&
    "animate" in Element.prototype);

const formatters = new Map<string, Intl.NumberFormat>();

export function formatValue(value: string | number, { locale, format }: NumericTextOptions): string {
  if (typeof value !== "number") return String(value);
  const key = JSON.stringify([locale, format]);
  let f = formatters.get(key);
  if (!f) {
    if (formatters.size > 64) formatters.clear();
    formatters.set(key, (f = new Intl.NumberFormat(locale, format)));
  }
  return f.format(value);
}

/** Source line breaks collapse to a space in HTML, but would show up under `white-space: pre`. */
const clean = (text: string | null) => (text?.includes("\n") ? text.replace(/\s*\n\s*/g, " ").trim() : (text ?? ""));

const PROPS: { [K in keyof GlyphMotion]: (v: number) => Keyframe } = {
  y: (v) => ({ translate: `0 ${v}em` }),
  scale: (v) => ({ scale: String(v) }),
  blur: (v) => ({ filter: `blur(${Math.max(0, v)}em)` }),
  opacity: (v) => ({ opacity: Math.min(1, Math.max(0, v)) }),
};
const KEYS = Object.keys(PROPS) as (keyof GlyphMotion)[];

/** Leaving glyphs kept per element when updates arrive faster than they can fade; the oldest go first. */
const MAX_LEAVING = 64;

/**
 * Animate an element's text like SwiftUI's `.contentTransition(.numericText())`.
 * The element keeps plain text between animations (SSR, selection and
 * kerning all stay normal); glyphs are split only while moving.
 */
export function createNumericText(host: HTMLElement, options: NumericTextOptions = {}): NumericTextHandle {
  let opts: NumericTextOptions = { ...options };
  // `shown` is the text on screen (or being rolled to); `current` the latest one asked for
  let shown = clean(host.textContent);
  let current = shown;
  // the values when given as numbers: compared directly for the roll direction,
  // since parsing formatted text back is ambiguous ("1.234 €")
  let shownNumber: number | null = null;
  let currentNumber: number | null = null;
  let dead = false;
  // what this last wrote to the host; anything else came from outside
  let written: string | null = null;

  // only while animating
  let stage: { root: HTMLElement; box: HTMLElement; strut: HTMLElement; layer: HTMLElement } | null = null;
  let items: Item[] = [];
  let leaving: Item[] = [];
  let widths: Slide[] = [];
  let heights: Slide[] = [];
  let laid: HTMLElement | null = null;
  const anims = new Set<Animation>();

  const { whiteSpace, display } = host.style;
  const write = (text: string) => {
    written = text;
    if (host.textContent !== text || host.firstElementChild) host.textContent = text;
  };
  const restText = () => (host.textContent === written ? written : clean(host.textContent));
  const style = () => {
    host.style.whiteSpace = opts.wrap ? "pre-wrap" : "pre";
    // text that starts half-way along a line can't be moved as one box
    if (opts.wrap && host.isConnected && getComputedStyle(host).display === "inline") host.style.display = "inline-block";
  };
  write(shown);
  style();

  const ended = (animated: boolean) => {
    const value = shown;
    queueMicrotask(() => !dead && opts.onRollEnd?.({ value, animated }));
  };

  /** Ends every animation and goes back to plain text. */
  const settle = () => {
    for (const a of anims) {
      a.onfinish = null;
      a.cancel();
    }
    anims.clear();
    items = [];
    leaving = [];
    widths = [];
    heights = [];
    // leave the host alone if someone replaced its content meanwhile
    if (stage?.root.parentNode === host) write(shown);
    stage = null;
  };

  const swap = () => {
    queue.delete(job);
    shown = current;
    shownNumber = currentNumber;
    settle();
    write(shown);
  };
  const skip = () => {
    swap();
    ended(false);
  };

  const reduced = () =>
    opts.respectReducedMotion !== false &&
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  const track = (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions, done?: () => void) => {
    const a = el.animate(frames, timing);
    anims.add(a);
    a.onfinish = () => {
      anims.delete(a);
      done?.();
      if (!anims.size) {
        settle();
        ended(true);
      }
    };
    return a;
  };

  const drop = (item: Item) => {
    for (const a of item.anims) {
      a.onfinish = null;
      a.cancel();
      anims.delete(a);
    }
    item.el.remove();
  };

  const job: Job = {
    host,
    plan(visible) {
      if (!visible || !host.isConnected) return skip(), null;
      return diff(shown, current);
    },
    wraps() {
      // (it may have been detached when created)
      if (opts.wrap) style();
      return !!opts.wrap;
    },
    lay(text) {
      if (text === null) laid?.remove();
      else if (laid) laid.textContent = text;
      else {
        if (stage) stage.root.style.display = "none";
        else host.textContent = "";
        return (laid = host.appendChild(span("", text)));
      }
      if (text !== null) return laid;
      if (stage) stage.root.style.display = "";
      return (laid = null);
    },
    play(d, a, b) {
      // not rendered (display: none): nothing to see
      if (!a.width && !b.width) return skip();

      const duration = opts.duration ?? DEFAULT_MOTION.duration;
      const stagger = opts.stagger ?? DEFAULT_MOTION.stagger;
      const k = duration / DEFAULT_MOTION.duration;
      const trend = opts.trend ?? "auto";
      const up =
        shownNumber !== null && currentNumber !== null && trend === "auto"
          ? currentNumber >= shownNumber
          : rollsUp(shown, current, trend);
      const dir = up ? 1 : -1;
      const from = shown;
      shown = current;
      shownNumber = currentNumber;

      // every glyph shares these; only its delay differs
      const exit = opts.motion?.exit ?? DEFAULT_MOTION.exit;
      const enter = opts.motion?.enter ?? DEFAULT_MOTION.enter;
      const fade = curveTiming(exit.opacity, k);
      // a leaving glyph is done once it's invisible
      const cut = (fade.ms + fade.delay) / 1000;
      const exitTimings = KEYS.map((p) => curveTiming(exit[p], k, cut));
      const enterTimings = KEYS.map((p) => curveTiming(enter[p], k));
      // layout (width, kept glyphs) follows SwiftUI's default spring
      const { easing, seconds } = springEasing(duration, 0);

      if (stage?.root.parentNode !== host) {
        settle();
        // root > box > strut + layer. The box is what gets measured and moved, so the host's own
        // display, position, padding, size and alignment all keep working.
        const root = span("");
        const box = span("display:inline-block;position:relative;margin:0;padding:0;white-space:pre");
        // the strut is real text: it holds the baseline, and it's what screen readers get
        const strut = span("opacity:0");
        const layer = span("position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none");
        layer.setAttribute("aria-hidden", "true");
        box.append(strut, layer);
        root.append(box);
        host.replaceChildren(root);
        stage = { root, box, strut, layer };
      }
      const { box, strut, layer } = stage!;
      // wrapped lines are broken where the browser broke them
      strut.textContent = d.to.map((g, i) => (i && d.to[i - 1] !== "\n" && b.boxes[i]!.y > b.boxes[i - 1]!.y ? `\n${g}` : g)).join("") || "\u200b";
      // several lines grow and shrink downwards
      box.style.verticalAlign = a.height || b.height ? "top" : "";

      const place = (text: string, x: number, y: number, i: number, n: number, entering: boolean): Item => {
        const el = span(`position:absolute;top:${y}px;left:${x}px;display:inline-block;white-space:pre${entering ? ";will-change:translate,scale,opacity,filter" : ""}`, text);
        layer.append(el);
        return { el, i, n, entering, slides: [], anims: [] };
      };

      /**
       * Moves something by `dx`, `dy` px and lets it spring back to its new place. Added on top of any
       * slide still running, so a change mid-way keeps its position and speed.
       */
      const slide = (
        el: HTMLElement,
        prop: "translate" | "marginRight" | "marginBottom",
        dx: number,
        dy: number,
        slides: Slide[],
        over: boolean,
        at?: Animation,
      ) => {
        const frame = (x: number, y: number) => ({ [prop]: prop === "translate" ? `${x}px ${y}px` : `${x}px` });
        // `at`: carry on a slide from the element this one was split from
        const t = at?.effect!.getTiming();
        const anim = track(el, [frame(dx, dy), frame(0, 0)], {
          duration: t ? Number(t.duration) : seconds * 1000,
          easing: t?.easing ?? easing,
          composite: over || slides.length ? "add" : "replace",
        });
        if (at) anim.currentTime = at.currentTime;
        slides.push({ dx, dy, anim });
        return anim;
      };
      const running = (slides: Slide[]) => slides.filter((s) => s.anim.playState !== "finished");

      const roll = (item: Item, timings: Timing[], delay: number, done?: () => void) => {
        // Already moving: leave out the start keyframe, so the glyph blends from wherever the
        // animations underneath have got it to, as SwiftUI does.
        const moving = item.entering ? item.anims.length > 0 : item.slides.length > 0;
        timings.forEach((t, n) => {
          const p = KEYS[n]!;
          const sign = p === "y" ? dir : 1;
          const to = PROPS[p](sign * t.to);
          item.anims.push(
            track(
              item.el,
              moving ? [to] : [PROPS[p](sign * t.from), to],
              { duration: t.ms, delay: t.delay + delay, easing: t.easing, fill: "both" },
              p === "opacity" ? done : undefined,
            ),
          );
        });
      };

      // changed range for the stagger: Apple starts each glyph by its left edge, the first
      // changed one at 0, the last one `stagger` seconds later
      const endA = d.from.length - d.suffix;
      const endB = d.to.length - d.suffix;
      const xs = [...a.boxes.slice(d.prefix, endA), ...b.boxes.slice(d.prefix, endB)].map((g) => g.x);
      const lo = Math.min(...xs);
      const hi = Math.max(...xs);
      // the same place, give or take kerning, isn't a range to stagger over
      const delayAt = (x: number) => (hi - lo < 1 ? 0 : staggerDelay(x, lo, hi, stagger) * 1000);

      const left = (m: Measured, from: number, to: number) => Math.min(...m.boxes.slice(from, to).map((g) => g.x));
      /** Where a glyph of the old text goes in the new one, or -1. */
      const goes = (i: number) => (i < d.prefix ? i : i >= endA ? i - endA + endB : -1);
      const dx = (i: number) => a.boxes[i]!.x - b.boxes[goes(i)]!.x;
      const dy = (i: number) => a.boxes[i]!.y - b.boxes[goes(i)]!.y;
      const rtl = RTL.test(from) || RTL.test(current);
      const letter = (i: number) => /^[\p{L}\p{M}]/u.test(d.from[i]!);
      /** Unchanged neighbours that move together stay in one element. */
      const together = (s: number, e: number) =>
        goes(e) === goes(s) + e - s &&
        a.boxes[e]!.y === a.boxes[s]!.y &&
        Math.abs(dx(e) - dx(s)) < 0.1 &&
        Math.abs(dy(e) - dy(s)) < 0.1 &&
        // right-to-left text puts spaces and signs by what's around them, so only letters can leave together
        (!rtl || (letter(s) && letter(e)));

      const next: Item[] = [];
      const exits: [Item, number][] = [];
      // at rest, the old text is a single run that has no element yet
      const old: (Omit<Item, "el"> & { el?: HTMLElement })[] = items.length
        ? items
        : [{ i: 0, n: d.from.length, entering: false, slides: [], anims: [] }];
      for (const item of old) {
        const end = item.i + item.n;
        let kept = false;
        for (let s = item.i; s < end; ) {
          const to = goes(s);
          let e = s + 1;
          if (to >= 0) while (e < end && together(s, e)) e++;
          // nothing to draw
          if (!d.from.slice(s, e).join("").trim()) {
            s = e;
            continue;
          }
          let piece = item as Item;
          if (item.el && e - s === item.n) kept = true;
          else {
            piece = place(d.from.slice(s, e).join(""), left(a, s, e), a.boxes[s]!.y, s, e - s, false);
            for (const old of running(item.slides))
              piece.anims.push(slide(piece.el, "translate", old.dx, old.dy, piece.slides, false, old.anim));
          }
          if (to < 0) exits.push([piece, a.boxes[s]!.x]);
          else {
            piece.i = to;
            piece.el.style.left = `${left(b, to, to + e - s)}px`;
            piece.el.style.top = `${b.boxes[to]!.y}px`;
            piece.slides = running(piece.slides);
            if (Math.abs(dx(s)) > 0.01 || Math.abs(dy(s)) > 0.01)
              piece.anims.push(slide(piece.el, "translate", dx(s), dy(s), piece.slides, piece.entering));
            next.push(piece);
          }
          s = e;
        }
        if (item.el && !kept) drop(item as Item);
      }

      for (const [item, x] of exits) {
        leaving.push(item);
        roll(item, exitTimings, delayAt(x), () => {
          leaving = leaving.filter((l) => l !== item);
          drop(item);
        });
      }
      // (never this change's own, however long the text)
      while (leaving.length > Math.max(MAX_LEAVING, exits.length)) drop(leaving.shift()!);

      for (let i = d.prefix; i < endB; i++) {
        if (!d.to[i]!.trim()) continue;
        const item = place(d.to[i]!, b.boxes[i]!.x, b.boxes[i]!.y, i, 1, true);
        roll(item, enterTimings, delayAt(b.boxes[i]!.x));
        next.push(item);
      }
      items = next;

      // the box takes its final width at once; the margin makes up the difference (it can be
      // negative, and it can be added to one that's still running)
      const dw = a.width - b.width;
      box.style.width = `${b.width}px`;
      widths = running(widths);
      if (Math.abs(dw) > 0.01) slide(box, "marginRight", dw, 0, widths, false);
      const dh = a.height - b.height;
      heights = running(heights);
      if (Math.abs(dh) > 0.01) slide(box, "marginBottom", dh, 0, heights, false);
      opts.onRollStart?.({ from, to: current });
      // only spaces changed: nothing moves
      if (!anims.size) {
        settle();
        ended(true);
      }
    },
  };

  const ask = (value: string | number) => {
    if (!stage && !queue.has(job)) {
      // at rest the host's own text is the truth
      const text = restText();
      if (text !== shown) shownNumber = null;
      shown = text;
    }
    current = formatValue(value, opts);
    currentNumber = typeof value === "number" ? value : null;
  };

  return {
    update(value) {
      ask(value);
      if (current === shown) {
        queue.delete(job);
        shownNumber = currentNumber;
      } else if (dead || !host.isConnected || !((opts.duration ?? 1) > 0) || reduced() || !canAnimate()) skip();
      else {
        if (!queue.size) queueMicrotask(flush);
        queue.add(job);
      }
    },
    set(value) {
      ask(value);
      swap();
    },
    get value() {
      return stage || queue.has(job) ? current : restText();
    },
    configure(next) {
      const { wrap } = opts;
      opts = { ...opts, ...next };
      if (!dead && opts.wrap !== wrap) style();
    },
    destroy() {
      if (dead) return;
      if (queue.has(job)) swap();
      else settle();
      dead = true;
      host.style.whiteSpace = whiteSpace;
      host.style.display = display;
    },
  };
}
