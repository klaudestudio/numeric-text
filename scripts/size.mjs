// Gzipped size budget: bundle each entry the way an app would, then gzip it.
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";
const BUDGET = 6144; // bytes, gzipped
let fail = false;
for (const entry of ["index", "element", "react"]) {
  const f = `dist/${entry}.js`;
  if (!existsSync(f)) { console.log(`     ${entry}: not built (run pnpm build)`); fail = true; continue; }
  const out = await build({ entryPoints: [f], bundle: true, minify: true, write: false, format: "esm", external: ["react"], logLevel: "silent" });
  const gz = gzipSync(out.outputFiles[0].contents).length;
  if (gz > BUDGET) fail = true;
  console.log(`${gz > BUDGET ? "OVER" : "ok  "} ${entry.padEnd(8)} ${(gz / 1024).toFixed(2)} kB gz  (budget ${(BUDGET / 1024).toFixed(0)} kB)`);
}
process.exit(fail ? 1 : 0);
