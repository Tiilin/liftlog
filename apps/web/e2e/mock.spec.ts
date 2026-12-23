import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
/** About what a Claude artifact may do: its own files, no other hosts. */
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:";

test("the mock app runs as an artifact: every page opens and a workout can be logged", async ({ page }) => {
  test.setTimeout(60_000);
  execFileSync("pnpm", ["build:mock"], { cwd: WEB, stdio: "pipe" });

  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.route("**/claude-page", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<meta name="viewport" content="width=device-width"><body style="margin:0"><iframe src="/artifact/index.html" sandbox="allow-scripts allow-same-origin allow-forms" style="border:0;width:100vw;height:100vh;display:block"></iframe>`,
    }),
  );
  await page.route("**/artifact/**", (r) => {
    const name = decodeURIComponent(new URL(r.request().url()).pathname).replace("/artifact/", "");
    const path = `${WEB}dist-mock/${name}`;
    if (!existsSync(path)) return r.fulfill({ status: 404 });
    return r.fulfill({ contentType: TYPES[extname(name)], headers: { "content-security-policy": CSP }, body: readFileSync(path) });
  });
  await page.goto("/claude-page");
  const app = page.frameLocator("iframe");
  const nav = app.getByRole("navigation", { name: "Main" });
  const tab = (name: string) => nav.getByRole("button", { name }).click();
  const back = () => page.evaluate(() => history.back());

  // Log a set and finish.
  await app.getByRole("button", { name: /^Upper, suggested/ }).click();
  await app.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  const bench = app.getByRole("table", { name: "Barbell Bench Press - Medium Grip sets" });
  await bench.getByRole("button", { name: /^Complete set/ }).first().click();
  await app.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await app.getByRole("button", { name: "Finish" }).click();
  await app.getByRole("button", { name: "Finish workout" }).click();
  await app.getByRole("dialog", { name: "Workout complete" }).getByRole("button", { name: "Done" }).click();

  // Routine editor, and back again.
  await tab("Workout");
  await app.getByRole("button", { name: /^Lower, suggested/ }).click();
  await app.getByRole("button", { name: "Edit" }).click();
  await expect(app.getByRole("button", { name: "Share with friends" })).toBeVisible();
  await back();
  await expect(app.getByRole("button", { name: "Start empty workout" })).toBeVisible();

  // Library: a photo that ships with the page.
  await tab("Exercises");
  await app.getByPlaceholder("Search exercise").fill("barbell squat");
  await app.getByRole("button", { name: /^Barbell Squat/ }).first().click();
  const photo = app.getByRole("img", { name: "Barbell Squat demonstration" });
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  // Friends answer to taps.
  await tab("Friends");
  await app.getByRole("button", { name: "Accept", exact: true }).first().click();
  await expect(app.getByText("Kim").first()).toBeVisible();
  await expect(app.getByRole("button", { name: "Decline Kim" })).toHaveCount(0);

  await tab("Profile");
  for (const [button, heading] of [["Statistics", "Statistics"], ["Calendar", "Calendar"], ["Settings", "Settings"]] as const) {
    await app.getByRole("button", { name: button }).first().click();
    await expect(app.getByRole("heading", { name: heading }).first()).toBeVisible();
    await back();
    await expect(app.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  }

  // Reset brings the first state back.
  await app.getByRole("button", { name: "Mock", exact: true }).click();
  await expect(app.getByText(/Not in the mock yet/)).toBeHidden();
  await app.getByRole("button", { name: "Reset demo data" }).click();
  await expect(app.getByRole("button", { name: "Start empty workout" })).toBeVisible();
  await tab("Friends");
  await expect(app.getByRole("button", { name: "Decline Kim" })).toBeVisible();

  expect(problems).toEqual([]);
});
