import { afterEach, describe, expect, it, vi } from "vitest";
import { anims, flushed, glyphs, mount, textRect } from "./util";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

// WebKit rounds each letter's place, which divides runs of fractional letters. These are 24px wide.
const MONO = "font:40px Courier,monospace";
const frame = () => new Promise(requestAnimationFrame);
const run = (el: Element, text: string) => glyphs(el).find((g) => g.textContent!.includes(text))!;
const margins = (el: Element) =>
  anims(el).filter((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => "marginRight" in k));
/** On an idle page the timeline can still hold the time of a frame painted long ago. */
const stale = (ms: number) => {
  const then = Number(document.timeline.currentTime) - ms;
  vi.spyOn(document.timeline, "currentTime", "get").mockReturnValue(then);
};

describe("slide timing", () => {
  it("starts from rest at its full offset when the timeline is stale", async () => {
    const { el, t } = mount("1 USD", { css: `display:inline-block;${MONO}`, duration: 5, stagger: 0 });
    const right = textRect(el).right;
    const width = el.getBoundingClientRect().width;
    stale(1000);
    t.update("100 USD");
    await flushed();
    const slides = [...run(el, "U").getAnimations(), ...margins(el)];
    expect(slides).toHaveLength(2);
    for (const a of slides) expect(a.currentTime).toBe(0);
    expect(Math.abs(textRect(run(el, "USD")).right - right)).toBeLessThan(0.5);
    expect(Math.abs(el.getBoundingClientRect().width - width)).toBeLessThan(0.1);
    t.destroy();
  });

  it("doesn't jump when changed again before the first frame, even once slides collapse", async () => {
    const { el, t } = mount("1 USD", { duration: 5, stagger: 0 });
    stale(1000);
    for (let i = 0; i < 7; i++) {
      t.update(i % 2 ? "1 USD" : "100 USD");
      await flushed();
      const slides = [...run(el, "U").getAnimations(), ...margins(el)];
      expect(slides.length).toBeGreaterThan(0);
      for (const a of slides) expect(a.currentTime).toBe(0);
    }
    t.destroy();
  });

  it("gives the pieces of a split run the clock of the slide they came from", async () => {
    const { el, t } = mount("9 items", { css: MONO, duration: 5, stagger: 0 });
    t.update("1000 items");
    await flushed();
    const [original] = run(el, "items").getAnimations();
    await vi.waitFor(() => expect(Number(original!.currentTime)).toBeGreaterThan(0));
    const { startTime } = original!;
    expect(startTime).not.toBeNull();
    t.update("1000 itemz");
    await flushed();
    const piece = run(el, "item");
    const [copy] = piece.getAnimations();
    expect(copy).not.toBe(original);
    expect(copy!.startTime).toBe(startTime);
    await frame();
    expect(copy!.currentTime).toBeCloseTo(Number(document.timeline.currentTime) - Number(startTime), 1);
    t.destroy();
  });

  it("keeps collapsed slides on one running clock while updated on every frame", async () => {
    const { el, t } = mount("1 USD", { duration: 5, stagger: 0 });
    let collapsed = 0;
    for (let i = 0; i < 16; i++) {
      t.update(i % 2 ? "1 USD" : "100 USD");
      await flushed();
      const slides = run(el, "U").getAnimations();
      expect(slides.length).toBeLessThanOrEqual(4);
      if (i > 4 && slides.length === 2) {
        collapsed++;
        expect(slides[0]!.startTime).not.toBeNull();
        expect(slides[1]!.startTime).toBe(slides[0]!.startTime);
      }
      await frame();
    }
    expect(collapsed).toBeGreaterThan(0);
    t.destroy();
  });
});
