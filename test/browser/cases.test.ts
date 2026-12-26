import { afterEach, describe, expect, it } from "vitest";
import { CASES, RTL } from "./cases";
import { anims, finish, flushed, glyphs, mount, seek } from "./util";

afterEach(() => document.body.replaceChildren());

type Drawn = { ch: string; x: number; right: number; y: number };

/** Every letter drawn inside an element, with its place on the page. */
function letters(root: Element): Drawn[] {
  const out: Drawn[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walk.nextNode()) {
    const node = walk.currentNode;
    let i = 0;
    for (const { segment } of new Intl.Segmenter().segment(node.textContent!)) {
      range.setStart(node, i);
      range.setEnd(node, (i += segment.length));
      const r = range.getBoundingClientRect();
      if (segment.trim()) out.push({ ch: segment, x: r.left, right: r.right, y: r.top + r.height / 2 });
    }
  }
  return out;
}

/** The letters of `plain` are all drawn in `moving`, in the same places (by either edge: kerning moves the other one). */
function same(moving: Drawn[], plain: Drawn[], when: string) {
  const left = [...moving];
  for (const p of plain) {
    const i = left.findIndex((m) => m.ch === p.ch && Math.min(Math.abs(m.x - p.x), Math.abs(m.right - p.right)) < 1.5 && Math.abs(m.y - p.y) < 1.5);
    const near = moving.filter((m) => m.ch === p.ch).map((m) => `${m.x.toFixed(1)},${m.y.toFixed(1)}`);
    expect(i, `${when}: “${p.ch}” belongs at ${p.x.toFixed(1)},${p.y.toFixed(1)}; drawn at ${near.join(" ") || "nowhere"}`).toBeGreaterThan(-1);
    left.splice(i, 1);
  }
  expect(left.map((l) => l.ch).join(""), `${when}: extra letters`).toBe("");
}

const visible = (el: Element) => glyphs(el).filter((g) => +getComputedStyle(g).opacity > 0.5).flatMap(letters);

async function check(from: string, to: string, css = "display:block", parent = "width:900px") {
  const { el, t } = mount("", { css, parent });
  t.set(from);
  expect(t.value).toBe(from);
  const before = letters(el);
  const h0 = el.getBoundingClientRect().height;
  t.update(to);
  await flushed();
  if (!anims(el).length) return expect(t.value).toBe(to);
  seek(el, 0);
  same(visible(el), before, "first frame");
  if (from) expect(Math.abs(el.getBoundingClientRect().height - h0), "first height").toBeLessThan(1);
  seek(el, 1e5);
  const moved = visible(el);
  const h1 = el.getBoundingClientRect().height;
  t.set(to);
  expect(el.textContent).toBe(to);
  expect(t.value).toBe(to);
  same(moved, letters(el), "last frame");
  if (to) expect(Math.abs(el.getBoundingClientRect().height - h1), "last height").toBeLessThan(1);
}

const pairs = (list: [string, string[]][]) =>
  list.flatMap(([label, v]) => v.slice(1).map((to, i) => [`${label}: ${JSON.stringify(v[i])} → ${JSON.stringify(to)}`, v[i]!, to] as const));

describe("starts and ends exactly where the plain text is", () => {
  it.each(pairs(CASES))("%s", (_, from, to) => check(from, to));
  // a font that kerns Arabic (on Apple systems; others fall back to one of their own)
  it.each(pairs(RTL))("kerned Arabic: %s", (_, from, to) => check(from, to, 'display:block;font-family:"Geeza Pro","Noto Naskh Arabic",serif'));
  it.each(pairs(RTL))("right to left: %s", (_, from, to) => check(from, to, "display:block", "direction:rtl;width:900px"));
});

describe("several lines", () => {
  it.each(["left", "center", "right"])("aligned %s", (align) => check("a\n1,234\nb", "Total\n12,345\nb", `display:block;text-align:${align}`));

  it("slides kept lines down when one arrives above", async () => {
    const { el, t } = mount("1,234", { css: "display:block" });
    t.update("Total\n1,234");
    await flushed();
    const kept = glyphs(el).find((g) => g.textContent === "1,234")!;
    seek(el, 0);
    const y = kept.getBoundingClientRect().top;
    seek(el, 1e5);
    expect(kept.getBoundingClientRect().top - y).toBeGreaterThan(30);
  });
});

describe("wrap", () => {
  const long = ["Your order is on the way", "Your order was delivered this morning", "Your order is late"];
  const layouts: [string, string, string][] = [
    ["block", "display:block", "width:240px"],
    ["centred block", "display:block;text-align:center", "width:240px"],
    ["inline-block", "display:inline-block", "width:240px"],
    ["flex item", "", "display:flex;width:240px"],
    ["padded", "display:block;padding:10px 14px;box-sizing:border-box", "width:240px"],
  ];
  for (const [name, css, parent] of layouts)
    it(`${name}: lines break where the plain text breaks`, async () => {
      for (let i = 0; i < long.length - 1; i++) {
        const { el, t } = mount(long[i]!, { css, parent, wrap: true });
        const before = letters(el);
        const box0 = el.getBoundingClientRect();
        expect(new Set(before.map((l) => Math.round(l.y))).size).toBeGreaterThan(1);
        t.update(long[i + 1]!);
        await flushed();
        seek(el, 0);
        same(visible(el), before, "first frame");
        expect(Math.abs(el.getBoundingClientRect().height - box0.height)).toBeLessThan(1);
        seek(el, 1e5);
        const moved = visible(el);
        const box1 = el.getBoundingClientRect();
        t.set(long[i + 1]!);
        same(moved, letters(el), "last frame");
        expect(Math.abs(el.getBoundingClientRect().height - box1.height)).toBeLessThan(1);
      }
    });

  it("can be interrupted", async () => {
    const { el, t } = mount(long[0]!, { css: "display:block", parent: "width:240px", wrap: true });
    t.update(long[1]!);
    await flushed();
    seek(el, 120);
    const kept = glyphs(el).find((g) => g.textContent!.startsWith("Your order"))!.getBoundingClientRect();
    t.update(long[2]!);
    await flushed();
    const now = glyphs(el).find((g) => g.textContent!.startsWith("Your order"))!.getBoundingClientRect();
    expect(Math.abs(now.left - kept.left) + Math.abs(now.top - kept.top)).toBeLessThan(0.1);
    await finish(el);
    expect(el.innerHTML).toBe(long[2]);
  });
});

it("keeps split numeric runs aligned through interrupted insertions and deletions", async () => {
  const { el, t } = mount("123,456.78", { css: "font:32px system-ui" });
  const reference = el.cloneNode(false) as HTMLElement;
  el.parentElement!.append(reference);
  for (const value of ["123,456.79", "123,466.79", "9,123,466.79", "9,123,466.7", "9,466.7", "466.7"]) {
    t.update(value);
    await flushed();
    seek(el, 1e5);
    const actual = visible(el);
    el.style.display = "none";
    reference.textContent = value;
    same(actual, letters(reference), value);
    reference.textContent = "";
    el.style.display = "";
  }
  t.destroy();
});
