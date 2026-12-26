import { describe, expect, it, vi } from "vitest";
import { DEFAULT_MOTION, curveTiming, diff, graphemes, motionTimings, rollsUp, settleTime, spring, springEasing, staggerDelay } from "../src/core";
import { readFileSync } from "node:fs";

describe("diff (SwiftUI keeps a prefix and a suffix only)", () => {
  it("keeps the common prefix", () => expect(diff("abcdef", "abcXY")).toMatchObject({ prefix: 3, suffix: 0 }));
  it("keeps the common suffix", () => expect(diff("abcdef", "XYdef")).toMatchObject({ prefix: 0, suffix: 3 }));
  it("keeps both ends", () => expect(diff("abcXXXdef", "abcYYYYYdef")).toMatchObject({ prefix: 3, suffix: 3 }));
  it("ignores shared runs in the middle", () => expect(diff("xxlightxx", "yylightyy")).toMatchObject({ prefix: 0, suffix: 0 }));
  it("rerolls '1 second' → '2 seconds' entirely, like Apple", () => expect(diff("1 second", "2 seconds")).toMatchObject({ prefix: 0, suffix: 0 }));
  it("keeps the currency symbol", () => expect(diff("$9.99", "$10.49")).toMatchObject({ prefix: 1, suffix: 1 }));
  it("never overlaps prefix and suffix", () => {
    const d = diff("aa", "aaa");
    expect(d.prefix + d.suffix).toBeLessThanOrEqual(2);
  });
  it("handles emoji graphemes", () => expect(diff("👍🏽1", "👍🏽2").prefix).toBe(1));
});

describe("direction", () => {
  it("rolls up when the number grows", () => expect(rollsUp("9", "10")).toBe(true));
  it("rolls down when it shrinks", () => expect(rollsUp("1,000", "999")).toBe(false));
  it("defaults to up for words", () => expect(rollsUp("Hello", "World")).toBe(true));
  const cases: [string, string, boolean][] = [
    ["0,5", "0,25", false],
    ["1.234,50 €", "999,00 €", false],
    ["$1,234.50", "$1,235.00", true],
    ["No. 9", "No. 10", true],
    ["Dec-9", "Dec-10", true],
    ["10-20", "10-15", false],
    ["9:59", "10:00", true],
    ["3 of 10", "4 of 10", true],
    ["-5", "-3", true],
    ["−$5", "$4", true],
    ["$ -5", "$ -9", false],
    ["($5)", "$4", true],
    ["1\u202f234,50", "999,00", false],
    ["1,234,567", "1,234,566", false],
    ["v1.9.0", "v1.10.0", true],
    ["0.125", "0.25", true],
    ["٩", "٣", false],
    ["९", "१०", true],
  ];
  it.each(cases)("%s → %s", (from, to, up) => expect(rollsUp(from, to)).toBe(up));
  it("honours an explicit trend", () => expect(rollsUp("1", "2", "down")).toBe(false));
});

describe("spring", () => {
  it("starts at 0 and settles at 1", () => {
    expect(spring(0, 0.5, 0)).toBe(0);
    expect(spring(2, 0.5, 0)).toBeCloseTo(1, 4);
  });
  it("overshoots when bouncy", () => {
    const peak = Math.max(...Array.from({ length: 200 }, (_, i) => spring(i / 200, 0.5, 0.3)));
    expect(peak).toBeGreaterThan(1.01);
  });
  it("produces a linear() easing ending at 1", () => {
    const { easing, seconds } = springEasing(0.5, 0.15);
    expect(easing.startsWith("linear(0,")).toBe(true);
    expect(easing.endsWith(",1)")).toBe(true);
    expect(seconds).toBeGreaterThan(0.4);
  });
});

describe("long springs", () => {
  it("bounds work even for unusually long durations and excessive sample counts", () => {
    expect(settleTime(4e10, 0.472)).toBe(settleTime(4, 0.472) * 1e10);
    expect(() => settleTime(Infinity, 0)).toThrow(RangeError);
    expect(() => settleTime(NaN, 0)).toThrow(RangeError);
    expect(() => settleTime(1, Infinity)).toThrow(RangeError);
    expect(springEasing(Number.MIN_VALUE, 0).easing).not.toMatch(/NaN|Infinity/);
    expect(springEasing(1, 0, Infinity).easing.split(",")).toHaveLength(4097);
    expect(curveTiming(DEFAULT_MOTION.enter.y, 1, Infinity, 0).easing).toBe("linear(0,1)");
  });
  it("run until they settle instead of stopping at 4 s", () => {
    const t = settleTime(4, 0.472);
    expect(t).toBeGreaterThan(4);
    expect(Math.abs(1 - spring(t, 4, 0.472))).toBeLessThan(0.002);
  });
});

describe("stagger", () => {
  it("is proportional to x within the changed range", () => {
    expect(staggerDelay(0, 0, 100, 0.18)).toBe(0);
    expect(staggerDelay(50, 0, 100, 0.18)).toBeCloseTo(0.09);
    expect(staggerDelay(200, 0, 100, 0.18)).toBeCloseTo(0.18);
  });
});

// [duration, bounce, t, position] sampled from SwiftUI's own Spring.value(target: 1, initialVelocity: 0, time: t)
const APPLE: [number, number, number, number][] = [
  [0.49999999999999994, -0.4999999999999999, 0.05, 0.09699772342067281],
  [0.49999999999999994, -0.4999999999999999, 0.1, 0.23136150910208786],
  [0.49999999999999994, -0.4999999999999999, 0.25, 0.5357276745793766],
  [0.49999999999999994, -0.4999999999999999, 0.5, 0.7999263753547075],
  [0.49999999999999994, -0.4999999999999999, 1, 0.9628445303022553],
  [0.19999999999999976, -0.7999999999999998, 0.05, 0.1379354104803795],
  [0.19999999999999976, -0.7999999999999998, 0.1, 0.26442864806630606],
  [0.19999999999999976, -0.7999999999999998, 0.25, 0.543038296412595],
  [0.19999999999999976, -0.7999999999999998, 0.5, 0.7933169784491223],
  [0.19999999999999976, -0.7999999999999998, 1, 0.9577180706459553],
  [0.8, -0.19999999999999984, 0.05, 0.056346098543495815],
  [0.8, -0.19999999999999984, 0.1, 0.16898398324255093],
  [0.8, -0.19999999999999984, 0.25, 0.5070266391227953],
  [0.8, -0.19999999999999984, 0.5, 0.8129735041424822],
  [0.8, -0.19999999999999984, 1, 0.9737295529184198],
  [0.5000000000000001, 0.2999999999999998, 0.05, 0.1457150135359584],
  [0.5000000000000001, 0.2999999999999998, 0.1, 0.4233021230745698],
  [0.5000000000000001, 0.2999999999999998, 0.25, 0.984087490971371],
  [0.5000000000000001, 0.2999999999999998, 0.5, 1.0144984216160449],
  [0.5000000000000001, 0.2999999999999998, 1, 1.000071596885779],
  [0.35, 0, 0.05, 0.22663880631772915],
  [0.35, 0, 0.1, 0.5357321560910822],
  [0.35, 0, 0.25, 0.9382972961829964],
  [0.35, 0, 0.5, 0.9987389352887447],
  [0.35, 0, 1, 0.9999996971568338],
];

describe("spring matches SwiftUI", () => {
  it("for negative, zero and positive bounce", () => {
    for (const [d, b, t, v] of APPLE) expect(Math.abs(spring(t, d, b) - v)).toBeLessThan(1e-12);
  });
});

describe("fitted motion", () => {
  it("reuses default timings and respects custom durations and mutable curves", () => {
    const { duration, exit, enter } = DEFAULT_MOTION;
    const first = motionTimings(duration, exit, enter);
    expect(motionTimings(duration, exit, enter)).toBe(first);
    const slower = motionTimings(duration * 2, exit, enter);
    expect(slower.seconds).toBeGreaterThan(first.seconds);
    expect(motionTimings(duration * 2, exit, enter)).toBe(slower);
    expect(motionTimings(duration, exit, enter)).toBe(first);
    const custom = structuredClone(enter);
    const reusable = motionTimings(duration, exit, custom);
    expect(reusable).toEqual(first);
    expect(motionTimings(duration, exit, structuredClone(custom))).toBe(reusable);
    Object.assign(custom, { metadata: custom });
    expect(motionTimings(duration, exit, custom)).toBe(reusable);
    custom.scale.from = 0.1;
    expect(motionTimings(duration, exit, custom).enterTimings[1]!.from).toBe(0.1);
  });
  it("is unchanged by the negative-bounce fix", () => {
    const before = JSON.parse(readFileSync(new URL("./fixtures/motion-before-fix.json", import.meta.url), "utf8"));
    for (const g of ["exit", "enter"] as const)
      for (const [k, cv] of Object.entries(DEFAULT_MOTION[g]))
        for (const scale of [1, 1.6])
          for (const cut of [Infinity, 0.3]) {
            const now = curveTiming(cv, scale, cut);
            const was = before[`${g}.${k}@${scale}/${cut}`];
            const pts = (e: string) => e.slice(7, -1).split(",").map(Number);
            expect(Math.abs(now.ms - was.ms)).toBeLessThan(1);
            expect(Math.abs(now.to - was.to)).toBeLessThan(1e-4);
            const a = pts(now.easing), c = pts(was.easing);
            expect(a.length).toBe(c.length);
            a.forEach((v, i) => expect(Math.abs(v - c[i]!)).toBeLessThan(1e-3));
          }
  });
});

describe("joined scripts", () => {
  it("preserves ASCII including a CRLF pair", () => {
    expect(graphemes("$1,234.00")).toEqual("$1,234.00".split(""));
    expect(graphemes("1\r\n2")).toEqual(["1", "\r\n", "2"]);
  });
  it("keeps common clusters intact without Intl.Segmenter", async () => {
    vi.resetModules();
    const fallback = await import("../src/core");
    vi.stubGlobal("Intl", {});
    try {
      expect(fallback.graphemes("e\u0301👍🏽👩🏾‍💻🇵🇭1️⃣\r\n2")).toEqual(["e\u0301", "👍🏽", "👩🏾‍💻", "🇵🇭", "1️⃣", "\r\n", "2"]);
      expect(fallback.graphemes("می\u200cروم")).toEqual(["می\u200cروم"]);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
  it("keeps Arabic words whole", () => {
    expect(graphemes("مرحبا ١٢")).toEqual(["مرحبا", " ", "١", "٢"]);
    expect(graphemes("سلام")).toEqual(["سلام"]);
    expect(graphemes("می\u200cروم")).toEqual(["می\u200cروم"]);
  });
  it("leaves other scripts alone", () => {
    expect(graphemes("שלום 1")).toEqual(["ש", "ל", "ו", "ם", " ", "1"]);
  });
});
