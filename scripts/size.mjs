// Gzipped size budget: bundle each entry the way an app would, then gzip it.
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";
const budgets = { index: 7, element: 7.5, react: 7.25 }; // KiB, gzipped
let fail = false;
for (const [entry, budget] of Object.entries(budgets)) {
  const f = `dist/${entry}.js`;
  if (!existsSync(f)) { console.log(`     ${entry}: not built (run pnpm build)`); fail = true; continue; }
  const out = await build({ entryPoints: [f], bundle: true, minify: true, write: false, format: "esm", external: ["react"], logLevel: "silent" });
  const gz = gzipSync(out.outputFiles[0].contents).length;
  if (gz > budget * 1024) fail = true;
  console.log(`${gz > budget * 1024 ? "OVER" : "ok  "} ${entry.padEnd(8)} ${(gz / 1024).toFixed(2)} KiB gz  (budget ${budget} KiB)`);
}
process.exit(fail ? 1 : 0);
