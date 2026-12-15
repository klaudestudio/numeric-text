/**
 * Pure logic for the numeric text transition (no DOM): text diffing, roll
 * direction, SwiftUI-style springs and stagger. Measured against
 * `Text(...).contentTransition(.numericText())` on iOS 26.
 */

export type Trend = "auto" | "up" | "down";

/** One animated property: a spring from `from` to `to`, starting `delay` seconds in. */
export type Curve = { from: number; to: number; duration: number; bounce: number; delay: number };

/** Leaving or arriving glyph: vertical offset (em, positive = down when rolling up), scale, blur (em), opacity. */
export type GlyphMotion = { y: Curve; scale: Curve; blur: Curve; opacity: Curve };

export type MotionConfig = {
  /** Overall duration in seconds; SwiftUI's default animation is 0.5. Scales every curve. */
  duration: number;
  /** Left-to-right stagger: delay between the first and the last changed glyph, in seconds. */
  stagger: number;
  exit: GlyphMotion;
  enter: GlyphMotion;
};

const c = (from: number, to: number, duration: number, bounce: number, delay: number): Curve => ({ from, to, duration, bounce, delay });

/**
 * Fitted frame by frame to SwiftUI on the iOS 26 Simulator
 * (compare/numeric/fit-pose.mjs, then fit-curves.mjs). Each property has its
 * own curve: the leaving glyph shrinks to ~0.4× while rising and fading;
 * the arriving one grows from ~0.35× while rising, with a little overshoot.
 */
export const DEFAULT_MOTION: MotionConfig = {
  duration: 0.5,
  stagger: 0.18,
  exit: {
    y: c(0, -0.4, 0.42, 0.56, 0.001),
    scale: c(1, 0.426, 0.276, -0.143836, 0.007),
    blur: c(0, 0.281, 0.372, -0.375, 0.002),
    opacity: c(1, 0, 0.359, 0.051, 0.003),
  },
  enter: {
    y: c(0.373, 0, 0.384, 0.472, 0.018),
    scale: c(0.342, 1, 0.378, 0.028, -0.018),
    blur: c(0.225, 0, 0.471, 0.14, -0.042),
    opacity: c(0, 1, 0.265, -0.092559, 0.015),
  },
};

let segmenter: Intl.Segmenter | null | undefined;

/** Split into user-perceived characters. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
    segmenter = Seg ? new Seg(undefined, { granularity: "grapheme" }) : null;
  }
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
}

export type Diff = {
  /** Number of leading graphemes shared by both strings (stay put). */
  prefix: number;
  /** Number of trailing graphemes shared by both strings (slide with layout). */
  suffix: number;
  from: string[];
  to: string[];
};

/**
 * SwiftUI keeps a common prefix and a common suffix and rerolls everything
 * in between. It does not search for shared runs in the middle.
 */
export function diff(from: string, to: string): Diff {
  const a = graphemes(from);
  const b = graphemes(to);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  )
    suffix++;
  return { prefix, suffix, from: a, to: b };
}

const numeric = (s: string) => {
  const m = s.replace(/[^\d.,\-−]/g, "").replace(/[,]/g, "").replace("−", "-");
  const v = parseFloat(m);
  return Number.isFinite(v) ? v : null;
};

/** `true` when glyphs should roll upward (value went up). */
export function rollsUp(from: string, to: string, trend: Trend = "auto"): boolean {
  if (trend !== "auto") return trend === "up";
  const a = numeric(from);
  const b = numeric(to);
  return a === null || b === null ? true : b >= a;
}

/**
 * Position of a SwiftUI spring(duration, bounce) at time t (seconds), from 0 to 1.
 * Like SwiftUI: ω₀ = 2π / duration, damping ratio 1 − bounce, or 1 / (1 + bounce) when bounce < 0.
 */
export function spring(t: number, duration: number, bounce: number): number {
  if (t <= 0) return 0;
  const w0 = (2 * Math.PI) / duration;
  const zeta = bounce >= 0 ? 1 - bounce : 1 / Math.max(1e-6, 1 + bounce);
  if (zeta >= 1) {
    const z = zeta;
    if (z === 1) return 1 - (1 + w0 * t) * Math.exp(-w0 * t);
    const r = Math.sqrt(z * z - 1);
    const s1 = -w0 * (z - r), s2 = -w0 * (z + r);
    return 1 - (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s2 - s1);
  }
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
}

// Same few springs on every update (the fitted curves are fixed): remember when each settles.
const settled = new Map<string, number>();

/** Time (s) after which the spring stays within `eps` of 1. */
export function settleTime(duration: number, bounce: number, eps = 0.001): number {
  const key = `${duration},${bounce},${eps}`;
  let v = settled.get(key);
  if (v === undefined) {
    let last = 0;
    for (let t = 0; t < 4; t += 1 / 240) if (Math.abs(1 - spring(t, duration, bounce)) > eps) last = t;
    if (settled.size > 256) settled.clear();
    settled.set(key, (v = Math.min(4, last + 1 / 240)));
  }
  return v;
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** CSS `linear()` easing that reproduces the spring over `settleTime`. */
export function springEasing(duration: number, bounce: number, points = 40): { easing: string; seconds: number } {
  const seconds = settleTime(duration, bounce);
  const stops: string[] = [];
  for (let i = 0; i <= points; i++) {
    const v = i === points ? 1 : spring((i / points) * seconds, duration, bounce);
    stops.push(String(r4(v)));
  }
  return { easing: `linear(${stops.join(",")})`, seconds };
}

/**
 * WAAPI-ready form of a curve, time-scaled by `k`. With `cut` (seconds) the
 * curve stops there: the end value is wherever the spring has got to.
 */
export function curveTiming(cv: Curve, k = 1, cut = Infinity, points = 32): { from: number; to: number; easing: string; ms: number; delay: number } {
  const d = cv.duration * k;
  const win = Math.max(1 / 240, Math.min(settleTime(d, cv.bounce), cut - cv.delay * k));
  const end = spring(win, d, cv.bounce) || 1;
  const stops: string[] = [];
  for (let i = 0; i <= points; i++) stops.push(String(r4(spring((i / points) * win, d, cv.bounce) / end)));
  return { from: cv.from, to: cv.from + (cv.to - cv.from) * end, easing: `linear(${stops.join(",")})`, ms: win * 1000, delay: cv.delay * k * 1000 };
}

/**
 * Left-to-right stagger, proportional to where a glyph's left edge sits in the
 * changed range: the first changed glyph starts at once, the last `total`
 * seconds later. (A delay that levels off with distance fitted worse.)
 */
export function staggerDelay(x: number, start: number, end: number, total: number): number {
  if (end <= start) return 0;
  return total * Math.min(1, Math.max(0, (x - start) / (end - start)));
}
