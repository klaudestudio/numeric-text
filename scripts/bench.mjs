// Run after pnpm build. Timings are descriptive, never a hardware-dependent CI gate.
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const url = "data:text/javascript;base64," + await readFile("dist/index.js", "base64");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const results = await page.evaluate(async (url) => {
    const { createNumericText, DEFAULT_MOTION } = await import(url);
    const rows = [];
    for (const [scenario, count, stride] of [
      ["normal", 100, 0], ["wrap", 100, 0], ["tabular", 100, 0], ["custom", 100, 0],
      ["sustained", 25, 1], ["sustained", 100, 6], ["sustained", 100, 1],
    ]) {
      const sustained = stride > 0;
      const warmup = sustained ? 60 : 5;
      const from = sustained ? "1 USD" : "12,345,678";
      const to = sustained ? "100 USD" : "12,345,679";
      document.body.style.cssText = "display:grid;grid-template-columns:repeat(10,130px);font:16px system-ui";
      if (scenario === "tabular") document.body.style.fontVariantNumeric = "tabular-nums";
      const counters = Array.from({ length: count }, () => {
        const host = document.body.appendChild(document.createElement("span"));
        host.textContent = from;
        if (scenario === "custom") {
          const enter = structuredClone(DEFAULT_MOTION.enter);
          enter.y.bounce = 0.27;
          return createNumericText(host, { motion: { enter } });
        }
        return createNumericText(host, { wrap: scenario === "wrap" });
      });
      const last = document.body.lastElementChild.getBoundingClientRect();
      if (last.right > innerWidth || last.bottom > innerHeight) throw Error("Benchmark counters outside viewport");
      const times = [];
      const intervals = [];
      let previous;
      let peakAnimations = 0;
      for (let i = 0; i < warmup + (sustained ? 120 : 20); i++) {
        // Each isolated sample starts from plain text. Sustained samples interrupt the last roll.
        if (!sustained) for (const counter of counters) counter.set(from);
        const frame = await new Promise(requestAnimationFrame);
        if (sustained && i >= warmup) intervals.push(frame - previous);
        previous = frame;
        if (sustained && i % stride) continue;
        if (!sustained) void document.body.offsetWidth;
        const value = sustained && (i / stride) % 2 ? from : to;
        const start = performance.now();
        for (const counter of counters) counter.update(value);
        await Promise.resolve();
        if (i >= warmup) times.push(performance.now() - start);
        // Querying the animation list can itself force style resolution.
        if (!sustained || (i / stride) % 10 === 9) peakAnimations = Math.max(peakAnimations, document.getAnimations().length);
      }
      if (!peakAnimations) throw Error("No motion for " + scenario);
      times.sort((a, b) => a - b);
      intervals.sort((a, b) => a - b);
      const percentile = (samples, p) => samples[Math.ceil(samples.length * p) - 1]?.toFixed(2) ?? "–";
      rows.push({
        scenario, count, "frames/update": stride || "–",
        fps: sustained ? (1000 * intervals.length / intervals.reduce((a, b) => a + b)).toFixed(1) : "–",
        "prep p50 ms": percentile(times, 0.5), "prep p95 ms": percentile(times, 0.95),
        "frame p50 ms": percentile(intervals, 0.5), "frame p95 ms": percentile(intervals, 0.95),
        peakAnimations,
      });
      for (const counter of counters) counter.destroy();
      if (document.getAnimations().length || document.body.querySelector("[aria-hidden]")) {
        throw Error("Animation cleanup failed for " + scenario);
      }
      document.body.replaceChildren();
    }
    return rows;
  }, url);
  console.log("Chromium", browser.version(), "— visible counters. Prep excludes paint. Frame intervals include rendering and scheduling.");
  console.table(results);
} finally {
  await browser.close();
}
