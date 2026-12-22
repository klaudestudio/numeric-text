# @klaudestudio/numeric-text

SwiftUI's `.contentTransition(.numericText())` for the web. When the text changes, the glyphs that changed roll, shrink and blur out while the new ones rise in, from left to right, the way they do on iOS.

<p align="center"><img src="media/demo.gif" alt="SwiftUI in the iOS Simulator above, this package in Safari below" width="440"></p>
<p align="center"><sub>Top: SwiftUI in the iOS Simulator. Bottom: this package in Safari, captured at the same moments.</sub></p>

**[Playground and frame-by-frame comparison with SwiftUI → kit.klaude.studio/numeric-text](https://kit.klaude.studio/numeric-text)**

[![npm](https://img.shields.io/npm/v/@klaudestudio/numeric-text?color=171717&label=npm)](https://www.npmjs.com/package/@klaudestudio/numeric-text)
![gzip](https://img.shields.io/badge/gzip-5.3%20kB-171717)
![dependencies](https://img.shields.io/badge/dependencies-0-171717)

- **Measured, not eyeballed.** Every curve is fitted to SwiftUI frames recorded at 120 fps in the iOS 26 Simulator.
- **Any framework.** It ships as a custom element, a React component, and a plain function that works on any element.
- **Light.** About 5.3 kB gzipped (5.8 kB for the custom element), with no dependencies and no `requestAnimationFrame` loop. Everything runs on the Web Animations API.
- **Interruptible.** Change the value mid-roll and the glyphs carry on from where they are, as in SwiftUI. Nothing snaps or restarts.
- **Idle when nobody's looking.** Off-screen elements and background tabs swap the text instead of animating it.
- **Plain text at rest.** Glyphs are split into spans only while they move, so selection, copy, kerning and SSR all behave normally.

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Frameworks](#frameworks)
- [API](#api)
- [How it matches SwiftUI](#how-it-matches-swiftui)
- [Accessibility](#accessibility)
- [Browser support](#browser-support)
- [Gotchas](#gotchas)
- [For AI coding agents](#for-ai-coding-agents)

## Install

```sh
npm i @klaudestudio/numeric-text
# or: pnpm add / yarn add / bun add @klaudestudio/numeric-text
```

## Quick start

### HTML (custom element)

```html
<script type="module">
  import "@klaudestudio/numeric-text/element";
</script>

<kk-numeric-text id="count">1,234</kk-numeric-text>

<script type="module">
  const el = document.getElementById("count");
  el.value = "1,235"; // rolls
</script>
```

The text inside the element is the first value. It's readable and indexable before any JavaScript runs.

### React

```tsx
import { NumericText } from "@klaudestudio/numeric-text/react";

function Counter({ count }: { count: number }) {
  return <NumericText value={count} />;
}

<NumericText value={price} format={{ style: "currency", currency: "USD" }} locale="en-US" />
<NumericText value={`${minutes} min`} trend="down" className="text-5xl font-semibold" />
```

### Any element (vanilla JS)

```ts
import { createNumericText } from "@klaudestudio/numeric-text";

const text = createNumericText(document.querySelector("#score")!);
text.update(42);
text.update("43 points");
```

## Frameworks

The custom element works anywhere. Import `@klaudestudio/numeric-text/element` once, then:

| Framework | Usage |
| --- | --- |
| **Vue** | `<kk-numeric-text :value="count" />`. Tell the compiler about the tag: `compilerOptions.isCustomElement = (tag) => tag.startsWith("kk-")`. |
| **Svelte** | `<kk-numeric-text value={count} />` |
| **Solid** | `<kk-numeric-text prop:value={count()} />` |
| **Angular** | `<kk-numeric-text [value]="count"></kk-numeric-text>`, with `schemas: [CUSTOM_ELEMENTS_SCHEMA]` |
| **Next.js / RSC** | `@klaudestudio/numeric-text/react` already starts with `"use client"`. Server Components can render it directly, and the first value is server-rendered. |

## API

### `<kk-numeric-text>`

| Attribute / property | Type | Notes |
| --- | --- | --- |
| `value` | `string \| number` | Set it to animate to new text. Works as an attribute or a property. |
| `trend` | `"auto" \| "up" \| "down"` | Roll direction. Works as an attribute or a property. |
| `rollstart`, `rollend` (events) | `CustomEvent` | They bubble. `detail` is the same as for `onRollStart` and `onRollEnd` below. |
| `options` (property) | `NumericTextOptions` | Any of the options below. Assigning it replaces the previous options. The `trend` attribute wins over `options.trend`. |

The `/element` entry registers the tag on import. It also exports `KkNumericText` and `defineNumericText(tag?)`, if you want to register it under another name.

### `<NumericText>` (React)

```ts
type NumericTextProps = NumericTextOptions & {
  value: string | number;
  as?: "span" | "div" | "p" | "h1" | "h2" | "h3" | "strong"; // default "span"
} & /* any <span> props, and `ref` */;
```

Removing an option prop puts its default back.

### `createNumericText(element, options?)`

Turns any element into a numeric text. The element's current text is the starting value.

```ts
function createNumericText(host: HTMLElement, options?: NumericTextOptions): NumericTextHandle;

type NumericTextHandle = {
  update(value: string | number): void;      // animate to new text
  set(value: string | number): void;         // change the text without animating
  readonly value: string;                     // current (formatted) text
  configure(options: NumericTextOptions): void;
  destroy(): void;                            // stop, leave plain text; later updates just swap it
};
```

### Options

| Option | Default | Notes |
| --- | --- | --- |
| `trend` | `"auto"` | `"up"` or `"down"` set the roll direction. `"auto"` compares the values when you pass numbers. With strings it compares the first number that differs between the old and new text, and rolls up when there are none to compare. A lone separator is ambiguous: `1,234` is read as a thousand, `1.234` as a decimal, so pass numbers for locales like `de-DE`. |
| `format` | none | `Intl.NumberFormatOptions`, used when `value` is a number. |
| `locale` | browser | Passed to `Intl.NumberFormat`. |
| `duration` | `0.5` | Seconds. Matches SwiftUI's default animation, and every curve scales with it. `0` turns the animation off. |
| `stagger` | `0.18` | Seconds between the first and the last changed glyph. |
| `respectReducedMotion` | `true` | With `prefers-reduced-motion: reduce`, the text just swaps. |
| `wrap` | `false` | Lets long text wrap at its container's edge. An inline element becomes `inline-block`. |
| `onRollStart` | none | `({ from, to }) => void`, when glyphs start to move. Not called when the text just swaps. |
| `onRollEnd` | none | `({ value, animated }) => void`, once per roll, when the element holds plain text again. `animated` is `false` when the text just swapped: off-screen, reduced motion, `duration: 0`. An interrupted roll ends once, with the last value. |
| `motion` | fitted | `{ exit?, enter? }`: replaces the fitted per-property curves. This is an escape hatch; see `DEFAULT_MOTION`. |

### Lower-level exports

These come from `@klaudestudio/numeric-text`, or from `/core` with no DOM code.

| Export | What it does |
| --- | --- |
| `diff(from, to)` | Returns `{ prefix, suffix, from, to }`: the shared leading and trailing graphemes, and what's left of each string. |
| `graphemes(text)` | Splits text into the pieces that roll: user-perceived characters (`Intl.Segmenter`), with Arabic words kept whole. |
| `rollsUp(from, to, trend?)` | The direction rule described under `trend`. |
| `spring(t, duration, bounce)` | Position of a SwiftUI `.spring(duration:bounce:)` at `t` seconds. |
| `settleTime(duration, bounce)` | Seconds until that spring stays within 0.1 % of its target. |
| `springEasing(duration, bounce)` | A CSS `linear()` easing that reproduces the spring, plus its length in seconds. |
| `curveTiming(curve, k?, cut?)` | Turns one fitted `Curve` into Web Animations timing values. |
| `staggerDelay(x, start, end, total)` | Delay for a glyph whose left edge is at `x`. |
| `DEFAULT_MOTION` | The fitted motion: `{ duration, stagger, exit, enter }`. `exit` and `enter` each hold a `Curve` for `y`, `scale`, `blur` and `opacity`. |

Types: `NumericTextOptions`, `NumericTextHandle`, `MotionConfig`, `GlyphMotion`, `Curve`, `Diff`, `Trend`.

## How it matches SwiftUI

I recorded `Text(value).contentTransition(.numericText(value:))` in the iOS 26 Simulator, across 25 transitions: counting up and down, jumps, currency, a suffix that grows, and words. A marker square that flips at each change slices the recording into transitions. Then:

1. **Pose fit.** For each frame, a browser renders the leaving glyph and the arriving glyph and adjusts each one's offset, scale, blur and opacity until the frame matches Apple's.
2. **Curve fit.** One spring is fitted through each of those eight per-frame curves. They really are separate: scale and opacity finish well before position does.

What SwiftUI does, and so what this package does:

- **It keeps a common prefix and suffix, and nothing else.** `$9.99 → $10.49` keeps the `$`. `1 second → 2 seconds` rolls every glyph, because SwiftUI doesn't look for shared runs in the middle.
- **The leaving glyph** rises about 0.4 em (or drops, when the value goes down), shrinks to about 0.45×, blurs, and is gone after about 230 ms.
- **The arriving glyph** starts about 0.37 em below at roughly a third of its size. It rises with a slight overshoot and is sharp after about 250 ms.
- **Glyphs start left to right by position.** The last changed glyph starts about 180 ms after the first.
- **An interrupted glyph keeps going.** It blends from its current position into leaving, while the next one arrives.
- **Kept suffixes slide** with the layout, and the width animates on SwiftUI's default spring.

Measured in Safari: single digits are at the noise floor. That floor is the difference you get before anything moves, because iOS and macOS render the same font slightly differently. Longer strings average about 1.3× the floor. Every score, plus filmstrips of Apple and this package side by side, is at **[kit.klaude.studio/numeric-text](https://kit.klaude.studio/numeric-text)**.

## Accessibility

- While it animates, the element holds the new value as real (transparent) text, and the moving glyphs are `aria-hidden`. Your own `aria-label`, if any, is left alone.
- `prefers-reduced-motion: reduce` turns the animation into a plain swap. Pass `respectReducedMotion: false` to opt out.
- Between animations the element holds plain text, so it can be selected, copied and found with find-in-page.

## Browser support

Current Safari, Chrome, Edge and Firefox. The animation needs the Web Animations API, the individual `translate` and `scale` properties, and `linear()` easing (Safari 17.2+, Chrome 113+, Firefox 112+). Older browsers swap the text without animating. Where `Intl.Segmenter` is missing, it falls back to splitting by code point.

## Gotchas

- **Style it like normal text.** Font, size, colour and weight are inherited, and it sits on the baseline inline.
- **Pass the text you want to show,** or pass a number together with `format`. Don't format the number yourself and also pass `format`.
- **Tabular figures are up to you.** SwiftUI doesn't force them, so neither does this. Add `font-variant-numeric: tabular-nums` if you want a fixed width.
- **Your CSS stays yours.** Only `white-space: pre` is set on the element, so the text doesn't wrap unless you pass `wrap`. It keeps its own `display`, `position`, padding and alignment.
- **Updates apply in a microtask.** Several in the same tick become one transition, and many elements are measured in one layout pass. `value` is up to date right away.
- **Line breaks count.** `"Total\n1,234"` shows on two lines. In HTML source, whitespace is collapsed as usual.
- **Off-screen means outside the viewport.** Something scrolled out of view inside a smaller scrolling box still animates.
- **Arabic rolls word by word.** SwiftUI rolls single letters there; browsers draw them wrongly once they're apart. Digits still roll one by one.
- **Don't wrap the value** in your own keyed element or animate it with another library. Just change `value`.

## For AI coding agents

The package ships a [`SKILL.md`](./SKILL.md), which you can also import from `@klaudestudio/numeric-text/SKILL.md`. It tells coding agents when and how to use the package.

## Author

Made by **Klaude Studio**. Follow [@briedbotato on X](https://x.com/briedbotato).
Part of **KlaudeKit**, Apple's UI details rebuilt for the web: [kit.klaude.studio](https://kit.klaude.studio).
Sister packages: [`@klaudestudio/corners`](https://github.com/klaudestudio/corners), [`@klaudestudio/scroll-edge`](https://github.com/klaudestudio/scroll-edge), [`@klaudestudio/springs`](https://github.com/klaudestudio/springs).

## License

MIT
