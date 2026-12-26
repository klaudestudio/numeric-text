# Changelog

## 0.3.0

**Performance**

- Animate each rolling glyph with one effect while preserving the fitted translation, scale, blur and opacity curves. Reuse equivalent custom curves and parsed slide effects across counters.
- Combine overlapping layout springs using their current position and velocity. Release finished slides, skip redundant digit measurements and batch wrapped updates.
- Skip counters once a scrolling container fully clips them. Drop delayed arrivals replaced before they become visible.

**Browser support**

- Use sampled keyframes on older Web Animations engines. Preserve common emoji sequences and combining marks without `Intl.Segmenter`.
- Restore plain text on external cancellation, font loading and layout changes. Restore inline layout when wrapping is disabled.
- Add mobile emulation tests, a steady-state benchmark and a standalone HTML example.

**Fixes**

- Prevent jumps after idle periods and when moving text splits. Preserve the live animation when a callback redirects another counter mid-update.
- Support custom element aliases and bound spring sampling for extreme durations.

## 0.2.1

**Changed**

- The site has a new address: [numeric-text.klaude.studio](https://numeric-text.klaude.studio).

**Fixed**

- Arabic words roll as a whole. In some fonts, Apple's Arabic ones among them, they used to shift by a few pixels at the start and end of a roll.

## 0.2.0

**Added**

- Several lines: a value with line breaks keeps them. Each line rolls on its own, kept lines slide, and the height animates.
- `wrap` option: long text wraps at its container's edge and still rolls.
- `onRollStart` and `onRollEnd` options, and bubbling `rollstart` and `rollend` events on the custom element.
- `set(value)` on the handle changes the text without animating.

**Changed**

- Elements outside the viewport, and pages in a background tab, swap their text instead of animating it.

- A new value mid-roll carries on from the glyphs' current pose, as SwiftUI does, instead of snapping to the end first.
- The element keeps its own `display` and `position`. It used to be forced to `inline-block` and `relative`, which broke `absolute`, `block` and `flex` elements. **If you relied on the forced `inline-block`** (vertical margins on a `span`, for example), add it yourself.
- Updates apply in a microtask: several in one tick become one transition, and many elements share one layout pass.
- After `destroy()`, updates swap the text without animating.
- In the custom element, assigning `options` replaces the previous ones, and a first value set from JavaScript shows without rolling in.
- Screen readers get the new value as real text instead of an `aria-label`.

**Fixed**

- Right-to-left text keeps its word spacing, and joined Arabic letters roll together instead of coming apart.
- Padding, fixed widths, centred or right-aligned text and stretched flex items no longer make the glyphs jump.
- Correct positions inside scaled ancestors.
- `duration: 0` and browsers without `linear()` easing swap the text instead of throwing.
- Durations over about 2 seconds no longer end with a jump.
- A single changed glyph no longer gets the full stagger delay because of a sub-pixel kerning difference.
- Roll direction for text such as `No. 9`, `Dec-9`, `0,5`, `1.234,50`, `($5)`, and Arabic, Persian and Devanagari digits.
- React: `ref` is forwarded, removing a prop restores its default, changing `as` works, and text hydrated from another locale no longer rolls on load.
- Custom element: the documented `trend` property exists, `options.trend` works, properties set before the element is defined are picked up, and source whitespace is ignored.

## 0.1.0

First release.

- `<kk-numeric-text>` custom element, `NumericText` React component and `createNumericText()` for any element.
- Motion fitted to SwiftUI frame by frame: a separate spring for each glyph's offset, scale, blur and opacity, leaving and arriving.
- Keeps the common prefix and suffix as SwiftUI does, staggers left to right, animates the width, and respects reduced motion.
