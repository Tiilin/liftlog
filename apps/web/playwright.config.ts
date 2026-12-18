import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // CI runners have 2 vCPUs, so Playwright's default would be 1 worker. Every API call is mocked
  // per page, so tests don't share state and 2 workers roughly halve the run.
  workers: process.env.CI ? 2 : undefined,
  use: { baseURL: "http://localhost:4173", ...devices["iPhone 15"], browserName: "chromium",
    // Use a locally installed Chrome when the Playwright download is unavailable.
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  // vite build without tsc: type errors are caught by `pnpm typecheck`, not the e2e run.
  webServer: { command: "pnpm exec vite build && pnpm preview --port 4173", port: 4173, reuseExistingServer: true },
});
