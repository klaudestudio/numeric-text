# @klaudestudio/numeric-text

SwiftUI's `.contentTransition(.numericText())` for the web. When the text changes, the glyphs that changed roll, shrink and blur out while the new ones rise in, from left to right, the way they do on iOS.

<p align="center"><img src="media/demo.gif" alt="SwiftUI in the iOS Simulator above, this package in Safari below" width="440"></p>
<p align="center"><sub>Top: SwiftUI in the iOS Simulator. Bottom: this package in Safari, captured at the same moments.</sub></p>

**[Examples and playground](https://numeric-text.klaude.studio)** · **[Docs](https://numeric-text.klaude.studio/docs)** · **[Frame-by-frame comparison with SwiftUI](https://numeric-text.klaude.studio/#compare)**

[![npm](https://img.shields.io/npm/v/@klaudestudio/numeric-text?color=171717&label=npm)](https://www.npmjs.com/package/@klaudestudio/numeric-text)
![gzip](https://img.shields.io/badge/gzip-7.0%20KiB-171717)
![dependencies](https://img.shields.io/badge/dependencies-0-171717)

- **Measured, not eyeballed.** Every curve is fitted to SwiftUI frames recorded at 120 fps in the iOS 26 Simulator.
- **Any framework.** It ships as a custom element, a React component, and a plain function that works on any element.
- **Light.** About 7.0 KiB gzipped (7.5 KiB for the custom element), with no dependencies and no `requestAnimationFrame` loop. Everything runs on the Web Animations API.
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

Paste this into an HTML file to try it without a build step. The initial value is plain text, so it shows before JavaScript loads.

```html
<kk-numeric-text id="count">1,234</kk-numeric-text>
<button type="button" id="add">Add one</button>

<script type="module">
  import "https://cdn.jsdelivr.net/npm/@klaudestudio/numeric-text@0.3.0/dist/element.js";

  const el = document.getElementById("count");
  el.options = { locale: "en-US" };
  let count = 1234;
  document.getElementById("add").onclick = () => {
    el.value = ++count;
  };
</script>
```

With a bundler, install the package and replace the CDN import with this line in your client entry point.

```js
import "@klaudestudio/numeric-text/element";
```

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

Import `@klaudestudio/numeric-text/element` once in your client code. Bind the `value` property to pass a number through to `Intl.NumberFormat`. HTML attributes always pass strings.

| Framework | Usage |
| --- | --- |
| **Vue** | `<kk-numeric-text :value.prop="count" />`. Set `compilerOptions.isCustomElement = (tag) => tag === "kk-numeric-text"` in the Vue compiler config. |
| **Svelte** | `<kk-numeric-text value={count}></kk-numeric-text>` |
| **Solid** | `<kk-numeric-text prop:value={count()} />` |
| **Astro** | Use the HTML example above with a plain `<script>` and the npm import. Astro bundles the script without a `client:*` directive. |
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
| `motion` | fitted | `{ exit?, enter? }`: replaces the fitted per-property curves. Copy `DEFAULT_MOTION` before editing it. Counters with matching curve values share timing calculations. |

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

Measured in Safari: single digits are at the noise floor. That floor is the difference you get before anything moves, because iOS and macOS render the same font slightly differently. Longer strings average about 1.3× the floor. You can step through six of the transitions next to SwiftUI, frame by frame, at **[numeric-text.klaude.studio/#compare](https://numeric-text.klaude.studio/#compare)**.

## Accessibility

- While it animates, the element holds the new value as real (transparent) text, and the moving glyphs are `aria-hidden`. Your own `aria-label`, if any, is left alone.
- `prefers-reduced-motion: reduce` turns the animation into a plain swap. Pass `respectReducedMotion: false` to opt out.
- Between animations the element holds plain text, so it can be selected, copied and found with find-in-page.

## Browser support

Current Safari, Chrome, Edge and Firefox use the fitted curves with CSS `linear()` easing and individual transforms. Engines with the Web Animations API that lack these CSS features use sampled keyframes. The fallback approximates the curves and simplifies interruptions. Without `Element.animate`, updates swap the text immediately. The distributed modules target ES2022. Server-rendered text stays readable without JavaScript.

Where `Intl.Segmenter` is missing, the fallback keeps common combining marks, flags, skin tones and joined emoji together. It does not implement every Unicode grapheme boundary.

### Testing and performance

Run `pnpm build` first. With the Playwright browsers installed, `pnpm test:all` runs the suite in Chromium, Firefox and WebKit. `pnpm test:mobile` checks rapid updates, blur and reduced motion with Pixel 7 and iPhone 14 emulation. This covers mobile browser settings, with physical devices and embedded WebViews still requiring separate validation.

`pnpm bench` measures two kinds of work in headless Chromium.

- **Single updates** measure preparation through the microtask flush for 100 visible counters, excluding paint and compositing. The custom scenario gives each counter a separate copy of the same modified entrance curve. The target for a one-digit change is a median below 5 ms.
- **Sustained updates** alternate between `1 USD` and `100 USD` for 25 or 100 counters. After 60 warm-up frames, the benchmark measures 120 frame intervals. FPS uses total elapsed time. The table distinguishes values changing every frame from changes every sixth frame. Both run the same full animation. These intervals include browser scheduling and rendering work. They cannot establish the presentation rate on another device.

Compare results on the same machine. Animation counts are sampled. Each workload checks for leftover animations and glyph layers after teardown. `pnpm size` enforces gzip limits of 7 KiB for the DOM entry, 7.25 KiB for React and 7.5 KiB for the custom element.

## Gotchas

- **Style it like normal text.** Font, size, colour and weight are inherited, and it sits on the baseline inline.
- **Pass the text you want to show,** or pass a number together with `format`. Don't format the number yourself and also pass `format`.
- **Tabular figures are up to you.** SwiftUI doesn't force them, so neither does this. Add `font-variant-numeric: tabular-nums` if you want a fixed width.
- **Your CSS stays yours.** By default the host uses `white-space: pre`. With `wrap`, inline hosts become `inline-block` until wrapping is disabled or the handle is destroyed.
- **Updates apply in a microtask.** Several in the same tick become one transition, and measurements are batched across elements. Wrapped text needs a second pass. `value` is up to date right away.
- **Line breaks count.** `"Total\n1,234"` shows on two lines. In HTML source, whitespace is collapsed as usual.
- **Visibility.** Counters outside the viewport swap immediately. Inside scrolling containers, this also applies once `IntersectionObserver` reports that the counter is fully clipped.
- **Layout changes.** Window resizing, font loading completion and changes to a wrapped counter’s parent width end an active roll early. External animation cancellation does the same. The latest text reflows immediately and `onRollEnd` receives `animated: false`.
- **Arabic rolls word by word.** SwiftUI rolls single letters there; browsers draw them wrongly once they're apart. Digits still roll one by one.
- **Don't wrap the value** in your own keyed element or animate it with another library. Just change `value`.

## For AI coding agents

The package ships a [`SKILL.md`](./SKILL.md), which you can also import from `@klaudestudio/numeric-text/SKILL.md`. It tells coding agents when and how to use the package.

## Author

Made by **Klaude Studio** by [briedbotato](https://x.com/briedbotato).
Sister packages: [`@klaudestudio/corners`](https://github.com/klaudestudio/corners), [`@klaudestudio/scroll-edge`](https://github.com/klaudestudio/scroll-edge), [`@klaudestudio/springs`](https://github.com/klaudestudio/springs).

## License

MIT
