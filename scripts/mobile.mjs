// Mobile viewport, touch, DPR and user agent emulation, using the built ESM entry.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, devices, webkit } from "playwright";

const url = "data:text/javascript;base64," + await readFile("dist/index.js", "base64");
for (const [engine, device] of [[chromium, "Pixel 7"], [webkit, "iPhone 14"]]) {
  if (process.env.BROWSERS && !process.env.BROWSERS.split(",").includes(engine.name())) continue;
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ ...devices[device], reducedMotion: "no-preference" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setContent('<meta name="viewport" content="width=device-width"><span style="font:40px system-ui">9</span>');
    const blurred = await page.evaluate(async (url) => {
      const { createNumericText } = await import(url);
      const host = document.querySelector("span");
      window.counter = createNumericText(host);
      counter.update("10");
      await Promise.resolve();
      for (const a of host.getAnimations({ subtree: true })) a.currentTime = 40;
      return [...host.querySelectorAll("[aria-hidden] span")].some((el) =>
        parseFloat(getComputedStyle(el).filter.match(/blur\(([\d.]+)/)?.[1]) > 0);
    }, url);
    assert.ok(blurred, device + " should blur moving digits");
    await page.evaluate(async () => {
      for (let i = 11; i <= 30; i++) {
        await new Promise(requestAnimationFrame);
        counter.update(String(i));
      }
    });
    await page.waitForFunction(() => document.querySelector("span").innerHTML === "30", null, { timeout: 5000 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const text = await page.evaluate(async () => {
      counter.update("31");
      await Promise.resolve();
      return document.querySelector("span").innerHTML;
    });
    assert.equal(text, "31", device + " should swap immediately with reduced motion");
    assert.deepEqual(errors, []);
    console.log(engine.name(), device, "emulation passed");
  } finally {
    await browser.close();
  }
}
