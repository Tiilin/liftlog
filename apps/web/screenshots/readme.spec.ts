import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, type Page } from "@playwright/test";
import { buildDemoRows } from "../mock/demo-data";
import { asPartner, baseState, createFakeApi, DEMO_USER, type FakeState } from "../mock/fake-api";
import { FREE_EXERCISE_DB, loadLibrary } from "../mock/library";

const NOW = new Date("2026-12-17T18:40:00+01:00");
const OUT = fileURLToPath(new URL("../../../docs/screenshots/", import.meta.url));
mkdirSync(OUT, { recursive: true });

/** `state` changes what the fake API starts with; `rows` are the demo rows (routine ids are generated). */
async function demo(page: Page, state: (s: FakeState, rows: ReturnType<typeof buildDemoRows>) => Partial<FakeState> = () => ({})) {
  const library = await loadLibrary();
  const rows = buildDemoRows(library, NOW);
  const base = baseState(NOW);
  const api = createFakeApi({ library, rows, state: { ...base, ...state(base, rows) }, now: () => NOW });
  await page.clock.install({ time: NOW });
  // Exercise images come from jsDelivr in the app; serve the same files from GitHub here.
  await page.route("https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/**", async (r) => {
    const path = new URL(r.request().url()).pathname.split("/exercises/")[1];
    const res = await fetch(`${FREE_EXERCISE_DB}/exercises/${path}`);
    await r.fulfill({ status: res.status, contentType: "image/jpeg", body: Buffer.from(await res.arrayBuffer()) });
  });
  // Our own yoga illustrations: serve the committed files (jsDelivr has them only after merge).
  await page.route("https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/**", async (r) => {
    const path = new URL(r.request().url()).pathname.split("/assets/")[1]!;
    await r.fulfill({ contentType: "image/svg+xml", body: readFileSync(new URL(`../../../assets/${decodeURIComponent(path)}`, import.meta.url)) });
  });
  await page.route("**/api/**", (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const answer = api(req.method(), url.pathname + url.search, req.postData() ? req.postDataJSON() : undefined);
    if (!answer) throw new Error(`No fake answer for ${req.method()} ${url.pathname}`);
    return r.fulfill({ status: answer.status, ...(answer.json === undefined ? {} : { json: answer.json }) });
  });
  // Made-up profile pictures (abstract shapes, no real people).
  await page.route("**/api/avatars/*/*", (r) => {
    const id = new URL(r.request().url()).pathname.split("/")[3]!;
    return r.fulfill({ contentType: "image/jpeg", body: readFileSync(new URL(`./avatars/${id}.jpg`, import.meta.url)) });
  });
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}${name}.png` });

async function open(page: Page, path = "/", state?: Parameters<typeof demo>[1]) {
  await demo(page, state);
  // Wait on the Workout tab for the first sync to land in Dexie, then open the page.
  await page.goto("/");
  await page.getByRole("button", { name: /Wednesday, Dec 16/ }).waitFor();
  if (path !== "/") await page.goto(path);
  await page.getByRole("navigation", { name: "Main" }).waitFor();
  await page.waitForLoadState("networkidle");
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

test("workout tab and starting a heavy/light routine", async ({ page }) => {
  await open(page);
  await settle(page);
  await shot(page, "workout");
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await settle(page);
  await page.waitForTimeout(1000);
  await shot(page, "start-routine");
});

test("logging a workout: rewards, rest timer and plate calculator", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  const bench = page.getByRole("table", { name: "Barbell Bench Press - Medium Grip sets" });
  await bench.waitFor();
  await page.clock.fastForward("14:12");
  await bench.getByRole("button", { name: /^Complete set/ }).first().click();
  await bench.getByLabel("Weight in kg").nth(1).fill("100");
  await bench.getByLabel("Reps").nth(1).fill("5");
  await bench.getByRole("button", { name: "Complete set 1" }).click();
  await bench.getByLabel("Reps").nth(2).fill("6");
  await bench.getByRole("button", { name: "Complete set 2" }).click();
  await page.clock.fastForward("00:41");
  await settle(page);
  await shot(page, "logging");
  await page.getByRole("timer", { name: "Rest timer" }).getByRole("button", { name: /Skip|Close/ }).click();
  await bench.getByRole("button", { name: "Plates for set 1" }).click();
  await page.getByRole("dialog", { name: "Plates" }).waitFor();
  await settle(page);
  await shot(page, "plates");
  await page.getByRole("dialog", { name: "Plates" }).getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Barbell Bench Press - Medium Grip options").click();
  await page.getByRole("dialog", { name: "Barbell Bench Press - Medium Grip options" }).waitFor();
  await settle(page);
  await shot(page, "exercise-menu");
});

test("finish page after a workout", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  await page.getByRole("table", { name: "Barbell Bench Press - Medium Grip sets" }).waitFor();
  await page.clock.fastForward("52:00");
  // The first two exercises a little heavier than last time; the rest are left out.
  const timer = page.getByRole("timer", { name: "Rest timer" });
  for (const name of ["Barbell Bench Press - Medium Grip", "Bent Over Barbell Row"]) {
    const table = page.getByRole("table", { name: `${name} sets` });
    const weights = table.getByLabel("Weight in kg");
    for (let i = 0; i < (await weights.count()); i++) {
      const kg = Number((await weights.nth(i).inputValue()) || (await weights.nth(i).getAttribute("placeholder")));
      if (kg) await weights.nth(i).fill(String(kg + 2.5));
    }
    const labels = await table.getByRole("button", { name: /^Complete set/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
    for (const label of labels) {
      await table.getByRole("button", { name: label, exact: true }).click();
      await table.getByRole("button", { name: label.replace("Complete", "Undo"), exact: true }).waitFor();
      if (await timer.count()) await timer.getByRole("button", { name: /Skip|Close/ }).click();
    }
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("dialog", { name: "Workout complete" }).waitFor();
  await page.waitForTimeout(1800);
  await shot(page, "finish");
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("region", { name: "Muscles trained" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settle(page);
  await shot(page, "muscle-map");
});

test("routine editor with heavy and light days", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Lower, suggested/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await settle(page);
  await page.mouse.wheel(0, 250);
  await settle(page);
  await shot(page, "routine-editor");
});

test("sharing a routine with friends", async ({ page }) => {
  await open(page, "/", (_state, rows) => {
    const lower = rows.routines!.find((r) => r.name === "Lower")!;
    const createdAt = "2026-12-10T18:00:00.000Z";
    return {
      shares: [{
        id: "00000000-0000-4000-8000-0000000a0001", routineId: String(lower.id), routineName: "Lower", ownerId: DEMO_USER.id, ownerName: DEMO_USER.name,
        friendId: "f1", friendName: "Sam", createdAt, acceptedAt: "2026-12-10T19:00:00.000Z", endedAt: null, updatedAt: createdAt,
      }],
    };
  });
  await page.getByRole("button", { name: /^Lower, suggested/ }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Share with friends" }).click();
  await page.getByRole("dialog", { name: "Share Lower" }).getByText("Following this routine").waitFor();
  await settle(page);
  await shot(page, "share-routine");
});

test("training with a partner", async ({ page }) => {
  await open(page, "/", (s) => ({ friends: s.friends.map((f) => (f.userId === "f1" ? asPartner(f) : f)) }));
  await page.getByRole("button", { name: /^Upper, suggested/ }).click();
  await page.getByLabel("Training partner", { exact: true }).click();
  await page.getByRole("dialog", { name: "Training partner" }).getByRole("menuitemradio", { name: "Sam" }).click();
  await page.getByRole("button", { name: /^Start (heavy|light) workout/ }).click();
  await page.getByText("Sam last time").first().waitFor();
  await page.clock.fastForward("04:12");
  await settle(page);
  await shot(page, "training-partner");

  await page.getByRole("switch", { name: "Log Sam's sets too" }).click();
  const bench = page.getByRole("table", { name: /Bench Press.* sets/ }).first();
  await bench.getByLabel("Sam's reps").nth(1).fill("6");
  await bench.getByRole("button", { name: "Complete set 1" }).click();
  await bench.getByRole("button", { name: "Complete set 2" }).click();
  await settle(page);
  await shot(page, "log-for-partner");
});

test("exercise library and progress", async ({ page }) => {
  await open(page, "/exercises");
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Pregnancy" }).click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library-pregnancy");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Yoga" }).click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "library-yoga");
  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "All" }).click();
  await page.getByPlaceholder("Search exercise").fill("squat");
  await page.getByRole("button", { name: /^Barbell Squat/ }).first().click();
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "exercise");
  await page.getByRole("region", { name: "History" }).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70));
  await settle(page);
  await shot(page, "progress");
});

test("profile, statistics, calendar and achievements", async ({ page }) => {
  await open(page, "/profile");
  await settle(page);
  await shot(page, "profile");
  await page.goto("/my-exercises");
  await settle(page);
  await page.waitForTimeout(800);
  await shot(page, "my-exercises");
  await page.goto("/body-weight");
  await page.getByRole("radio", { name: "Year" }).click();
  await settle(page);
  await shot(page, "body-weight");
  await page.goto("/statistics");
  await settle(page);
  await shot(page, "statistics");
  await page.goto("/calendar");
  await settle(page);
  await page.getByRole("button", { name: /16/ }).first().click();
  await settle(page);
  await shot(page, "calendar");
  await page.goto("/achievements");
  await settle(page);
  await shot(page, "achievements");
  await page.goto("/friends");
  await settle(page);
  await shot(page, "friends");
});

test("dark theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "/profile");
  await settle(page);
  await shot(page, "profile-dark");
  await page.goto("/history");
  await settle(page);
  await page.getByRole("button", { name: /Wednesday, Dec 16/ }).click();
  await settle(page);
  await shot(page, "workout-detail-dark");
});

test("notifications in Settings", async ({ page }) => {
  // Service workers are blocked here, so stand in for an installed Home Screen app with push turned on.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true });
    const sub = { endpoint: "https://web.push.apple.com/demo" };
    Object.defineProperty(ServiceWorkerContainer.prototype, "ready", {
      get: () => Promise.resolve({ pushManager: { getSubscription: async () => sub } }),
      configurable: true,
    });
  });
  await open(page, "/settings/notifications", () => ({ pushPublicKey: "BDemoKey" }));
  await page.getByRole("switch", { name: "Friday summary" }).waitFor();
  await settle(page);
  await shot(page, "notifications");
});

test("settings menu and workout settings", async ({ page }) => {
  await open(page, "/settings");
  await page.getByRole("navigation", { name: "Settings" }).waitFor();
  await settle(page);
  await shot(page, "settings");
  await page.getByRole("button", { name: /^Workouts/ }).click();
  await page.getByLabel("Default rest timer").waitFor();
  await settle(page);
  await shot(page, "settings-workouts");
});

test("your week", async ({ page }) => {
  await open(page, "/week");
  await page.getByRole("region", { name: "Highlight" }).waitFor();
  await settle(page);
  await shot(page, "week");
});
