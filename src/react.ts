"use client";
import { createElement, useEffect, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { createNumericText, type NumericTextHandle, type NumericTextOptions } from "./dom";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type NumericTextProps = NumericTextOptions & {
  value: string | number;
  as?: "span" | "div" | "p" | "h1" | "h2" | "h3" | "strong";
} & Omit<ComponentPropsWithoutRef<"span">, "children">;

/** `<NumericText value={count} />` — rolls like SwiftUI's numericText. */
export function NumericText({ value, as = "span", trend, format, locale, respectReducedMotion, duration, stagger, motion, ...rest }: NumericTextProps) {
  const ref = useRef<HTMLElement>(null);
  const h = useRef<NumericTextHandle | null>(null);
  const opts: NumericTextOptions = { trend, format, locale, respectReducedMotion, duration, stagger, motion };
  for (const k of Object.keys(opts) as (keyof NumericTextOptions)[]) if (opts[k] === undefined) delete opts[k];
  // the first value only: computed once, not on every render
  const initial = useRef<string | null>(null);
  initial.current ??= typeof value === "number" ? new Intl.NumberFormat(locale, format).format(value) : value;

  useIso(() => {
    h.current = createNumericText(ref.current!, opts);
    return () => h.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useIso(() => {
    h.current?.configure(opts);
    h.current?.update(value);
  });
  // React renders the first value only; later values are applied imperatively.
  return createElement(as, { ...rest, ref, suppressHydrationWarning: true }, initial.current);
}

export type { NumericTextOptions } from "./dom";
