import { StrictMode, act, createElement, createRef } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NumericText, type NumericTextProps } from "../../src/react";
import { finish, flushed, glyph, glyphs, pose, seek } from "./util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let box: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});
const render = (props: NumericTextProps & { ref?: React.Ref<HTMLElement> }) => act(async () => root.render(createElement(NumericText, props)));
const host = () => box.firstElementChild as HTMLElement;

describe("<NumericText>", () => {
  it("shows the first value, then rolls", async () => {
    await render({ value: 1, className: "x" });
    expect(host().innerHTML).toBe("1");
    await render({ value: 2, className: "y" });
    expect(glyphs(host())).toHaveLength(2);
    await finish(host());
    expect(host().innerHTML).toBe("2");
    expect(host().className).toBe("y");
  });

  it("forwards refs", async () => {
    const ref = createRef<HTMLElement>();
    await render({ value: 1, ref });
    expect(ref.current).toBe(host());
    await render({ value: 1, as: "h1", ref });
    expect(ref.current).toBe(host());
    expect(host().tagName).toBe("H1");
  });

  it("puts the default back when a prop is removed", async () => {
    await render({ value: 1, trend: "down" });
    await render({ value: 2 });
    seek(host(), 0);
    expect(pose(glyph(host(), "2")).y).toBeGreaterThan(0);
  });

  it("keeps the value and keeps rolling when `as` changes", async () => {
    await render({ value: 1 });
    await render({ value: 2 });
    await render({ value: 2, as: "div" });
    expect(host().innerHTML).toBe("2");
    await render({ value: 3, as: "div" });
    expect(glyphs(host()).map((g) => g.textContent)).toEqual(["2", "3"]);
  });

  it("server-renders line breaks, and calls back when a roll ends", async () => {
    expect(renderToString(createElement(NumericText, { value: "a\nb" }))).toContain("white-space:pre");
    const ends: unknown[] = [];
    const onRollEnd = (d: unknown) => ends.push(d);
    await render({ value: "a\n1", onRollEnd });
    expect(host().textContent).toBe("a\n1");
    await render({ value: "a\n2", onRollEnd });
    await finish(host());
    expect(ends).toEqual([{ value: "a\n2", animated: true }]);
  });

  it("works in StrictMode", async () => {
    const strict = (value: number) => act(async () => root.render(createElement(StrictMode, null, createElement(NumericText, { value }))));
    await strict(1);
    expect(host().innerHTML).toBe("1");
    await strict(2);
    expect(glyphs(host())).toHaveLength(2);
  });

  it("hydrates text formatted for another locale without rolling", async () => {
    const view = (locale: string) => createElement(NumericText, { value: 1234.5, locale });
    const el = document.body.appendChild(document.createElement("div"));
    el.innerHTML = renderToString(view("en-US"));
    expect(el.textContent).toBe("1,234.5");
    let r!: ReturnType<typeof hydrateRoot>;
    await act(async () => void (r = hydrateRoot(el, view("de-DE"))));
    await flushed();
    expect(el.firstElementChild!.innerHTML).toBe("1.234,5");
    await act(async () => r.unmount());
    el.remove();
  });
});
