import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anims, finish, flushed, glyphs, mount } from "./util";

// How much an update asks of the browser. Counting it is steadier than timing it, so
// this is what keeps updates from quietly getting slower.
const work = { animate: 0, rects: 0, styles: 0 };
beforeEach(() => {
  Object.assign(work, { animate: 0, rects: 0, styles: 0 });
  const count = <T extends object>(on: T, method: keyof T & string, key: keyof typeof work) => {
    const real = on[method] as (...a: unknown[]) => unknown;
    vi.spyOn(on as Record<string, () => unknown>, method).mockImplementation(function (this: unknown, ...a: unknown[]) {
      work[key]++;
      return real.apply(this, a);
    } as () => unknown);
  };
  count(Element.prototype, "animate", "animate");
  count(Element.prototype, "getBoundingClientRect", "rects");
  count(Range.prototype, "getBoundingClientRect", "rects");
  count(window, "getComputedStyle", "styles");
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("work per update", () => {
  it("mounting reads no layout and animates nothing", () => {
    mount("12,345,678");
    expect(work).toEqual({ animate: 0, rects: 0, styles: 0 });
  });

  it("one changed digit moves two glyphs", async () => {
    const { el, t } = mount("12,345,678", { css: "font-variant-numeric:tabular-nums" });
    t.update("12,345,679");
    await flushed();
    expect(work.animate).toBe(8);
    expect(work.styles).toBe(0);
    expect(glyphs(el)).toHaveLength(3);
  });

  it("off-screen, only its place is read", async () => {
    const { el, t } = mount("12,345,678", { parent: "position:absolute;top:5000px" });
    t.update("98,765,432");
    await flushed();
    expect(work).toEqual({ animate: 0, rects: 1, styles: 0 });
    expect(el.innerHTML).toBe("98,765,432");
  });

  it("an unchanged value costs nothing", async () => {
    const { t } = mount("5");
    t.update("5");
    await flushed();
    expect(work).toEqual({ animate: 0, rects: 0, styles: 0 });
  });

  it("scrolled into view, it rolls again", async () => {
    const { el, wrap, t } = mount("1", { parent: "position:absolute;top:5000px" });
    t.update("2");
    await flushed();
    wrap.style.top = "0";
    t.update("3");
    await flushed();
    expect(anims(el).length).toBeGreaterThan(0);
  });
});

describe("callbacks", () => {
  const record = () => {
    const log: unknown[] = [];
    return { log, onRollStart: (d: unknown) => log.push(["start", d]), onRollEnd: (d: unknown) => log.push(["end", d]) };
  };
  it("start and end once per roll", async () => {
    const { log, ...on } = record();
    const { el, t } = mount("1", on);
    t.update("2");
    await flushed();
    expect(log).toEqual([["start", { from: "1", to: "2" }]]);
    await finish(el);
    expect(log.slice(1)).toEqual([["end", { value: "2", animated: true }]]);
  });
  it("end once after an interruption", async () => {
    const { log, ...on } = record();
    const { el, t } = mount("1", on);
    t.update("2");
    await flushed();
    t.update("3");
    await flushed();
    await finish(el);
    expect(log).toEqual([["start", { from: "1", to: "2" }], ["start", { from: "2", to: "3" }], ["end", { value: "3", animated: true }]]);
  });
  it("only end when the text swaps", async () => {
    const { log, ...on } = record();
    const { t } = mount("1", { ...on, duration: 0 });
    t.update("2");
    await flushed();
    expect(log).toEqual([["end", { value: "2", animated: false }]]);
  });
});

it("a broken option doesn't lose the text, or the other elements", async () => {
  const report = vi.spyOn(window, "reportError").mockImplementation(() => {});
  const bad = mount("1", { motion: { enter: {} as never } });
  const good = mount("1");
  bad.t.update("2");
  good.t.update("2");
  await flushed();
  expect(report).toHaveBeenCalledOnce();
  expect(bad.el.innerHTML).toBe("2");
  expect(anims(good.el).length).toBeGreaterThan(0);
});
