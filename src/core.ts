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

const ARABIC = /^(?=\p{L})\p{Script_Extensions=Arabic}/u;
/** Ends in a letter that doesn't join the next one, or in a zero-width non-joiner. */
const ENDS = /(?:[\u0621-\u0625\u0627\u0629\u062f-\u0632\u0648\u0671-\u0677\u0688-\u0699\u06c0\u06c3-\u06cb\u06cd\u06cf\u06d2-\u06d5\u06ee\u06ef]\p{M}*|\u200c)$/u;

/** Split into the pieces that roll: user-perceived characters, with joined Arabic letters kept together. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
    segmenter = Seg ? new Seg(undefined, { granularity: "grapheme" }) : null;
  }
  const parts = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
  // Arabic letters that join are drawn as one shape: browsers can't be trusted to keep it when they're apart
  for (let i = parts.length - 1; i > 0; i--)
    if (ARABIC.test(parts[i]!) && ARABIC.test(parts[i - 1]!) && !ENDS.test(parts[i - 1]!)) parts.splice(i - 1, 2, parts[i - 1]! + parts[i]!);
  return parts;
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

// Arabic-Indic, Persian and Devanagari digits, and the Arabic separators, as ASCII
const ascii = (s: string) =>
  s
    .replace(/[٠-٩۰-۹०-९]/g, (ch) => String(ch.charCodeAt(0) >= 0x966 ? ch.charCodeAt(0) - 0x966 : ch.charCodeAt(0) & 15))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".");

/** Reads one run of digits and separators. More than one number when it isn't a single value ("1.2.3"). */
function parseRun(run: string): number[] {
  const s = run.replace(/[\u00a0\u202f'’]/g, "");
  const seps = s.match(/[.,]/g) ?? [];
  const last = seps[seps.length - 1];
  if (!last) return [Number(s)];
  if (seps.some((x) => x !== last)) {
    // both kinds: the last one is the decimal point ("1,234.50", "1.234,50")
    const i = s.lastIndexOf(last);
    return [Number(`${s.slice(0, i).replace(/[.,]/g, "")}.${s.slice(i + 1)}`)];
  }
  const groups = s.split(last);
  const grouped = groups[0] !== "0" && groups[0]!.length < 4 && groups.slice(1).every((g) => g.length === 3);
  if (seps.length > 1) return grouped ? [Number(groups.join(""))] : groups.map(Number);
  // a lone separator: "1,234" is grouping, "0,25" and "1.234" are decimals
  return [Number(grouped && last === "," ? groups.join("") : groups.join("."))];
}

/** Every number in the text, in order. A "-" is a sign only when it doesn't follow a letter or digit. */
function numbers(text: string): number[] {
  const out: number[] = [];
  const s = ascii(text);
  for (const m of s.matchAll(/\d(?:[\d.,\u00a0\u202f'’]*\d)?/g)) {
    let i = m.index - 1;
    if (/\p{Sc}/u.test(s[i] ?? "")) i--; // "-$5"
    const negative =
      s[i] === "(" ? s[m.index + m[0].length] === ")" : /[-−]/.test(s[i] ?? "") && !/[\p{L}\p{N}]/u.test(s[i - 1] ?? "");
    const [first, ...rest] = parseRun(m[0]);
    out.push(negative ? -first! : first!, ...rest);
  }
  return out;
}

/** `true` when glyphs should roll upward (value went up). */
export function rollsUp(from: string, to: string, trend: Trend = "auto"): boolean {
  if (trend !== "auto") return trend === "up";
  const a = numbers(from);
  const b = numbers(to);
  // the first number that differs decides: "9:59" → "10:00", "3 of 10" → "4 of 10"
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return b[i]! > a[i]!;
  return true;
}

/**
 * Position of a SwiftUI spring(duration, bounce) at time t (seconds), from 0 to 1.
 * Like SwiftUI: ω₀ = 2π / duration, damping ratio 1 − bounce, or 1 / (1 + bounce) when bounce < 0.
 */
export function spring(t: number, duration: number, bounce: number): number {
  if (t <= 0) return 0;
  if (!(duration > 0)) return 1;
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
    // long springs need longer than 4 s; stopping early would end them with a jump
    const max = Math.max(4, duration * 8);
    for (let t = 0; t < max; t += 1 / 240) if (Math.abs(1 - spring(t, duration, bounce)) > eps) last = t;
    if (settled.size > 256) settled.clear();
    settled.set(key, (v = last + 1 / 240));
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
