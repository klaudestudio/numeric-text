# Changelog

## 0.1.0

First release.

- `<kk-numeric-text>` custom element, `NumericText` React component and `createNumericText()` for any element.
- Motion fitted to SwiftUI frame by frame: a separate spring for each glyph's offset, scale, blur and opacity, leaving and arriving.
- Keeps the common prefix and suffix as SwiftUI does, staggers left to right, animates the width, and respects reduced motion.
