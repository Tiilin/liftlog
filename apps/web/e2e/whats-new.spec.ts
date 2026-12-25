import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { getMeta, logSquatWorkout, setMeta, signedIn, startButton } from "./helpers";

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

  /** Deploys, and resumes the app six minutes later. */
  async function resumeAfterDeploy(page: Page) {
    deployed = true;
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 6 * 60_000;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }
  /** The new service worker is in charge: the app has been told about the new build. */
  const watchTakeover = (page: Page) =>
    page.evaluate(() => {
      navigator.serviceWorker.addEventListener("controllerchange", () => document.documentElement.setAttribute("data-took-over", ""));
    });
  const tookOver = (page: Page) => expect(page.locator("html[data-took-over]")).toBeAttached();

  async function installed(page: Page, path = "") {
    deployed = false;
    await signedIn(page);
    await page.goto(url + path);
    // The first service worker taking over is the install, not an update.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await watchTakeover(page);
    await expect(updateButton(page)).toHaveCount(0);
  }

  test("has to be installed before going on, on any page @android", async ({ page }) => {
    await installed(page, "profile");
    await resumeAfterDeploy(page);
    await expect(page.getByRole("heading", { name: "Time for a new version" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);

    // Update loads the app again, on the new build.
    const loaded = page.waitForEvent("load");
    await updateButton(page).click();
    await loaded;
    await expect(startButton(page)).toBeVisible();
    await expect(updateButton(page)).toHaveCount(0);
  });

  test("waits for the workout and its finish page", async ({ page }) => {
    await installed(page);
    await logSquatWorkout(page, [["100", "5"]], {
      keepFinishPage: true,
      beforeFinish: async () => {
        await resumeAfterDeploy(page);
        await tookOver(page);
        await expect(updateButton(page)).toHaveCount(0);
      },
    });
    const finish = page.getByRole("dialog", { name: "Workout complete" });
    await expect(finish).toBeVisible();
    await expect(updateButton(page)).toHaveCount(0);
    await finish.getByRole("button", { name: "Done" }).click();
    await expect(updateButton(page)).toBeVisible();
  });

  test("waits while a routine is being edited", async ({ page }) => {
    await installed(page, "routines/new");
    await page.getByRole("textbox").first().fill("Push");
    await resumeAfterDeploy(page);
    await tookOver(page);
    await expect(updateButton(page)).toHaveCount(0);
    await expect(page.getByRole("textbox").first()).toHaveValue("Push");
  });
});
