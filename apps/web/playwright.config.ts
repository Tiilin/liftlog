import { defineConfig, devices } from "@playwright/test";

// Use a locally installed Chrome when the Playwright download is unavailable.
const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};

export default defineConfig({
  testDir: "e2e",
  // Lets CI shards split by test rather than by file, so both shards get about the same work.
  fullyParallel: true,
  use: { baseURL: "http://localhost:4173" },
  projects: [
    // Primary target: every test runs on an iPhone viewport (rendered by Chromium, see SPEC).
    { name: "iphone", use: { ...devices["iPhone 15"], browserName: "chromium", launchOptions }, grepInvert: /@android-only/ },
    // Android Chrome runs only tests tagged @android or @android-only: the flows that differ by
    // platform (install, notifications, share) plus core layout and logging. The full suite on
    // Android would double e2e time for little gain, since both projects use the same engine.
    { name: "android", use: { ...devices["Pixel 7"], launchOptions }, grep: /@android/ },
  ],
  // vite build without tsc: type errors are caught by `pnpm typecheck`, not the e2e run.
  webServer: { command: "pnpm exec vite build && pnpm preview --port 4173", port: 4173, reuseExistingServer: true },
});
