import { afterEach, describe, expect, it } from "vitest";
import type { KkNumericText } from "../../src/element";
import { finish, flushed, glyph, glyphs, pose, seek } from "./util";

// created before the element is defined, like server-rendered HTML with a lazy script
const early = document.createElement("kk-numeric-text") as KkNumericText;
early.textContent = "1";
early.value = "7";
early.options = { trend: "down" };
document.body.append(early);
const { defineNumericText } = await import("../../src/element");

const make = (setup: (el: KkNumericText) => void = () => {}) => {
  const el = document.createElement("kk-numeric-text");
  setup(el);
  document.body.append(el);
  return el;
};
const direction = async (el: Element, text: string) => {
  await flushed();
  seek(el, 0);
  return pose(glyph(el, text)).y > 0 ? "up" : "down";
};

describe("<kk-numeric-text>", () => {
  afterEach(() => document.body.replaceChildren());

  it("picks up properties set before it was defined", async () => {
    expect(early.value).toBe("7");
    expect(Object.keys(early)).toEqual([]);
    await finish(early);
    early.value = "8";
    expect(await direction(early, "8")).toBe("down");
    await finish(early);
    expect(early.innerHTML).toBe("8");
  });

  it("registers aliases once and keeps their value bindings", async () => {
    for (const tag of ["my-score", "my-price"]) {
      defineNumericText(tag);
      defineNumericText(tag);
      const el = document.createElement(tag) as KkNumericText;
      el.setAttribute("value", "1");
      document.body.append(el);
      expect(el.value).toBe("1");
      el.value = "2";
      await flushed();
      expect(glyphs(el)).toHaveLength(2);
      await finish(el);
      expect(el.innerHTML).toBe("2");
    }
  });

  it("shows its first value without rolling", async () => {
    const el = make((e) => (e.value = 1234));
    await flushed();
    expect(glyphs(el)).toHaveLength(0);
    expect(el.innerHTML).toBe(new Intl.NumberFormat().format(1234));
    const attr = make((e) => e.setAttribute("value", "5"));
    expect(attr.innerHTML).toBe("5");
  });

  it("reads its value before it's connected", () => {
    const el = document.createElement("kk-numeric-text");
    el.value = "9";
    expect(el.value).toBe("9");
  });

  it("ignores source whitespace", () => {
    const el = make((e) => (e.innerHTML = "\n  1,234\n"));
    expect(el.value).toBe("1,234");
    expect(el.innerHTML).toBe("1,234");
  });

  it("has a trend property, and lets the attribute win over options", async () => {
    const el = make((e) => (e.value = "1"));
    el.options = { trend: "down" };
    expect(el.trend).toBe("down");
    el.trend = "up";
    expect(el.getAttribute("trend")).toBe("up");
    el.value = "0";
    expect(await direction(el, "0")).toBe("up");
    el.trend = null;
    expect(el.trend).toBe("down");
  });

  it("reformats a number when options change", async () => {
    const el = make((e) => (e.value = 5));
    el.options = { locale: "en-US", format: { style: "currency", currency: "USD" } };
    expect(el.value).toBe("$5.00");
    await finish(el);
    expect(el.innerHTML).toBe("$5.00");
  });

  it("sends bubbling events", async () => {
    const el = make((e) => (e.value = "1"));
    const log: unknown[] = [];
    const note = (e: Event) => log.push([e.type, (e as CustomEvent).detail]);
    document.body.addEventListener("rollstart", note);
    document.body.addEventListener("rollend", note);
    el.value = "2";
    await flushed();
    await finish(el);
    expect(log).toEqual([["rollstart", { from: "1", to: "2" }], ["rollend", { value: "2", animated: true }]]);
  });

  it("keeps the line breaks of a value", () => {
    const el = make((e) => (e.value = "Total\n1,234"));
    expect(el.value).toBe("Total\n1,234");
    expect(el.textContent).toBe("Total\n1,234");
  });

  it("survives being moved", async () => {
    const el = make((e) => (e.value = "1"));
    el.value = "2";
    await flushed();
    const box = document.createElement("div");
    document.body.append(box);
    box.append(el);
    expect(el.innerHTML).toBe("2");
    el.value = "3";
    await flushed();
    expect(glyphs(el)).toHaveLength(2);
  });
});
