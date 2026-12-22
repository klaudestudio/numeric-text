import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// BROWSERS=chromium,firefox,webkit runs the DOM tests in all three (CI does).
const browsers = (process.env.BROWSERS ?? "chromium").split(",") as ("chromium" | "firefox" | "webkit")[];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "core", include: ["test/core.test.ts"] } },
      {
        optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react-dom/server"] },
        test: {
          name: "browser",
          include: ["test/browser/*.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: browsers.map((browser) => ({ browser })),
          },
        },
      },
    ],
  },
});
