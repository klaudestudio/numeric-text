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
    expect(anims(el)).toHaveLength(2);
    expect(work.rects).toBeLessThanOrEqual(6);
    expect(work.styles).toBe(0);
    expect(glyphs(el)).toHaveLength(3);
  });

  it("still skips interior digits when interrupting a long number", async () => {
    const { el, t } = mount("123,456,789,123,456", { duration: 5 });
    t.update("123,456,789,123,457");
    await flushed();
    work.rects = 0;
    t.update("123,456,789,123,458");
    await flushed();
    expect(work.rects).toBeLessThanOrEqual(6);
    expect(glyphs(el).some((g) => g.textContent === "8")).toBe(true);
    t.destroy();
  });

  it("batches wrapped measurements without interleaving computed styles", async () => {
    const rows = Array.from({ length: 10 }, () => mount("1", { wrap: true, parent: "font-size:12px" }));
    work.styles = 0;
    for (const row of rows) row.t.update("2");
    await flushed();
    expect(work.styles).toBe(0);
    expect(rows.every(({ el }) => anims(el).length > 0)).toBe(true);
    for (const row of rows) row.t.destroy();
  });

  it("releases finished slides on a retained suffix during continuous updates", async () => {
    const { el, t } = mount("1 USD", { duration: 5, stagger: 0 });
    t.update("100 USD");
    await flushed();
    const suffix = glyphs(el).find((g) => g.textContent!.includes("U"))!;
    const first = suffix.getAnimations()[0]!;
    const cancel = vi.spyOn(first, "cancel");
    first.finish();
    await vi.waitFor(() => expect(first.onfinish).toBeNull());
    for (const value of ["1 USD", "100 USD", "1 EUR"]) {
      t.update(value);
      await flushed();
    }
    expect(cancel).not.toHaveBeenCalled();
    t.destroy();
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

describe("interrupted layout springs", () => {
  it("bounds width and suffix effects while following the sum of all previous impulses", async () => {
    const { el, t } = mount("1 USD", { css: "display:inline-block;font-family:monospace", duration: 0.5 });
    // WebKit can round a glyph's x independently of the line width.
    const suffixX = () => [" ", "U"].map((ch) => {
      const range = document.createRange();
      const i = el.textContent!.indexOf(ch);
      range.setStart(el.firstChild!, i);
      range.setEnd(el.firstChild!, i + 1);
      return range.getBoundingClientRect().left;
    });
    const shortX = suffixX();
    const short = el.getBoundingClientRect().width;
    t.set("100 USD");
    const longX = suffixX();
    const long = el.getBoundingClientRect().width;
    t.set("1 USD");
    const impulses: { at: number; dx: number }[] = [];
    let time = 0;
    let width = short;
    for (let i = 0; i < 25; i++) {
      const next = i % 2 ? short : long;
      const before = el.getBoundingClientRect().width;
      t.update(i % 2 ? "1 USD" : "100 USD");
      await flushed();
      impulses.push({ at: time, dx: width - next });
      width = next;
      const box = el.querySelector("[aria-hidden]")!.parentElement!;
      const suffix = glyphs(el).find((g) => g.textContent!.includes("U"))!;
      expect(box.getAnimations().length).toBeLessThanOrEqual(4);
      expect(suffix.getAnimations().length).toBeLessThanOrEqual(4);
      expect(Math.abs(el.getBoundingClientRect().width - before)).toBeLessThan(0.12);
      const dt = [16, 21, 33, 14][i % 4]!;
      time += dt;
      for (const a of anims(el)) {
        a.pause();
        a.currentTime = Number(a.currentTime) + dt;
      }
      const displacement = impulses.reduce((sum, { at, dx }) => {
        const u = (time - at) * 2 * Math.PI / 500;
        return sum + dx * (1 + u) * Math.exp(-u);
      }, 0);
      expect(Math.abs(el.getBoundingClientRect().width - width - displacement)).toBeLessThan(0.15);
      const index = suffix.textContent!.startsWith(" ") ? 0 : 1;
      const expected = displacement * (longX[index]! - shortX[index]!) / (long - short);
      expect(Math.abs(parseFloat(getComputedStyle(suffix).translate) - expected)).toBeLessThan(0.15);
    }
    await finish(el);
    expect(el.innerHTML).toBe("100 USD");
  });
});

it("keeps the folded spring when a moving suffix splits and duration changes", async () => {
  const { el, t } = mount("1 USD", { css: "font-family:monospace;display:inline-block" });
  const letterX = () => {
    const glyph = glyphs(el).find((g) => g.textContent!.includes("U"))!;
    const i = glyph.textContent!.indexOf("U");
    const range = document.createRange();
    range.setStart(glyph.firstChild!, i);
    range.setEnd(glyph.firstChild!, i + 1);
    return range.getBoundingClientRect().left;
  };
  for (let i = 0; i < 5; i++) {
    t.update(i % 2 ? "1 USD" : "100 USD");
    await flushed();
    for (const a of anims(el)) {
      a.pause();
      a.currentTime = Number(a.currentTime) + 35;
    }
  }
  const before = letterX();
  t.configure({ duration: 0.8 });
  t.update("100 USX");
  await flushed();
  expect(Math.abs(letterX() - before)).toBeLessThan(0.5);
  t.update("1 USX");
  await flushed();
  const suffix = glyphs(el).find((g) => g.textContent!.includes("U"))!;
  expect(new Set(suffix.getAnimations().map((a) => a.effect!.getTiming().duration)).size).toBe(2);
  await finish(el);
  expect(el.innerHTML).toBe("1 USX");
});

describe("updates from another counter's start callback", () => {
  it.each(["set", "destroy", "update"] as const)("does not replay a stale plan after %s", async (action) => {
    const onRollStart = vi.fn();
    const b = mount("1", { wrap: true, onRollStart });
    const a = mount("1", {
      onRollStart() {
        expect(b.t.value).toBe("2");
        if (action === "destroy") b.t.destroy();
        else b.t[action]("3");
      },
    });
    a.t.update("2");
    b.t.update("2");
    await flushed();
    expect(onRollStart.mock.calls).toEqual(action === "update" ? [[{ from: "1", to: "3" }]] : []);
    if (action === "update") await finish(b.el);
    expect(b.el.innerHTML).toBe(action === "destroy" ? "2" : "3");
    a.t.destroy();
    b.t.destroy();
  });

  it.each(["100 USD", "7 USD"])("preserves the running slide when a callback redirects to %s", async (value) => {
    const b = mount("1 USD", { wrap: true, duration: 5 });
    b.t.update("100 USD");
    await flushed();
    for (const a of anims(b.el)) {
      a.pause();
      a.currentTime = 350;
    }
    const before = b.el.getBoundingClientRect().width;
    const layer = b.el.querySelector("[aria-hidden]");
    const a = mount("0", { onRollStart: () => b.t.update(value) });
    a.t.update("1");
    b.t.update("1000000 USD");
    await flushed();
    expect(b.el.querySelector("[aria-hidden]")).toBe(layer);
    expect(Math.abs(b.el.getBoundingClientRect().width - before)).toBeLessThan(0.15);
    await finish(b.el);
    expect(b.el.innerHTML).toBe(value);
    a.t.destroy();
    b.t.destroy();
  });

  it("restores wrapped plain text when the queued change is withdrawn", async () => {
    const b = mount("1", { wrap: true });
    const a = mount("1", { onRollStart: () => b.t.update("1") });
    a.t.update("2");
    b.t.update("2");
    await flushed();
    expect(b.el.innerHTML).toBe("1");
    a.t.destroy();
    b.t.destroy();
  });

  it("does not report a completed animation for a synchronous set", async () => {
    const onRollEnd = vi.fn();
    const { t, el } = mount("1", { onRollStart: () => t.set("3"), onRollEnd });
    t.update("2");
    await flushed();
    expect(el.innerHTML).toBe("3");
    expect(onRollEnd).not.toHaveBeenCalled();
  });
});
