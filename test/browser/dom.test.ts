import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MOTION, motionTimings } from "../../src/core";
import { createNumericText } from "../../src/dom";
import { anims, finish, flushed, glyph, glyphs, mount, pose, seek, textRect } from "./util";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("a transition", () => {
  it("rolls the changed glyphs, keeps the rest whole, and ends as plain text", async () => {
    const { el, t } = mount("1,234");
    t.update("1,235");
    expect(t.value).toBe("1,235");
    await flushed();
    expect(glyphs(el).map((g) => g.textContent).sort()).toEqual(["1,23", "4", "5"]);
    await finish(el);
    expect(el.innerHTML).toBe("1,235");
  });

  it("doesn't stagger a single changed place, whatever the sub-pixel difference", async () => {
    const { el, t } = mount("10", { css: "font:600 64px/1.2 system-ui" });
    t.update("11");
    await flushed();
    const delays = anims(el).map((a) => Number(a.effect!.getTiming().delay));
    expect(Math.max(...delays)).toBeLessThan(30);
  });

  it("keeps stagger and direction independent across cloned animation effects", async () => {
    const a = mount("12", { trend: "up", stagger: 0.2 });
    const b = mount("12", { trend: "down", stagger: 0 });
    a.t.update("34");
    b.t.update("34");
    await flushed();
    const delays = (el: Element) => glyph(el, "4").getAnimations().map((a) => a.effect!.getTiming().delay!);
    expect(Math.max(...delays(a.el)) - Math.max(...delays(b.el))).toBeCloseTo(200);
    seek(a.el, 0);
    seek(b.el, 0);
    expect(pose(glyph(a.el, "3")).y).toBeGreaterThan(0);
    expect(pose(glyph(b.el, "3")).y).toBeLessThan(0);
    a.t.destroy();
    b.t.destroy();
  });

  it("ends by itself", async () => {
    const { el, t } = mount("1", { duration: 0.1, stagger: 0 });
    t.update("2");
    await vi.waitFor(() => expect(el.innerHTML).toBe("2"), 3000);
  });

  it("animates to and from empty text", async () => {
    const { el, t } = mount("");
    t.update("42");
    await flushed();
    expect(glyphs(el)).toHaveLength(2);
    await finish(el);
    t.update("");
    await flushed();
    expect(glyphs(el)).toHaveLength(2);
    await finish(el);
    expect(el.innerHTML).toBe("");
  });

  it("joins updates made in the same tick into one", async () => {
    const { el, t } = mount("1");
    t.update("2");
    t.update("3");
    expect(t.value).toBe("3");
    await flushed();
    expect(glyphs(el).map((g) => g.textContent)).toEqual(["1", "3"]);
    const same = mount("1");
    same.t.update("2");
    same.t.update("1");
    await flushed();
    expect(same.el.innerHTML).toBe("1");
  });

  it("gives screen readers the new value as text", async () => {
    const { el, t } = mount("1");
    el.setAttribute("aria-label", "mine");
    t.update("2");
    await flushed();
    const read = el.cloneNode(true) as HTMLElement;
    read.querySelector("[aria-hidden]")!.remove();
    expect(read.textContent).toBe("2");
    expect(el.getAttribute("aria-label")).toBe("mine");
  });

  it("starts from text changed by someone else", async () => {
    const { el, t } = mount("1");
    el.textContent = "7";
    expect(t.value).toBe("7");
    t.update("8");
    await flushed();
    expect(glyphs(el).map((g) => g.textContent)).toEqual(["7", "8"]);
  });

  it("drops the line breaks of the HTML source", () => {
    const { el, t } = mount("\n    1,234\n  ");
    expect(t.value).toBe("1,234");
    expect(el.textContent).toBe("1,234");
  });
});

describe("falls back to a plain swap", () => {
  it.each([0, -1, NaN, Infinity])("with duration %s", (duration) => {
    const { el, t } = mount("1", { duration });
    t.update("2");
    expect(el.innerHTML).toBe("2");
  });
  it("without WAAPI", () => {
    const animate = Element.prototype.animate;
    try {
      Object.defineProperty(Element.prototype, "animate", { value: undefined, configurable: true });
      const { el, t } = mount("1");
      t.update("2");
      expect(el.innerHTML).toBe("2");
    } finally {
      Object.defineProperty(Element.prototype, "animate", { value: animate, writable: true, configurable: true });
    }
  });
  it("uses sampled keyframes without linear() easing", async () => {
    const supports = CSS.supports.bind(CSS);
    vi.spyOn(CSS, "supports").mockImplementation(((p: string, v: string) => !v?.startsWith("linear(") && supports(p, v)) as typeof CSS.supports);
    vi.resetModules();
    const fresh = (await import("../../src/dom?old-browser" as string)) as typeof import("../../src/dom");
    const { el } = mount("1");
    const h = fresh.createNumericText(el);
    h.update("2");
    await flushed();
    const frames = (anims(el)[0]!.effect as KeyframeEffect).getKeyframes();
    expect(frames.length).toBeGreaterThan(10);
    expect(frames[0]!.transform).toContain("scale");
    await finish(el);
    h.destroy();
    expect(el.innerHTML).toBe("2");
  });
  it("with reduced motion, unless told not to", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const a = mount("1");
    a.t.update("2");
    expect(a.el.innerHTML).toBe("2");
    const b = mount("1", { respectReducedMotion: false });
    b.t.update("2");
    await flushed();
    expect(anims(b.el).length).toBeGreaterThan(0);
  });
  it("when hidden, detached or destroyed", async () => {
    const a = mount("1", { css: "display:none" });
    a.t.update("2");
    await flushed();
    expect(a.el.innerHTML).toBe("2");
    const b = mount("1");
    b.t.update("2");
    b.wrap.remove();
    await flushed();
    expect(b.el.innerHTML).toBe("2");
    const c = mount("1");
    c.t.update("2");
    await flushed();
    c.t.destroy();
    expect(c.el.outerHTML).not.toContain("white-space");
    expect(c.el.innerHTML).toBe("2");
    c.t.update("3");
    expect(c.el.innerHTML).toBe("3");
  });
});

describe("leaves the host's own CSS alone", () => {
  const layouts: Record<string, { css?: string; parent?: string }> = {
    inline: {},
    "indented block": { css: "display:block;text-indent:20px" },
    absolute: { css: "position:absolute;right:20px;top:30px", parent: "position:relative;width:400px;height:200px" },
    "centred block": { css: "display:block;text-align:center", parent: "width:400px" },
    "right-aligned block": { css: "display:block;text-align:right", parent: "width:400px" },
    "border-box padding": { css: "display:inline-block;box-sizing:border-box;padding:12px 20px;border:3px solid" },
    "fixed width": { css: "display:inline-block;width:200px;text-align:center" },
    "stretched flex item": { css: "text-align:center", parent: "display:flex;flex-direction:column;width:400px" },
    "flex host": { css: "display:flex;justify-content:center;width:300px" },
    "scaled ancestor": { parent: "transform:scale(2.5);transform-origin:0 0" },
    "right to left": { css: "display:block", parent: "direction:rtl;width:400px" },
  };
  it.each(Object.entries(layouts))("%s", async (_, layout) => {
    const { el, t } = mount("$19.50", layout);
    const { display, position } = getComputedStyle(el);
    const host0 = el.getBoundingClientRect();
    const text0 = textRect(el);
    t.update("$1,234.50");
    await flushed();
    seek(el, 0);
    const start = getComputedStyle(el);
    expect([start.display, start.position]).toEqual([display, position]);
    // first frame: nothing has moved yet
    const host1 = el.getBoundingClientRect();
    for (const k of ["left", "top", "width", "height"] as const) expect(Math.abs(host1[k] - host0[k]), `host ${k}`).toBeLessThan(0.1);
    const kept = glyph(el, "$1").getBoundingClientRect();
    expect(Math.abs(kept.left - text0.left), "text left").toBeLessThan(0.1);
    // last frame: exactly where the plain text will be
    seek(el, 1e5);
    const host2 = el.getBoundingClientRect();
    const end = glyph(el, "$1").getBoundingClientRect();
    t.destroy();
    const host3 = el.getBoundingClientRect();
    const text3 = textRect(el);
    for (const k of ["left", "top", "width", "height"] as const) expect(Math.abs(host3[k] - host2[k]), `end host ${k}`).toBeLessThan(0.1);
    expect(Math.abs(end.left - text3.left), "end text left").toBeLessThan(0.1);
    expect(Math.abs(end.top + end.height / 2 - (text3.top + text3.height / 2)), "end text middle").toBeLessThan(1);
  });

  it("doesn't shift the kept glyphs of a fractional-width text", async () => {
    const { el, t } = mount("1,111,111", { css: "font-size:16.3px" });
    const x = textRect(el).left;
    t.update("1,111,112");
    await flushed();
    expect(Math.abs(glyph(el, "1,111,11").getBoundingClientRect().left - x)).toBeLessThan(0.02);
  });
});

describe("a change half-way", () => {
  const near = (a: ReturnType<typeof pose>, b: ReturnType<typeof pose>) => {
    for (const k of Object.keys(a) as (keyof typeof a)[]) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(0.02);
  };

  it("drops an interrupted digit before its stagger has made it visible", async () => {
    const { el, t } = mount("12", { stagger: 0.2 });
    t.update("34");
    await flushed();
    seek(el, 80);
    expect(pose(glyph(el, "4")).opacity).toBe(0);
    t.update("56");
    await flushed();
    expect(glyphs(el).map((g) => g.textContent)).not.toContain("4");
    expect(glyph(el, "3").isConnected).toBe(true);
    await finish(el);
    expect(el.innerHTML).toBe("56");
  });

  it("keeps custom arrivals that start visible even during a delay", async () => {
    const enter = structuredClone(DEFAULT_MOTION.enter);
    enter.opacity.from = 0.5;
    const { el, t } = mount("12", { stagger: 0.2, motion: { enter } });
    t.update("34");
    await flushed();
    seek(el, 80);
    const digit = glyph(el, "4");
    expect(pose(digit).opacity).toBeCloseTo(0.5);
    t.update("56");
    await flushed();
    expect(digit.isConnected).toBe(true);
    expect(pose(digit).opacity).toBeCloseTo(0.5);
    t.destroy();
  });

  it("matches four independent curves, including negative delays and interrupted motion", async () => {
    const { el, t, wrap } = mount("1");
    const ref = wrap.appendChild(document.createElement("span"));
    ref.style.display = "inline-block";
    const { enterTimings, exitTimings } = motionTimings(0.5, DEFAULT_MOTION.exit, DEFAULT_MOTION.enter);
    const props = [
      (v: number) => ({ translate: `0 ${v}em` }),
      (v: number) => ({ scale: String(v) }),
      (v: number) => ({ filter: `blur(${Math.max(0, v)}em)` }),
      (v: number) => ({ opacity: Math.max(0, Math.min(1, v)) }),
    ];
    const reference = (enter: boolean) => (enter ? enterTimings : exitTimings).map((curve, i) => {
      const frame = props[i]!;
      const frames = enter ? [frame(curve.from), frame(curve.to)] : [frame(curve.to)];
      return ref.animate(frames, { duration: curve.ms, delay: curve.delay, easing: curve.easing, fill: "both" });
    });
    t.update("2");
    await flushed();
    const digit = glyph(el, "2");
    const entering = [...digit.getAnimations(), ...reference(true)];
    const check = (animations: Animation[], time: number) => {
      for (const a of animations) {
        a.pause();
        a.currentTime = time;
      }
    };
    for (const ms of [0, 10, 30, 70, 120, 270, 490, 850, 110]) {
      check(entering, ms);
      near(pose(digit), pose(ref));
    }
    t.update("3");
    await flushed();
    const leaving = [...digit.getAnimations().filter((a) => !entering.includes(a)), ...reference(false)];
    for (const ms of [0, 10, 50, 100, 200, 300]) {
      check(entering, 110 + ms);
      check(leaving, ms);
      near(pose(digit), pose(ref));
    }
    t.destroy();
    ref.remove();
  });

  it("carries on from the glyphs' current pose", async () => {
    const { el, t } = mount("1");
    t.update("2");
    await flushed();
    seek(el, 90);
    const [one, two] = [glyph(el, "1"), glyph(el, "2")];
    const before = [pose(one), pose(two)] as const;
    expect(before[1].opacity).toBeGreaterThan(0.2);
    expect(before[1].opacity).toBeLessThan(0.9);
    t.update("3");
    await flushed();
    expect(glyphs(el).map((g) => g.textContent)).toEqual(["1", "2", "3"]);
    near(pose(one), before[0]);
    near(pose(two), before[1]);
    await finish(el);
    expect(el.innerHTML).toBe("3");
  });

  it("lets a glyph that stays finish arriving", async () => {
    const { el, t } = mount("19");
    t.update("20");
    await flushed();
    seek(el, 90);
    const two = glyph(el, "2");
    const before = pose(two);
    t.update("21");
    await flushed();
    expect(two.isConnected).toBe(true);
    near(pose(two), before);
    expect(glyphs(el).filter((g) => g.textContent === "2")).toHaveLength(1);
  });

  it("keeps width and kept text continuous, even when it splits a moving run", async () => {
    const { el, t } = mount("9 items", { css: "display:inline-block" });
    t.update("1000 items");
    await flushed();
    seek(el, 120);
    const width = el.getBoundingClientRect().width;
    // one letter's place: how many letters share an element depends on the browser's kerning
    const letter = (ch: string) => {
      const node = glyphs(el).find((g) => g.textContent!.includes(ch))!.firstChild!;
      const r = document.createRange();
      r.setStart(node, node.textContent!.indexOf(ch));
      r.setEnd(node, node.textContent!.indexOf(ch) + 1);
      return r.getBoundingClientRect().left;
    };
    const m = letter("m");
    t.update("1000 itemz");
    await flushed();
    expect(Math.abs(el.getBoundingClientRect().width - width)).toBeLessThan(0.1);
    expect(Math.abs(letter("m") - m)).toBeLessThan(0.5); // WebKit rounds a letter by its neighbours
    await finish(el);
    expect(el.innerHTML).toBe("1000 itemz");
  });

  it("stays bounded when updated on every frame, then settles", async () => {
    const { el, t } = mount("0", { duration: 0.2, stagger: 0.05 });
    let most = 0;
    for (let i = 1; i <= 60; i++) {
      t.update(i * 1237);
      await new Promise(requestAnimationFrame);
      most = Math.max(most, glyphs(el).length);
    }
    expect(most).toBeLessThan(90);
    await vi.waitFor(() => expect(el.innerHTML).toBe(new Intl.NumberFormat().format(60 * 1237)), 3000);
  });
});

describe("options", () => {
  const goesUp = (el: Element, text: string) => {
    seek(el, 0);
    return pose(glyph(el, text)).y > 0;
  };
  it("compares numbers, not their formatted text", async () => {
    const { el, t } = mount("", { locale: "de-DE", respectReducedMotion: false });
    t.update(999);
    await finish(el);
    t.update(1234);
    await flushed();
    expect(goesUp(el, "4")).toBe(true);
  });
  it("resets one set to undefined", async () => {
    const { el, t } = mount("1", { trend: "down" });
    t.configure({ trend: undefined });
    t.update("2");
    await flushed();
    expect(goesUp(el, "2")).toBe(true);
  });
  it("has one layout pass for many updates", async () => {
    const many = Array.from({ length: 20 }, () => mount("12,345"));
    const log: string[] = [];
    const remove = Element.prototype.remove;
    const read = Range.prototype.getBoundingClientRect;
    vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(function (this: Range) {
      log.push("read");
      return read.call(this);
    });
    vi.spyOn(Element.prototype, "remove").mockImplementation(function (this: Element) {
      log.push("write");
      return remove.call(this);
    });
    many.forEach(({ t }) => t.update("67,890"));
    await flushed();
    expect(log.lastIndexOf("read")).toBeLessThan(log.indexOf("write"));
  });
  it("creates on a detached element and works once it's attached", async () => {
    const el = document.createElement("span");
    el.textContent = "1";
    const t = createNumericText(el);
    document.body.append(el);
    t.update("2");
    await flushed();
    expect(glyphs(el)).toHaveLength(2);
  });
});

describe("browser lifecycle", () => {
  it("restores inline layout when wrapping is disabled", () => {
    const { el, t } = mount("1", { wrap: true });
    expect(el.style.display).toBe("inline-block");
    t.configure({ wrap: false });
    expect(el.style.display).toBe("");
  });

  it("settles an externally cancelled roll exactly once", async () => {
    const onRollEnd = vi.fn();
    const { el, t } = mount("123", { onRollEnd });
    t.update("456");
    await flushed();
    for (const a of anims(el)) a.cancel();
    await vi.waitFor(() => expect(el.innerHTML).toBe("456"));
    expect(onRollEnd.mock.calls).toEqual([[{ value: "456", animated: false }]]);
    t.update("789");
    await flushed();
    expect(anims(el).length).toBeGreaterThan(0);
  });

  it.each(["resize", "loadingdone"])("restores plain text on %s", async (type) => {
    const { el, t } = mount("1");
    t.update("2");
    await flushed();
    expect(anims(el).length).toBeGreaterThan(0);
    (type === "resize" ? window : document.fonts).dispatchEvent(new Event(type));
    expect(el.innerHTML).toBe("2");
  });

  it("reflows wrapped text after its container changes width", async () => {
    const { el, t, wrap } = mount("Old text", { wrap: true, parent: "width:320px", duration: 5 });
    t.update("This text needs another line");
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(anims(el).length).toBeGreaterThan(0);
    wrap.style.width = "100px";
    await vi.waitFor(() => expect(el.innerHTML).toBe("This text needs another line"));
  });

  it("skips clipped counters until they scroll into view", async () => {
    const { el, t, wrap } = mount("1", { parent: "height:60px;overflow:auto", css: "display:block;margin-top:150px" });
    const observed = () => new Promise<void>((resolve) => {
      const observer = new IntersectionObserver(() => { observer.disconnect(); requestAnimationFrame(() => resolve()); });
      observer.observe(el);
    });
    await observed();
    t.update("2");
    await flushed();
    expect(el.innerHTML).toBe("2");
    wrap.scrollTop = 150;
    await observed();
    t.update("3");
    await flushed();
    expect(anims(el).length).toBeGreaterThan(0);
  });
});
