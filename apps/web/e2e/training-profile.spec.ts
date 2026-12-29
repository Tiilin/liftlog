import { expect, test, type Page } from "@playwright/test";
import { programSlugs } from "../src/data/programs";
import { choose, createSocialApi, createSyncStore, ex, openRoutines, signedIn, startButton } from "./helpers";

const library = [
  ...programSlugs().map((slug, i) => ({ ...ex(100 + i, slug.replace(/_/g, " "), "chest", "body only"), slug, trackingType: "reps_only" })),
  ...[["Running_Outdoor", "Running, Outdoor"], ["Cross_Country_Skiing", "Cross-Country Skiing"], ["Roller_Skiing", "Roller Skiing"], ["SkiErg", "SkiErg"]].map(([slug, name], i) => ({ ...ex(20 + i, name!, "quadriceps", "other"), slug, category: "cardio", trackingType: "distance_duration" })),
];

async function open(page: Page, store = createSyncStore(), social = createSocialApi()) {
  await signedIn(page, store, social);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: library, version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto("/");
  return store;
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const title = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
const upNext = (page: Page) => page.getByRole("region", { name: "Up next" });
const level = (page: Page, sport: string, name: string) => page.getByRole("radiogroup", { name: sport }).getByRole("radio", { name }).click();

test("answer the questions, use the week, and find it on another phone", async ({ page, browser }) => {
  const store = createSyncStore();
  const social = createSocialApi();
  await open(page, store, social);
  await button(page, "Let's go").click();
  await title(page, "What do you train?");
  await expect(button(page, "Next")).toBeDisabled();
  for (const sport of [/^Strength/, /^Running/]) await page.getByRole("checkbox", { name: sport }).click();
  await button(page, "Next").click();
  await button(page, /^Running/).click();
  await button(page, /^Build muscle/).click();
  // Back goes one question back, with the answers kept.
  await title(page, "What do you want from your running?");
  await button(page, "Back").click();
  await title(page, "What kind of strength training?");
  await button(page, /^Build muscle/).click();
  await button(page, /^Get faster/).click();
  await level(page, "Strength", "Some");
  await level(page, "Running", "Beginner");
  await button(page, "Next").click();
  await page.getByRole("radio", { name: "4 days" }).click();
  await expect(page.getByRole("switch", { name: /weekly goal/ })).toBeChecked();
  await button(page, "Next").click();

  await title(page, "Your week is ready");
  await expect(page.getByRole("region", { name: "Your week" }).getByRole("listitem")).toHaveCount(4);
  await button(page, "Use this week").click();
  await expect(startButton(page)).toBeVisible();
  await expect(upNext(page)).toContainText("Intervals");
  await expect(upNext(page)).toContainText("0 of 4");
  await expect.poll(() => social.settingsPuts.at(-1)?.weeklyGoal).toBe(4);
  await expect.poll(() => [...store.rows.values()].filter((r) => r.table === "trainingProfiles").length).toBe(1);

  const other = await browser.newPage();
  await open(other, store);
  await expect(upNext(other)).toContainText("Intervals");
  await other.close();
});

test("do a session, change an answer and remove the profile", async ({ page }) => {
  await open(page);
  await button(page, "Let's go").click();
  await page.getByRole("checkbox", { name: /^Running/ }).click();
  await button(page, "Next").click();
  await button(page, /^Go further/).click();
  await level(page, "Running", "Some");
  await button(page, "Next").click();
  await page.getByRole("radio", { name: "3 days" }).click();
  await button(page, "Next").click();
  await button(page, "Use this week").click();

  await button(page, "See and start").click();
  await button(page, "Start clock").click();
  await expect(page.getByRole("timer", { name: "Elapsed time" })).toBeVisible();
  await button(page, "Stop").click();
  await page.getByRole("dialog", { name: "Run done" }).getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog", { name: "Workout complete" }).getByRole("button", { name: "Done" }).click();
  await expect(upNext(page)).toContainText("1 of 3");

  await button(page, "Your training").click();
  await title(page, "Your training");
  await expect(button(page, "Use this week")).toHaveCount(0);
  await button(page, /^Days a week/).click();
  await page.getByRole("radio", { name: "5 days" }).click();
  await button(page, "Save").click();
  await expect(page.getByRole("region", { name: "Your week" }).getByRole("listitem")).toHaveCount(5);
  await button(page, "Remove training profile").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(button(page, "Your training")).toContainText("What do you train?");
});

test("a skier gets SkiErg before the season and can take the roller skis instead", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-10-14T08:00:00+02:00") });
  await open(page);
  await button(page, "Let's go").click();
  await page.getByRole("checkbox", { name: /^Cross-country skiing/ }).click();
  await button(page, "Next").click();
  await button(page, /^Get faster/).click();
  await title(page, "When do you ski on snow?");
  await choose(page, "Last month", "March");
  await button(page, "Next").click();
  await level(page, "Cross-country skiing", "A lot");
  await button(page, "Next").click();
  await page.getByRole("radio", { name: "4 days" }).click();
  await button(page, "Next").click();
  await expect(page.getByRole("region", { name: "Your year" })).toContainText("Pre-season");
  await button(page, /^SkiErg intervals/).click();
  await page.getByRole("radio", { name: "Roller skis" }).click();
  await button(page, "Start clock").click();
  await expect(page.getByRole("timer", { name: "Elapsed time" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Roller ski session");
});

test("the offer can be turned down, and the way in is still on the Routines page", async ({ page }) => {
  await open(page);
  await button(page, "Not now").click();
  await expect(button(page, "Let's go")).toHaveCount(0);
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await expect(button(page, "Let's go")).toHaveCount(0);
  await openRoutines(page);
  await button(page, "Your training").click();
  await title(page, "What do you train?");
});
