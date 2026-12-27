import { expect, test, type Page } from "@playwright/test";
import { programSlugs } from "../src/data/programs";
import { choose, createSyncStore, ex, openRoutines, signedIn } from "./helpers";

/** Everything a program can pick from, named after its slug. */
const library = programSlugs().map((slug, i) => {
  const equipment = /Dumbbell|Hammer/.test(slug) ? "dumbbell" : /Barbell/.test(slug) ? "barbell" : "body only";
  return { ...ex(100 + i, slug.replace(/_/g, " "), "chest", equipment), slug, trackingType: equipment === "body only" ? "reps_only" : "weight_reps" };
});
/** Not in any program, but for the same muscles. */
library.push({ ...ex(99, "Deficit Good Morning", "hamstrings", "barbell"), instructions: ["Bend at the hips."] });

async function open(page: Page, store = createSyncStore()) {
  await signedIn(page, store);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
  return store;
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

test("answer three questions, describe home, train a day at the gym and add the routines", async ({ page, browser }) => {
  const store = await open(page);
  await openRoutines(page);
  await button(page, /^Find a program/).click();
  await button(page, /^Build muscle/).click();
  await button(page, /3 days/).click();
  await button(page, /^Home/).click();

  // Dumbbells need weights before the place can be saved.
  await page.getByRole("switch", { name: /^Dumbbells/ }).click();
  await button(page, "Save").click();
  await page.getByRole("alertdialog", { name: "Which dumbbells do you have?" }).getByRole("button").last().click();
  const weights = page.getByRole("group", { name: "Dumbbells in kg" });
  await weights.getByRole("button", { name: "8 kg", exact: true }).click();
  await weights.getByRole("button", { name: "Other" }).click();
  await page.getByRole("alertdialog").getByRole("textbox").fill("12,5");
  await page.getByRole("alertdialog").getByRole("button", { name: "Add" }).click();
  await button(page, "Save").click();

  await expect(page.getByRole("heading", { level: 1, name: "Full body, three days" })).toBeVisible();
  await choose(page, "Where you train", "Add or change places");
  await button(page, "Add gym").click();
  await button(page, "Save").click();
  await expect(button(page, /^Gym/)).toBeVisible();
  await button(page, "Back").click();

  await button(page, /^Full body B/).click();
  await choose(page, "Train this day at", "Gym");
  await button(page, "Swap Romanian Deadlift").click();
  await page.getByRole("menuitemradio", { name: "Barbell Deadlift", exact: true }).click();
  // The rest of the library is there too.
  await button(page, "Swap Barbell Deadlift").click();
  await page.getByRole("group", { name: "More for the same muscles" }).getByRole("menuitemradio", { name: "Deficit Good Morning", exact: true }).click();
  await expect(button(page, "Swap Deficit Good Morning")).toBeVisible();
  await button(page, "Done").click();
  await expect(button(page, /^Full body B · Gym/)).toContainText("Deficit Good Morning");

  await button(page, "Add 3 routines").click();
  await expect(page.getByRole("heading", { name: "Your program is ready" })).toBeVisible();
  await button(page, "Start Full body A").click();
  await expect(page.getByRole("dialog", { name: "Start Full body A" })).toContainText("Home ·");

  // Places and routines reach another device.
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "routines" && (r.row as { placeId?: string | null }).placeId).length).toBe(3);
  const other = await (await browser.newContext()).newPage();
  await open(other, store);
  await other.getByRole("navigation", { name: "Main" }).waitFor();
  await other.goto("/places");
  await expect(other.getByRole("list", { name: "Places" })).toContainText("dumbbells 8, 12.5 kg", { ignoreCase: true });
  await expect(other.getByRole("list", { name: "Places" }).getByRole("listitem")).toHaveCount(2);
  await other.context().close();
});

test("places are changed and deleted in Settings", async ({ page }) => {
  await open(page);
  await page.goto("/settings/workouts");
  await button(page, /^Where you train/).click();
  await button(page, "Add home").click();
  await page.getByRole("textbox", { name: "Name of the place" }).fill("Garage");
  await page.getByRole("switch", { name: /^Bench/ }).click();
  await button(page, "Save").click();
  await button(page, /^Garage/).click();
  await page.getByRole("switch", { name: /^Pull-up bar/ }).click();
  await button(page, "Save").click();
  await expect(button(page, /^Garage/)).toContainText("Bench, pull-up bar");
  await button(page, /^Garage/).click();
  await button(page, "Delete place").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete place" }).click();
  await expect(page.getByRole("list", { name: "Places" })).toHaveCount(0);
  await expect(button(page, "Add home")).toBeVisible();
});
