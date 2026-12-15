// Prepend "use client" to the React entry after bundling (tsup drops directives).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const f = "dist/react.js";
if (existsSync(f)) {
  const s = readFileSync(f, "utf8");
  if (!s.startsWith('"use client"')) writeFileSync(f, `"use client";\n${s}`);
}
