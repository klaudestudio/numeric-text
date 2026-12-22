"use client";
import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { createNumericText, formatValue, type NumericTextHandle, type NumericTextOptions } from "./dom";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type NumericTextProps = NumericTextOptions & {
  value: string | number;
  as?: "span" | "div" | "p" | "h1" | "h2" | "h3" | "strong";
} & Omit<ComponentPropsWithoutRef<"span">, "children">;

/** `<NumericText value={count} />` — rolls like SwiftUI's numericText. */
export const NumericText = forwardRef<HTMLElement, NumericTextProps>(function NumericText(
  { value, as = "span", trend, format, locale, respectReducedMotion, duration, stagger, motion, wrap, onRollStart, onRollEnd, style, ...rest },
  forwarded,
) {
  const ref = useRef<HTMLElement>(null);
  const h = useRef<NumericTextHandle | null>(null);
  // a removed prop arrives as undefined, which puts its default back
  const opts: NumericTextOptions = { trend, format, locale, respectReducedMotion, duration, stagger, motion, wrap, onRollStart, onRollEnd };
  // React renders the first value only; later values are applied imperatively. A different `as`
  // is a new element, so it gets a first value of its own.
  const first = useRef<{ as: string; text: string } | null>(null);
  if (first.current?.as !== as) first.current = { as, text: formatValue(value, opts) };

  useImperativeHandle(forwarded, () => ref.current!, [as]);
  useIso(() => {
    const host = ref.current!;
    const handle = (h.current = createNumericText(host, opts));
    // the server may have formatted for another locale: correct that without rolling
    handle.set(value);
    return () => handle.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [as]);
  useIso(() => {
    h.current?.configure(opts);
    h.current?.update(value);
  });
  // set here too, so line breaks show in server-rendered HTML
  const css = { ...style, whiteSpace: wrap ? "pre-wrap" : "pre" } as const;
  return createElement(as, { ...rest, style: css, ref, suppressHydrationWarning: true }, first.current.text);
});

export type { NumericTextOptions } from "./dom";
