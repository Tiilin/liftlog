import { expect, test, type Page } from "@playwright/test";

const ex = (n: number, name: string, muscle: string, equipment: string | null) => ({
  id: `00000000-0000-5000-8000-${String(n).padStart(12, "0")}`,
  slug: name.replace(/\W+/g, "_"),
  name,
  primaryMuscles: [muscle],
  secondaryMuscles: ["triceps"],
  equipment,
  category: "strength",
  level: "beginner",
  force: "push",
  mechanic: "compound",
  instructions: ["Lie on the bench.", "Lower the bar to your chest.", "Press it back up."],
  imagePaths: [],
  trackingType: "weight_reps",
  isCustom: false,
  ownerId: null,
  updatedAt: "2026-12-17T20:56:00.000Z",
  deletedAt: null,
});

const exercises = [
  ex(1, "Barbell Bench Press - Medium Grip", "chest", "barbell"),
  ex(2, "Dumbbell Bench Press", "chest", "dumbbell"),
  ex(3, "Barbell Squat", "quadriceps", "barbell"),
  ex(4, "Plank", "abdominals", null),
];

async function signedIn(page: Page) {
  const user = { id: "u1", email: "tim@example.com", name: "Tim", emailVerified: true, createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  const session = { id: "s1", userId: "u1", token: "t", expiresAt: "2027-03-01T00:00:00Z", createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session, user } }));
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [{ id: "p1" }] }));
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-17T20:56:00.000Z" } }));
}

test("browse, search and filter the exercise library", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Exercises" }).click();

  await expect(page.getByText("4 exercises")).toBeVisible();
  await page.getByPlaceholder("Search exercise").fill("db bench");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dumbbell Bench Press/ })).toBeVisible();

  await page.getByPlaceholder("Search exercise").fill("");
  await page.getByLabel("Muscle").selectOption("chest");
  await page.getByLabel("Equipment").selectOption("barbell");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Barbell Bench Press/ })).toBeVisible();
});

test("open an exercise and go back", async ({ page }) => {
  await signedIn(page);
  await page.goto("/exercises");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await expect(page.getByRole("heading", { name: "Barbell Squat" })).toBeVisible();
  await expect(page.getByText("Lower the bar to your chest.")).toBeVisible();
  await page.getByRole("button", { name: "Exercises" }).first().click();
  await expect(page.getByText("4 exercises")).toBeVisible();
});

test("library works offline after the first load", async ({ page, context }) => {
  await signedIn(page);
  await page.goto("/exercises");
  await expect(page.getByText("4 exercises")).toBeVisible();
  await page.unroute("**/api/exercises*");
  await page.route("**/api/exercises*", (r) => r.abort());
  await page.reload();
  await expect(page.getByText("4 exercises")).toBeVisible();
  void context;
});
