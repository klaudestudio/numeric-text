import {
  DEFAULT_MOTION,
  curveTiming,
  type Curve,
  type GlyphMotion,
  diff,
  graphemes,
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
};

export type NumericTextHandle = {
  /** Change the text; animates from the current value. */
  update(value: string | number): void;
  readonly value: string;
  /** Update motion/format options. */
  configure(options: NumericTextOptions): void;
  destroy(): void;
};

type Box = { x: number; w: number };

type Measured = { boxes: Box[]; width: number; parts: string[] };

/** Lays out each text in a hidden probe and reads every glyph's box, all in one layout pass. */
function measure(host: HTMLElement, texts: string[]): Measured[] {
  const probes = texts.map((text) => {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;white-space:pre;pointer-events:none";
    probe.textContent = text;
    host.appendChild(probe);
    return probe;
  });
  const range = document.createRange();
  const out = probes.map((probe, n) => {
    const origin = probe.getBoundingClientRect();
    const node = probe.firstChild as Text | null;
    const parts = graphemes(texts[n]!);
    const boxes: Box[] = [];
    let i = 0;
    for (const g of parts) {
      if (node) {
        range.setStart(node, i);
        range.setEnd(node, i + g.length);
        const r = range.getBoundingClientRect();
        boxes.push({ x: r.left - origin.left, w: r.width });
      } else boxes.push({ x: 0, w: 0 });
      i += g.length;
    }
    return { boxes, width: origin.width, parts };
  });
  for (const probe of probes) probe.remove();
  return out;
}

const STYLE = "position:absolute;top:0;white-space:pre;display:inline-block;will-change:transform,opacity,filter";

/**
 * Animate an element's text like SwiftUI's `.contentTransition(.numericText())`.
 * The element keeps plain text between animations (SSR, selection and
 * kerning all stay normal); glyphs are split only while moving.
 */
export function createNumericText(host: HTMLElement, options: NumericTextOptions = {}): NumericTextHandle {
  let opts: NumericTextOptions = { ...options };
  let current = host.textContent ?? "";
  // the last value when it was given as a number: compared directly for the roll direction,
  // since parsing formatted text back is ambiguous ("1.234,50 €")
  let currentNumber: number | null = null;
  let running: Animation[] = [];
  let cleanup: (() => void) | null = null;

  host.style.display ||= "inline-block";
  host.style.position ||= "relative";
  host.style.whiteSpace = "pre";

  const format = (v: string | number) =>
    typeof v === "number" ? new Intl.NumberFormat(opts.locale, opts.format).format(v) : v;
  // an aria-label the host already had, put back when an animation ends
  let ownLabel: string | null = null;

  const settle = () => {
    for (const a of running) a.cancel();
    running = [];
    cleanup?.();
    cleanup = null;
  };

  const reduced = () =>
    opts.respectReducedMotion !== false &&
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  function update(value: string | number) {
    const next = format(value);
    const prevNumber = currentNumber;
    currentNumber = typeof value === "number" ? value : null;
    if (next === current) return;
    const prev = current;
    settle();
    current = next;
    if (!host.isConnected || reduced() || !("animate" in host)) {
      host.textContent = next;
      return;
    }
    const m: MotionConfig = {
      ...DEFAULT_MOTION,
      duration: opts.duration ?? DEFAULT_MOTION.duration,
      stagger: opts.stagger ?? DEFAULT_MOTION.stagger,
      ...opts.motion,
    };
    const k = m.duration / DEFAULT_MOTION.duration;
    const up =
      prevNumber !== null && currentNumber !== null && (opts.trend ?? "auto") === "auto"
        ? currentNumber >= prevNumber
        : rollsUp(prev, next, opts.trend);
    const dir = up ? 1 : -1;
    const d = diff(prev, next);
    const [a, b] = measure(host, [prev, next]) as [Measured, Measured];
    // layout (width, kept suffix) follows SwiftUI's default spring
    const { easing, seconds } = springEasing(m.duration, 0);
    const ms = seconds * 1000;

    // Strut keeps height and baseline; width is animated explicitly.
    host.textContent = "";
    ownLabel = host.getAttribute("aria-label");
    host.setAttribute("aria-label", next);
    const strut = document.createElement("span");
    strut.textContent = next || " ";
    strut.style.cssText = "visibility:hidden;white-space:pre";
    strut.setAttribute("aria-hidden", "true");
    const layer = document.createElement("span");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;pointer-events:none";
    host.append(strut, layer);

    const glyph = (text: string, x: number) => {
      const s = document.createElement("span");
      s.textContent = text;
      s.style.cssText = `${STYLE};left:${x}px`;
      layer.appendChild(s);
      return s;
    };

    // changed range for the stagger, in final coordinates
    const changedFrom = d.from.slice(d.prefix, d.from.length - d.suffix).map((_, i) => a.boxes[d.prefix + i]!);
    const changedTo = d.to.slice(d.prefix, d.to.length - d.suffix).map((_, i) => b.boxes[d.prefix + i]!);
    // Apple starts each glyph by its left edge: the first changed glyph at 0,
    // the last one `stagger` seconds later.
    const xs = [...changedFrom, ...changedTo].map((g) => g.x);
    const lo = xs.length ? Math.min(...xs) : 0;
    const hi = xs.length ? Math.max(...xs) : 0;
    const delayAt = (x: number) => staggerDelay(x, lo, hi, m.stagger) * 1000;

    const anims: Animation[] = [];
    // a leaving glyph is done once it's invisible
    const fade = curveTiming(m.exit.opacity, k);
    const exitCut = (fade.ms + fade.delay) / 1000;
    const roll = (el: HTMLElement, g: GlyphMotion, delay: number, cut?: number) => {
      el.style.transformOrigin = "50% 50%";
      const run = (cv: Curve, kf: (v: number) => Keyframe) => {
        const t = curveTiming(cv, k, cut);
        anims.push(el.animate([kf(t.from), kf(t.to)], { duration: t.ms, delay: t.delay + delay, easing: t.easing, fill: "both" }));
      };
      run(g.y, (v) => ({ translate: `0 ${dir * v}em` }));
      run(g.scale, (v) => ({ scale: String(v) }));
      run(g.blur, (v) => ({ filter: `blur(${Math.max(0, v)}em)` }));
      run(g.opacity, (v) => ({ opacity: Math.min(1, Math.max(0, v)) }));
    };

    for (let i = 0; i < d.prefix; i++) glyph(b.parts[i]!, b.boxes[i]!.x);

    for (let j = 0; j < d.suffix; j++) {
      const ia = a.parts.length - 1 - j;
      const ib = b.parts.length - 1 - j;
      const el = glyph(b.parts[ib]!, b.boxes[ib]!.x);
      const dx = a.boxes[ia]!.x - b.boxes[ib]!.x;
      if (Math.abs(dx) > 0.01)
        anims.push(el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: ms, easing, fill: "both" }));
    }

    changedFrom.forEach((box, i) => {
      const el = glyph(d.from[d.prefix + i]!, box.x);
      roll(el, m.exit, delayAt(box.x), exitCut);
    });
    changedTo.forEach((box, i) => {
      const el = glyph(d.to[d.prefix + i]!, box.x);
      roll(el, m.enter, delayAt(box.x));
    });

    if (Math.abs(a.width - b.width) > 0.01)
      anims.push(host.animate([{ width: `${a.width}px` }, { width: `${b.width}px` }], { duration: ms, easing }));

    running = anims;
    cleanup = () => {
      host.textContent = current;
      if (ownLabel === null) host.removeAttribute("aria-label");
      else host.setAttribute("aria-label", ownLabel);
    };
    const all = anims.map((x) => x.finished);
    Promise.all(all).then(
      () => {
        if (running === anims) settle();
      },
      () => {},
    );
  }

  return {
    update,
    get value() {
      return current;
    },
    configure(next) {
      opts = { ...opts, ...next };
    },
    destroy() {
      settle();
    },
  };
}
