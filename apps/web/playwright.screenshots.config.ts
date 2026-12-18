import { defineConfig, devices } from "@playwright/test";

/** Captures the README screenshots: `pnpm --filter @liftlog/web screenshots`. Not part of `test:e2e`. */
export default defineConfig({
  testDir: "screenshots",
  workers: 1,
  use: {
    baseURL: "http://localhost:4173",
    ...devices["iPhone 15"],
    // 2x keeps the PNGs small enough for the README while staying sharp on retina screens.
    deviceScaleFactor: 2,
    browserName: "chromium",
    timezoneId: "Europe/Stockholm",
    // Requests from the service worker bypass page.route(), so keep it out of the way.
    serviceWorkers: "block",
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: { command: "pnpm exec vite build && pnpm preview --port 4173", port: 4173, reuseExistingServer: true },
});
