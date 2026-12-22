import { createNumericText, type NumericTextOptions } from "../../src/dom";

/** Updates are flushed in a microtask. */
export const flushed = () => Promise.resolve().then(() => {});
export const anims = (el: Element) => el.getAnimations({ subtree: true });
/** Freeze everything `ms` into the animation. */
export const seek = (el: Element, ms: number) =>
  anims(el).forEach((a) => {
    a.pause();
    a.currentTime = ms;
  });
export const finish = async (el: Element) => {
  await flushed();
  for (let i = 0; i < 5 && anims(el).length; i++) {
    anims(el).forEach((a) => a.finish());
    await new Promise((r) => setTimeout(r, 30));
  }
};
/** The moving glyph elements. */
export const glyphs = (el: Element) => [...(el.querySelector("[aria-hidden]")?.children ?? [])] as HTMLElement[];
export const glyph = (el: Element, text: string) => glyphs(el).find((g) => g.textContent === text)!;
export const pose = (el: Element) => {
  const { opacity, scale, translate, filter } = getComputedStyle(el);
  const n = (s: string) => (s.match(/-?[\d.]+(e-?\d+)?/g) ?? ["0"]).map(Number);
  const [x = 0, y = 0] = n(translate);
  return { opacity: +opacity, scale: n(scale)[0]!, x, y, blur: n(filter)[0]! };
};
/** Where the text itself is drawn. */
export const textRect = (el: Element) => {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect();
};
/** A host inside its own container, ready to update. */
export function mount(text: string, { css = "", parent = "", ...options }: NumericTextOptions & { css?: string; parent?: string } = {}) {
  const wrap = document.createElement("div");
  wrap.style.cssText = `font:32px/1.5 Arial;${parent}`;
  const el = document.createElement("span");
  if (css) {
    // through a stylesheet, as an app would
    const sheet = document.createElement("style");
    const cls = `t${Math.random().toString(36).slice(2)}`;
    sheet.textContent = `.${cls}{${css}}`;
    wrap.append(sheet);
    el.className = cls;
  }
  el.textContent = text;
  wrap.append(el);
  document.body.append(wrap);
  return { wrap, el, t: createNumericText(el, options) };
}
