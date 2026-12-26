import {
  DEFAULT_MOTION,
  type curveTiming,
  spring,
  type GlyphMotion,
  type Diff,
  diff,
  rollsUp,
  motionTimings,
  KEYS,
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
type Item = { el: HTMLElement; i: number; n: number; visibleAt?: number; slides: Slide[]; anims: Animation[] };

// dx/dy are displacement in px or velocity divided by angular frequency.
type Slide = { dx: number; dy: number; anim: Animation; duration: number; velocity: boolean };

type Timing = ReturnType<typeof curveTiming>;

type Plan = Diff & { wraps?: boolean; numeric?: Set<number> };

/** A transition waiting for the next flush. */
type Job = {
  host: HTMLElement;
  /** What to animate, or null when there's nothing to see: the text swaps instead. */
  plan(visible: boolean): Plan | null;
  /** Puts plain text in the host's flow to measure it; `null` ends that. */
  lay(text: string | null): HTMLElement | null;
  play(d: Diff, a: Measured, b: Measured): void;
};

// Updates made in the same tick are measured together: one layout pass for all of
// them, instead of one per element.
const queue = new Set<Job>();

const HIDDEN = "position:absolute;left:0;top:0;visibility:hidden;text-indent:0;";

// Share parsed effects for equal slides within a batch only. The templates
// have no target and are discarded after the flush.
const slideTemplates = new Map<string, KeyframeEffect>();

function flush() {
  const jobs = [...queue];
  queue.clear();
  // Off-screen updates are the cheapest ones: they stop here.
  const seen = jobs.map((job) => onScreen(job.host));
  const work = jobs.flatMap((job, i) => {
    const d = job.plan(seen[i]!);
    if (!d) return [];
    const { host } = job;
    const wraps = !!d.wraps;
    // A 100px ruler gives the ancestor scale. Attach the probes inside
    // it so all the measuring nodes enter and leave the host together.
    const ruler = span(HIDDEN + "width:100px;height:0");
    const probe = (parts: string[]) => ruler.appendChild(span("position:absolute;white-space:pre", parts.join("")));
    const els = wraps ? [job.lay(d.from.join(""))!] : [probe(d.from), probe(d.to)];
    host.appendChild(ruler);
    return [{ job, d, wraps, ruler, els, sizes: [] as Measured[], scale: 0 }];
  });
  if (!work.length) return;
  const range = document.createRange();
  const read = (w: (typeof work)[number], el: HTMLElement) =>
    w.sizes.push(measure(el, w.sizes.length ? w.d.to : w.d.from, range, w.scale, w.wraps, w.d));
  for (const w of work) {
    w.scale = w.ruler.getBoundingClientRect().width / 100;
    for (const el of w.els) read(w, el);
  }
  // wrapped text takes a second pass, with the new text in place
  const wrapped = work.filter((w) => w.wraps);
  for (const w of wrapped) w.els = [w.job.lay(w.d.to.join(""))!];
  for (const w of wrapped) read(w, w.els[0]!);
  for (const w of work) {
    w.ruler.remove();
    if (w.wraps) w.job.lay(null);
  }
  for (const w of work)
    try {
      w.job.play(w.d, w.sizes[0]!, w.sizes[1]!);
    } catch (e) {
      // (a broken `motion` option, say) show the text anyway, and don't take the others down
      w.job.plan(false);
      if (typeof reportError === "function") reportError(e);
      else console.error(e);
    }
  slideTemplates.clear();
}

function onScreen(host: HTMLElement): boolean {
  if (document.visibilityState === "hidden") return false;
  const r = host.getBoundingClientRect();
  // no box of its own (empty text, display: contents): can't tell
  if (!r.width && !r.height) return true;
  return !clipped.has(host) && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

function span(css: string, text?: string): HTMLElement {
  const el = document.createElement("span");
  el.style.cssText = css;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Reads every glyph's box. `k` is the scale of the client rects, 0 when the host isn't rendered. */
function measure(el: HTMLElement, parts: string[], range: Range, k: number, wraps: boolean, d: Plan): Measured {
  if (!k) return { boxes: [], width: 0, height: 0 };
  const origin = el.getBoundingClientRect();
  const node = el.firstChild;
  // Read the changed digits and the first digit of each retained run.
  // Suffix positions count from the right so insertions preserve them.
  if (d.numeric) {
    let box = { x: 0, y: 0 };
    const boxes = parts.map((_, i) => {
      if (i && ((i >= d.prefix && i <= parts.length - d.suffix) ||
          d.numeric!.has(i < d.prefix ? i : i - parts.length))) {
        range.setStart(node!, i);
        range.setEnd(node!, i + 1);
        box = { x: (range.getBoundingClientRect().left - origin.left) / k, y: 0 };
      }
      return box;
    });
    return { boxes, width: origin.width / k, height: 0 };
  }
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

const NUMBER = /^\d+(?:[.,]\d+)*$/;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

// Older WAAPI engines can play the same spring samples as keyframes.
let nativeEasing: boolean | undefined;
function canAnimate() {
  nativeEasing ??= typeof CSS !== "undefined" && !!CSS.supports?.("transition-timing-function", "linear(0,1)") &&
    typeof KeyframeEffect !== "undefined" && CSS.supports("translate", "1px") && CSS.supports("scale", "1");
  return typeof Element.prototype.animate === "function";
}

// Clone parsed linear() curves. Apply stagger to each copy separately. Templates
// have no target, so the cache cannot keep detached hosts alive.
const templates = new WeakMap<Timing[], Record<number, KeyframeEffect>>();

// Each property has its own two keyframes and easing. The endpoint frames
// hold the start and end values while the other curves are still running.
function combined(timings: Timing[], dir: number, moving: boolean) {
  const delay = Math.min(...timings.map((t) => t.delay));
  const duration = Math.max(...timings.map((t) => t.delay + t.ms)) - delay;
  // On interruption, adding a neutral value keeps the underlying pose
  // live until this property starts. Its end keyframe replaces that pose.
  const start: Keyframe = { offset: 0 };
  const end: Keyframe = { offset: 1 };
  const frames = timings.flatMap((t, i) => {
    const key = KEYS[i]!;
    const sign = key === "y" ? dir : 1;
    const neutral = key === "scale" ? 1 : 0;
    const from = PROPS[key](moving ? neutral : sign * t.from);
    if (moving) from.composite = "add";
    const to = PROPS[key](sign * t.to);
    Object.assign(start, from);
    Object.assign(end, to);
    return [
      { ...from, offset: (t.delay - delay) / duration, easing: t.easing },
      { ...to, offset: Math.min(1, (t.delay + t.ms - delay) / duration) },
    ];
  });
  frames.sort((a, b) => a.offset - b.offset);
  return new KeyframeEffect(null, [start, ...frames, end], { duration, delay, fill: "both" });
}

const clipped = new WeakSet<Element>();
let visibility: IntersectionObserver | undefined;
function observe(host: HTMLElement) {
  if (typeof IntersectionObserver === "undefined") return;
  visibility ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting || !e.boundingClientRect.width) clipped.delete(e.target);
      else clipped.add(e.target);
    }
  });
  visibility.observe(host);
}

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
  // Another host's callback can supersede this job between measure and play.
  let planned = false;
  // what this last wrote to the host; anything else came from outside
  let written: string | null = null;

  // only while animating
  let stage: { root: HTMLElement; box: HTMLElement; strut: HTMLElement; layer: HTMLElement } | null = null;
  let items: Item[] = [];
  const leaving = new Set<Item>();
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
  let pendingDisplay = false;
  let forcedDisplay = false;
  const style = () => {
    host.style.whiteSpace = opts.wrap ? "pre-wrap" : "pre";
    // text that starts half-way along a line can't be moved as one box
    pendingDisplay = !!opts.wrap && !host.isConnected;
    if (opts.wrap && !pendingDisplay && getComputedStyle(host).display === "inline") {
      host.style.display = "inline-block";
      forcedDisplay = true;
    } else if (!opts.wrap && forcedDisplay) {
      host.style.display = display;
      forcedDisplay = false;
    }
  };
  write(shown);
  style();
  observe(host);

  const ended = (animated: boolean) => {
    const value = shown;
    queueMicrotask(() => !dead && opts.onRollEnd?.({ value, animated }));
  };

  // Measurements become stale on reflow. Finish immediately with real
  // text so the browser can lay it out again, including new line breaks.
  let resize: ResizeObserver | undefined;
  const reflow = () => {
    if (stage) {
      settle();
      ended(false);
    }
  };

  const cancel = (a: Animation) => {
    a.onfinish = a.oncancel = null;
    a.cancel();
    anims.delete(a);
  };

  /** Ends every animation and goes back to plain text. */
  const settle = () => {
    anims.forEach(cancel);
    items = [];
    leaving.clear();
    widths = [];
    heights = [];
    // leave the host alone if someone replaced its content meanwhile
    if (stage?.root.parentNode === host) write(shown);
    if (stage) {
      resize?.disconnect();
      window.removeEventListener("resize", reflow);
      document.fonts?.removeEventListener("loadingdone", reflow);
      stage = null;
    }
  };

  const swap = () => {
    planned = false;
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

  const track = (a: Animation, done?: () => void) => {
    anims.add(a);
    // An external cancel invalidates the layered pose. Internal cancels
    // detach this listener first so they never settle a newer transition.
    a.oncancel = reflow;
    a.onfinish = () => {
      anims.delete(a);
      a.onfinish = a.oncancel = null;
      done?.();
      if (stage && !anims.size) {
        settle();
        ended(true);
      }
    };
    return a;
  };

  const drop = (item: Item) => {
    leaving.delete(item);
    item.anims.forEach(cancel);
    for (const slide of item.slides) cancel(slide.anim);
    item.el.remove();
  };

  const job: Job = {
    host,
    plan(visible) {
      if (!visible || !host.isConnected) return skip(), null;
      planned = true;
      const d: Plan = diff(shown, current);
      if (opts.wrap) {
        if (pendingDisplay) style();
        d.wraps = true;
        return d;
      }
      if (NUMBER.test(shown) && NUMBER.test(current)) {
        d.numeric = new Set(items.map(({ i }) => i < d.prefix ? i : i - d.from.length));
      }
      return d;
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
      if (!planned) return;
      planned = false;
      // not rendered (display: none): nothing to see
      if (!a.width && !b.width) return skip();

      const duration = opts.duration ?? DEFAULT_MOTION.duration;
      const stagger = opts.stagger ?? DEFAULT_MOTION.stagger;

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
      const { exitTimings, enterTimings, easing, seconds, velocity } = motionTimings(duration, exit, enter);

      if (stage?.root.parentNode !== host) {
        settle();
        // root > box > strut + layer. The box is what gets measured and moved, so the host's own
        // display, position, padding, size and alignment all keep working.
        const root = span("");
        const box = span("display:inline-block;position:relative;text-indent:0;margin:0;padding:0;white-space:pre");
        // the strut is real text: it holds the baseline, and it's what screen readers get
        const strut = span("opacity:0");
        const layer = span("position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none");
        layer.setAttribute("aria-hidden", "true");
        box.append(strut, layer);
        root.append(box);
        host.replaceChildren(root);
        stage = { root, box, strut, layer };
        window.addEventListener("resize", reflow);
        document.fonts?.addEventListener("loadingdone", reflow);
        if (opts.wrap && host.parentElement && typeof ResizeObserver !== "undefined") {
          let width: number | undefined;
          resize = new ResizeObserver(([entry]) => {
            if (!entry) return;
            const next = entry.contentRect.width;
            if (width !== undefined && width !== next) reflow();
            width = next;
          });
          resize.observe(host.parentElement);
        }
      }
      const { box, strut, layer } = stage!;
      // wrapped lines are broken where the browser broke them
      strut.textContent = d.to.map((g, i) => (i && d.to[i - 1] !== "\n" && b.boxes[i]!.y > b.boxes[i - 1]!.y ? `\n${g}` : g)).join("") || "\u200b";
      // several lines grow and shrink downwards
      box.style.verticalAlign = a.height || b.height ? "top" : "";

      const place = (text: string, x: number, y: number, i: number, n: number): Item => {
        const el = span(`position:absolute;top:${y}px;left:${x}px;display:inline-block;white-space:pre`, text);
        layer.append(el);
        return { el, i, n, slides: [], anims: [] };
      };

      // Short bursts use ordinary additive slides. On long runs, combine
      // equal-frequency springs before they accumulate a long effect stack.
      const slide = (
        el: HTMLElement,
        prop: "translate" | "marginRight" | "marginBottom",
        dx: number,
        dy: number,
        slides: Slide[],
        over: boolean,
        at?: Slide,
      ) => {
        const frame = (x: number, y: number) => {
          if (prop !== "translate") return { [prop]: `${x}px` };
          return nativeEasing ? { translate: `${x}px ${y}px` } : { transform: `translate(${x}px,${y}px)` };
        };
        // Without a started slide the timeline may be stale (an idle page keeps the
        // time of its last frame), so let the browser pick the start time.
        const live = slides.some((s) => s.anim.startTime !== null);
        let vx = 0, vy = 0;
        if (!at && nativeEasing && slides.length >= 4) {
          // With u = ωt, any critically damped slide is a linear combination
          // of P = (1+u) exp(-u) and V = u exp(-u). Evaluate both the offset
          // and its derivative at the interruption, then restart from them.
          // Springs with different frequencies must remain independent.
          for (let i = slides.length - 1; i >= 0; i--) {
            const old = slides[i]!;
            if (old.duration !== duration) continue;
            const u = Number(old.anim.currentTime) * 2 * Math.PI / (1000 * duration);
            const decay = Math.exp(-u);
            const position = (old.velocity ? u : 1 + u) * decay;
            const v = (old.velocity ? 1 - u : -u) * decay;
            dx += old.dx * position;
            dy += old.dy * position;
            vx += old.dx * v;
            vy += old.dy * v;
            cancel(old.anim);
            slides.splice(i, 1);
          }
        }
        const play = (dx: number, dy: number, speed: boolean) => {
          const frames = [frame(dx, dy), frame(0, 0)];
          if (speed) frames.reverse();
          const opts: KeyframeAnimationOptions = {
            duration: seconds * 1000,
            easing: nativeEasing ? speed ? velocity : easing : "ease-out",
            composite: over || slides.length ? "add" : "replace",
          };
          let anim: Animation;
          if (nativeEasing) {
            const key = [prop, dx, dy, speed, duration, opts.composite].join();
            let source = at ? at.anim.effect as KeyframeEffect : slideTemplates.get(key);
            if (!source) slideTemplates.set(key, (source = new KeyframeEffect(null, frames, opts)));
            const effect = new KeyframeEffect(source);
            effect.target = el;
            anim = track(new Animation(effect));
            anim.play();
          } else {
            if (at) opts.duration = at.anim.effect!.getTiming().duration;
            anim = track(el.animate(frames, opts));
          }
          if (at) {
            // Copying currentTime alone would hold the piece still until its first frame.
            if (at.anim.startTime !== null) anim.startTime = at.anim.startTime;
            else anim.currentTime = at.anim.currentTime;
          }
          // Tie both terms to the same clock even during per-frame updates.
          else if (live && nativeEasing && document.timeline.currentTime != null) anim.startTime = document.timeline.currentTime;
          slides.push({ dx, dy, anim, duration: at?.duration ?? duration, velocity: speed });
        };
        play(dx, dy, at?.velocity ?? false);
        if (vx || vy) play(vx, vy, true);
      };
      const running = (slides: Slide[]) => slides.filter((s) => s.anim.playState !== "finished");

      // Legacy WAAPI uses one sampled transform per glyph. All glyphs in
      // this roll can share the same two sets of frames.
      const sample = (motion: GlyphMotion, timings: Timing[]) => {
        const ms = Math.max(...timings.map((t) => t.ms + t.delay));
        const frames = Array.from({ length: 33 }, (_, i) => {
          const value = (n: number) => {
            const c = motion[KEYS[n]!];
            const t = timings[n]!;
            const time = Math.min(t.ms, (i / 32) * ms - t.delay);
            return c.from + (c.to - c.from) * spring(time / 1000, c.duration * duration / DEFAULT_MOTION.duration, c.bounce);
          };
          return { transform: `translateY(${dir * value(0)}em) scale(${value(1)})`, ...PROPS.blur(value(2)), ...PROPS.opacity(value(3)) };
        });
        return { ms, frames };
      };
      const sampledExit = !nativeEasing && sample(exit, exitTimings);
      const sampledEnter = !nativeEasing && sample(enter, enterTimings);

      const roll = (item: Item, timings: Timing[], delay: number, done?: () => void) => {
        // A moving glyph starts from the pose of the animations underneath.
        const moving = !!(item.anims.length || item.slides.length);
        const sampled = timings === exitTimings ? sampledExit : sampledEnter;
        if (sampled) {
          const frames = moving ? sampled.frames.slice(-1) : sampled.frames;
          item.anims.push(track(item.el.animate(frames, { duration: sampled.ms, delay, fill: "both" }), done));
          return;
        }
        let effects = templates.get(timings);
        if (!effects) templates.set(timings, (effects = {}));
        const variant = moving ? dir * 2 : dir;
        const source = effects[variant] ??= combined(timings, dir, moving);
        const effect = new KeyframeEffect(source);
        if (delay) effect.updateTiming({ delay: source.getTiming().delay! + delay });
        effect.target = item.el;
        const a = track(new Animation(effect), done);
        item.anims.push(a);
        a.play();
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
        : [{ i: 0, n: d.from.length, slides: [], anims: [] }];
      for (const item of old) {
        const end = item.i + item.n;
        let kept = false;
        for (let s = item.i; s < end; ) {
          const to = goes(s);
          let e = s + 1;
          if (to >= 0) while (e < end && together(s, e)) e++;
          // nothing to draw
          const text = d.from.slice(s, e).join("");
          if (!text.trim()) {
            s = e;
            continue;
          }
          let piece = item as Item;
          if (item.el && e - s === item.n) kept = true;
          else {
            piece = place(text, left(a, s, e), a.boxes[s]!.y, s, e - s);
            for (const old of running(item.slides))
              slide(piece.el, "translate", old.dx, old.dy, piece.slides, false, old);
          }
          if (to < 0) exits.push([piece, a.boxes[s]!.x]);
          else {
            piece.i = to;
            piece.el.style.left = `${left(b, to, to + e - s)}px`;
            piece.el.style.top = `${b.boxes[to]!.y}px`;
            piece.slides = running(piece.slides);
            if (Math.abs(dx(s)) > 0.01 || Math.abs(dy(s)) > 0.01)
              slide(piece.el, "translate", dx(s), dy(s), piece.slides, !!piece.anims.length);
            next.push(piece);
          }
          s = e;
        }
        if (item.el && !kept) drop(item as Item);
      }

      for (const [item, x] of exits) {
        // An interrupted arrival still in its transparent delay never
        // reached the screen. Letting it fade out would make it flash.
        if (item.visibleAt !== undefined && Number(item.anims[0]!.currentTime) <= item.visibleAt) {
          drop(item);
          continue;
        }
        leaving.add(item);
        roll(item, exitTimings, delayAt(x), () => drop(item));
      }
      // (never this change's own, however long the text)
      for (const item of leaving) {
        if (leaving.size <= Math.max(MAX_LEAVING, exits.length)) break;
        drop(item);
      }

      for (let i = d.prefix; i < endB; i++) {
        if (!d.to[i]!.trim()) continue;
        const item = place(d.to[i]!, b.boxes[i]!.x, b.boxes[i]!.y, i, 1);
        const delay = delayAt(b.boxes[i]!.x);
        if (!enter.opacity.from) item.visibleAt = delay + enterTimings[3]!.delay;
        roll(item, enterTimings, delay);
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
      if (stage && !anims.size) {
        settle();
        ended(true);
      }
    },
  };

  const ask = (value: string | number) => {
    if (planned) {
      // Supersede the measurement, not the live roll. Wrapped measurement
      // may have temporarily removed the text of an idle host.
      planned = false;
      if (!stage) write(shown);
    } else if (!stage && !queue.has(job)) {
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
      } else if (
        dead || !host.isConnected || !((opts.duration ?? 1) > 0) ||
        !Number.isFinite((opts.duration ?? 1) + (opts.stagger ?? 0)) || reduced() || !canAnimate()
      ) skip();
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
      return planned || stage || queue.has(job) ? current : restText();
    },
    configure(next) {
      const { wrap } = opts;
      opts = { ...opts, ...next };
      if (!dead && opts.wrap !== wrap) style();
    },
    destroy() {
      if (dead) return;
      if (planned || queue.has(job)) swap();
      else settle();
      dead = true;
      visibility?.unobserve(host);
      clipped.delete(host);
      host.style.whiteSpace = whiteSpace;
      host.style.display = display;
    },
  };
}
