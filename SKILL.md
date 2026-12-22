---
name: klaudestudio-numeric-text
description: Animate changing numbers/text like SwiftUI's .contentTransition(.numericText()) with @klaudestudio/numeric-text. Use for counters, prices, stats, timers, odometer/rolling digits, or any label whose value updates and should roll instead of snapping, in any framework or plain HTML.
---

# @klaudestudio/numeric-text

Rolls changed glyphs like SwiftUI's `numericText` transition: it keeps the common prefix and suffix, staggers left to right by position, and shrinks and blurs leaving glyphs as they lift away while new ones rise from below. Zero dependencies, about 5.3 kB gz, WAAPI only.

## Install

```sh
npm i @klaudestudio/numeric-text
```

## Pick an API

| Situation | Use |
| --- | --- |
| Plain HTML / any framework | `import "@klaudestudio/numeric-text/element"`, then `<kk-numeric-text>1,234</kk-numeric-text>` and set `el.value = …` |
| React | `import { NumericText } from "@klaudestudio/numeric-text/react"` → `<NumericText value={count} />` |
| Existing element | `const t = createNumericText(el); t.update(42)` |

```tsx
<NumericText value={price} format={{ style: "currency", currency: "USD" }} locale="en-US" />
<NumericText value={`${minutes} min`} trend="down" />
```

## Options

- `value`: a string or number. Numbers go through `Intl.NumberFormat(locale, format)`.
- `trend`: `auto` (the default; it compares the values when you pass numbers, otherwise the first number that differs in the text, so pass numbers with `format` for locales like `de-DE`), `up` or `down`. This sets which way glyphs roll.
- `duration` (default 0.5 s, SwiftUI's default) scales the whole animation. `stagger` (default 0.18 s) is the total left-to-right spread.
- `respectReducedMotion` defaults to true.
- `wrap` (default false) lets long text wrap in its container. Line breaks in a value are always kept.
- `onRollStart({ from, to })` and `onRollEnd({ value, animated })`; the custom element also sends bubbling `rollstart` and `rollend` events.

## Rules

- Style it like normal text: font, size and colour are inherited. It works inline and keeps the baseline. Only `white-space` is set on the element; it keeps its own `display`, so a `span` stays inline (add `inline-block` if it needs vertical margins).
- Off-screen elements swap without animating, so there's no need for your own visibility checks.
- Update it as often as you like: a change mid-roll carries on from the current pose.
- Pass the **formatted** string you want shown, or a number with `format`. Don't hand-format the number and also pass `format`.
- For tabular counters, add `font-variant-numeric: tabular-nums` yourself. SwiftUI doesn't force it, so the package doesn't either.
- Initial content is server-rendered text. In React the first render prints the value, and later values animate.
- Don't wrap the value in your own keyed span or animate it with another library. Updates should just change `value`.

## Links

- Docs and full API: README.md in this package, or https://github.com/klaudestudio/numeric-text
- Docs site: https://numeric-text.klaude.studio/docs
- Examples and playground: https://numeric-text.klaude.studio
- Comparison with SwiftUI: https://numeric-text.klaude.studio/#compare
- Author: Klaude Studio by briedbotato (https://x.com/briedbotato)
