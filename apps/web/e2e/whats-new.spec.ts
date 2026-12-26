import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { getMeta, logSquatWorkout, openRoutines, setMeta, signedIn, startButton } from "./helpers";

const sheet = (page: Page) => page.getByRole("dialog", { name: "What's new" });
const updateButton = (page: Page) => page.getByRole("button", { name: "Update", exact: true });
/** As if this device last ran a version that only had this entry. */
const OLD_SEEN = JSON.stringify(["finish-page"]);

test("what's new opens once after an update and stays in Settings", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await expect(startButton(page)).toBeVisible();
  // A new user has nothing to catch up on.
  await expect(sheet(page)).toHaveCount(0);
  // The first start marks everything as seen; writing before that would be overwritten.
  await expect.poll(() => getMeta(page, "news.seen")).toBeTruthy();

  await setMeta(page, "news.seen", OLD_SEEN);
  await page.reload();
  await expect(sheet(page).getByText("Muscle map")).toBeVisible();
  await expect(sheet(page).getByText("New finish page")).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "Got it" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => getMeta(page, "news.seen")).toContain("muscle-map");
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);

  await setMeta(page, "news.seen", OLD_SEEN);
  await page.reload();
  await sheet(page).getByRole("button", { name: "Earlier updates" }).click();
  await expect(page).toHaveURL(/\/settings\/whats-new$/);
  await expect(page.getByText("New finish page")).toBeVisible();
});

test.describe("a new build", () => {
  let server: Server;
  let url: string;
  let deployed = false;

  // The preview server with a service worker that can change, as after a deploy.
  test.beforeAll(async ({ baseURL }) => {
    server = createServer((req, res) => {
      void (async () => {
        const answer = await fetch(`${baseURL}${req.url}`);
        let body = Buffer.from(await answer.arrayBuffer());
        if (req.url === "/sw.js" && deployed) body = Buffer.concat([body, Buffer.from("\n// next build")]);
        res.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "text/plain" }).end(body);
      })().catch(() => res.writeHead(502).end());
    });
    await new Promise<void>((r) => server.listen(0, "localhost", r));
    url = `http://localhost:${(server.address() as AddressInfo).port}/`;
  });
  test.afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  test("has to be installed before going on, on any page @android", async ({ page }) => {
    await signedIn(page);
    await page.goto(`${url}profile`);
    // The first service worker taking over is the install, not an update.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(updateButton(page)).toHaveCount(0);

    // Resumed six minutes later, after a deploy.
    deployed = true;
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 6 * 60_000;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const heading = page.getByRole("heading", { name: "Time for a new version" });
    // Now and then Chromium keeps the new worker waiting for the old one to be idle. Stopping the old one lets it in.
    const waiting = () => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
    await expect.poll(async () => (await heading.isVisible()) || (await waiting())).toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("ServiceWorker.enable");
    await expect(async () => {
      if (await waiting()) await cdp.send("ServiceWorker.stopAllWorkers");
      await expect(heading).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);

    // Update loads the app again, on the new build.
    const loaded = page.waitForEvent("load");
    await updateButton(page).click();
    await loaded;
    await expect(startButton(page)).toBeVisible();
    await expect(updateButton(page)).toHaveCount(0);
  });
});

/**
 * When the update waits. The takeover is played here (the test above has a real one): Chromium decides
 * when a new service worker replaces one in use, which can take longer than a test.
 */
test.describe("an update waits", () => {
  test.use({ serviceWorkers: "block" });

  const takeOver = (page: Page) => page.evaluate(() => void navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
  async function open(page: Page) {
    await signedIn(page);
    await page.goto("/");
    await expect(page.getByRole("main")).toBeVisible();
    await takeOver(page); // the install
  }

  test("for the workout and its finish page", async ({ page }) => {
    await open(page);
    await logSquatWorkout(page, [["100", "5"]], {
      keepFinishPage: true,
      beforeFinish: async () => {
        await takeOver(page);
        await expect(updateButton(page)).toHaveCount(0);
      },
    });
    const finish = page.getByRole("dialog", { name: "Workout complete" });
    await expect(finish).toBeVisible();
    await expect(updateButton(page)).toHaveCount(0);
    await finish.getByRole("button", { name: "Done" }).click();
    await expect(updateButton(page)).toBeVisible();
  });

  test("while a routine is being edited", async ({ page }) => {
    await open(page);
    await openRoutines(page);
    await page.getByRole("button", { name: "+ New routine" }).click();
    const name = page.getByRole("textbox").first();
    await name.fill("Push");
    await takeOver(page);
    await expect(name).toHaveValue("Push");
    await expect(updateButton(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(updateButton(page)).toBeVisible();
  });
});
