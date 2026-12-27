import { expect, test, type Page } from "@playwright/test";
import { autoConfirm, createSyncStore, ex, signedIn } from "./helpers";

const cardio = (n: number, slug: string, name: string) => ({ ...ex(n, name, "quadriceps", "body only"), slug, category: "cardio", trackingType: "distance_duration" });
const daysAgo = (n: number) => `${new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)}T07:12:00.000Z`;
const run = { id: "1", slug: "Running_Outdoor", startedAt: daysAgo(1), durationSeconds: 2710, distanceM: 8240, avgHeartRate: 151, climbM: 84 };
const ride = { id: "2", slug: "Bicycling", startedAt: daysAgo(3), durationSeconds: 4200, distanceM: 31200, avgHeartRate: 138, climbM: 210 };
const walk = { id: "3", slug: "Walking_Outdoor", startedAt: daysAgo(0), durationSeconds: 1800, distanceM: 2500, avgHeartRate: null, climbM: null };

/** The Garmin endpoints, with the state the server would keep. */
async function setup(page: Page, start: Partial<{ status: string; auto: boolean; started: boolean; activities: unknown[] }> = {}) {
  const server = { status: "off", auto: true, started: false, activities: [] as unknown[], ...start };
  const store = createSyncStore();
  await signedIn(page, store);
  const exercises = [cardio(11, "Running_Outdoor", "Running, Outdoor"), cardio(12, "Bicycling", "Bicycling"), cardio(13, "Walking_Outdoor", "Walking, Outdoor")];
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-17T20:56:00.000Z" } }));
  await page.route("**/api/garmin", async (r) => {
    const method = r.request().method();
    if (method === "DELETE") Object.assign(server, { status: "off", started: false, activities: [] });
    if (method === "PUT") {
      if ((r.request().postDataJSON() as { key: string }).key !== "good-key") return r.fulfill({ status: 400, json: { error: "Garmin didn't accept the key. Copy it again and try once more." } });
      Object.assign(server, { status: "on", activities: [run, ride] });
    }
    return r.fulfill({ json: server });
  });
  await page.route("**/api/garmin/answer", (r) => { server.started = true; return r.fulfill({ json: { ok: true } }); });
  await page.route("**/api/garmin/auto", (r) => { server.auto = (r.request().postDataJSON() as { auto: boolean }).auto; return r.fulfill({ json: { ok: true } }); });
  return { server, store };
}

test("connect a watch, choose what to bring over, and get new activities by themselves", async ({ page }) => {
  const { server, store } = await setup(page);
  await autoConfirm(page);
  await page.goto("/settings/data");
  await page.getByRole("button", { name: /^Garmin/ }).click();
  await expect(page.getByRole("link", { name: "Open the key page" })).toHaveAttribute("href", /^https:\/\/connect\.garmin\.com\//);

  await page.getByLabel("Garmin key").fill("bad-key");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("alert")).toContainText("didn't accept the key");
  await page.getByLabel("Garmin key").fill("good-key");
  await page.getByRole("button", { name: "Connect" }).click();

  await expect(page.getByRole("heading", { name: "From the last 30 days" })).toBeVisible();
  await page.getByRole("checkbox", { name: /^Ride/ }).click();
  await page.getByRole("button", { name: "Add 1 activity" }).click();
  await expect(page.getByRole("status")).toContainText("1 activity in Liftlog");
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "workouts").map((r) => (r.row as unknown as { garminActivityId: string }).garminActivityId)).toEqual(["1"]);

  // A new one is there the next time the app opens (a check is made at most every five minutes).
  server.activities = [walk];
  await page.clock.install({ time: Date.now() + 10 * 60_000 });
  await page.goto("/");
  const added = page.getByRole("region", { name: "Added from your watch" });
  await expect(added.getByRole("button", { name: /^Walk/ })).toContainText("2.5 km");
  await added.getByRole("button", { name: "OK" }).click();
  await expect(added).toHaveCount(0);

  await page.goto("/settings/garmin");
  await page.getByRole("button", { name: "Disconnect Garmin" }).click();
  await expect(page.getByLabel("Garmin key")).toBeVisible();
});

test("asks first when automatic is off, and shows what the watch knew", async ({ page }) => {
  await setup(page, { status: "on", started: true, auto: false, activities: [run, ride] });
  await page.goto("/");
  const card = page.getByRole("region", { name: "New from your watch" });
  await expect(card.getByRole("checkbox")).toHaveCount(2);
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await expect(card).toHaveCount(0);

  await page.goto("/history");
  await page.getByRole("button", { name: /Run/ }).first().click();
  await expect(page.getByText("151 bpm")).toBeVisible();
  await expect(page.getByText("84 m", { exact: true })).toBeVisible();
  await expect(page.getByText("From your Garmin watch")).toBeVisible();
});

test("a key that ran out asks for a new one", async ({ page }) => {
  await setup(page, { status: "expired", started: true });
  await page.goto("/");
  await page.getByRole("button", { name: /^Time for a new Garmin key/ }).click();
  await expect(page.getByText("Time for a new key")).toBeVisible();
  await expect(page.getByLabel("Garmin key")).toBeVisible();
});

test("is not shown to someone it isn't offered to", async ({ page }) => {
  const { server } = await setup(page, { status: "unavailable" });
  const asked = page.waitForResponse("**/api/garmin");
  await page.goto("/settings/data");
  await asked;
  await expect(page.getByText("Import from Hevy")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Garmin/ })).toHaveCount(0);
  expect(server.status).toBe("unavailable");
});
