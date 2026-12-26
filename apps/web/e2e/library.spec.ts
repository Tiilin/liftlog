import { expect, test, type Page } from "@playwright/test";
import { choose, ex, openExercises, signedIn, startEmptyWorkout } from "./helpers";

test("browse, search and filter the exercise library", async ({ page }) => {
  await signedIn(page);
  await page.goto("/");
  await openExercises(page);

  await expect(page.getByText("4 exercises")).toBeVisible();
  await page.getByPlaceholder("Search exercise").fill("db bench");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Dumbbell Bench Press/ })).toBeVisible();

  await page.getByPlaceholder("Search exercise").fill("");
  await choose(page, "Muscle", "Chest");
  await choose(page, "Equipment", "Barbell");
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

const categorized = [
  ex(1, "Barbell Squat", "quadriceps", "barbell"),
  { ...ex(2, "Clean and Jerk", "shoulders", "barbell"), category: "olympic weightlifting" },
  { ...ex(3, "Hamstring Stretch", "hamstrings", null), category: "stretching", trackingType: "duration" },
  { ...ex(4, "Quad Stretch", "quadriceps", null), category: "stretching", trackingType: "duration" },
  { ...ex(5, "Rowing, Stationary", "quadriceps", "machine"), category: "cardio", trackingType: "distance_duration" },
];
const withCategories = (page: Page) =>
  page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: categorized, version: "2026-12-18T00:00:00.000Z" } }));

test("filter the library by category, combined with search, remembered for the session", async ({ page }) => {
  await signedIn(page);
  await withCategories(page);
  await page.goto("/exercises");
  await expect(page.getByText("5 exercises")).toBeVisible();

  const chips = page.getByRole("group", { name: "Category" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Strength", "Stretching", "Cardio"]);
  await chips.getByRole("button", { name: "Stretching" }).click();
  await expect(chips.getByRole("button", { name: "Stretching" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("2 exercises")).toBeVisible();
  await expect(page.getByRole("button", { name: /Hamstring Stretch/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Barbell Squat/ })).toHaveCount(0);

  await choose(page, "Muscle", "Quadriceps");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Quad Stretch/ })).toBeVisible();
  await choose(page, "Muscle", "All muscles");

  // Olympic weightlifting is grouped under Strength.
  await chips.getByRole("button", { name: "Strength" }).click();
  await expect(page.getByText("2 exercises")).toBeVisible();
  await expect(page.getByRole("button", { name: /Clean and Jerk/ })).toBeVisible();

  await chips.getByRole("button", { name: "Stretching" }).click();
  await page.reload();
  await expect(page.getByRole("group", { name: "Category" }).getByRole("button", { name: "Stretching" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("2 exercises")).toBeVisible();

  await page.getByRole("group", { name: "Category" }).getByRole("button", { name: "All" }).click();
  await expect(page.getByText("5 exercises")).toBeVisible();
});

test("the workout exercise picker has the same category filter", async ({ page }) => {
  await signedIn(page);
  await withCategories(page);
  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await picker.getByRole("group", { name: "Category" }).getByRole("button", { name: "Stretching" }).click();
  await expect(picker.getByRole("button", { name: /^Quad Stretch/ })).toBeVisible();
  await expect(picker.getByRole("button", { name: /Barbell Squat/ })).toHaveCount(0);
  await picker.getByRole("button", { name: /^Hamstring Stretch/ }).click();
  await picker.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByRole("table", { name: "Hamstring Stretch sets" })).toBeVisible();
});

const yogaAndPregnancy = [
  { ...ex(1, "Barbell Squat", "quadriceps", "barbell") },
  { ...ex(2, "Leg Press", "quadriceps", "machine"), pregnancyFriendly: true },
  { ...ex(3, "Warrior II (Virabhadrasana II)", "quadriceps", "body only"), category: "yoga", trackingType: "duration", pregnancyFriendly: true, imagePaths: ["yoga/Yoga_Warrior_II.svg"] },
  { ...ex(4, "Handstand (Adho Mukha Vrksasana)", "shoulders", "body only"), category: "yoga", trackingType: "duration", pregnancyFriendly: false },
];

test("browse yoga poses and pregnancy-friendly picks, with the advice note", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: yogaAndPregnancy, version: "2026-12-18T00:00:00.000Z" } }));
  await page.route("https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/**", (r) =>
    r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' }),
  );
  await page.goto("/exercises");
  await expect(page.getByText("4 exercises")).toBeVisible();

  const chips = page.getByRole("group", { name: "Category" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Strength", "Yoga", "Pregnancy"]);
  await chips.getByRole("button", { name: "Yoga" }).click();
  await expect(page.getByText("2 exercises")).toBeVisible();
  await page.getByPlaceholder("Search exercise").fill("warrior");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  // Our own yoga illustrations come from this repo via jsDelivr, never from our API.
  await expect(page.getByRole("button", { name: /Warrior II/ }).locator("img")).toHaveAttribute(
    "src",
    "https://cdn.jsdelivr.net/gh/Tiilin/liftlog@main/assets/exercises/yoga/Yoga_Warrior_II.svg",
  );
  await page.getByPlaceholder("Search exercise").fill("");

  await expect(page.getByRole("note")).toHaveCount(0);
  await chips.getByRole("button", { name: "Pregnancy" }).click();
  await expect(page.getByText("2 exercises")).toBeVisible();
  await expect(page.getByRole("button", { name: /Leg Press/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Warrior II/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Handstand/ })).toHaveCount(0);
  await expect(page.getByRole("note")).toContainText("Talk to your midwife or doctor");
  await expect(page.getByRole("link", { name: "ACOG's guidance" })).toHaveAttribute("href", /acog\.org/);

  await page.getByRole("button", { name: /Warrior II/ }).click();
  await expect(page.getByRole("heading", { name: "Warrior II (Virabhadrasana II)" })).toBeVisible();
});

test("the Calisthenics chip lists flagged exercises across categories, in the library and the picker", async ({ page }) => {
  const exercises = [
    { ...ex(1, "Barbell Squat", "quadriceps", "barbell") },
    { ...ex(2, "Pullups", "lats", "body only"), trackingType: "reps_only", calisthenics: true },
    { ...ex(3, "Front Lever", "lats", "body only"), trackingType: "duration", calisthenics: true, imagePaths: [] },
    { ...ex(4, "Handstand (Adho Mukha Vrksasana)", "shoulders", "body only"), category: "yoga", trackingType: "duration", calisthenics: true },
  ];
  await signedIn(page);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-25T00:00:00.000Z" } }));
  await page.goto("/exercises");
  const chips = page.getByRole("group", { name: "Category" });
  await expect(chips.getByRole("button")).toHaveText(["All", "Strength", "Calisthenics", "Yoga"]);
  await chips.getByRole("button", { name: "Calisthenics" }).click();
  await expect(page.getByText("3 exercises")).toBeVisible();
  await expect(page.getByRole("button", { name: /Barbell Squat/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Handstand/ })).toBeVisible();

  await page.goto("/");
  await startEmptyWorkout(page);
  await page.getByRole("button", { name: "+ Add exercises" }).click();
  const picker = page.getByRole("dialog", { name: "Add exercises" });
  await picker.getByRole("group", { name: "Category" }).getByRole("button", { name: "Calisthenics" }).click();
  await expect(picker.getByRole("button", { name: /Barbell Squat/ })).toHaveCount(0);
  await picker.getByRole("button", { name: /^Front Lever/ }).click();
  await picker.getByRole("button", { name: "Add 1 exercise" }).click();
  await expect(page.getByRole("table", { name: "Front Lever sets" }).getByLabel("Time (m:ss)")).toHaveCount(1);
});

test("an exercise without photos shows an animation that can be paused", async ({ page }) => {
  const exercises = [
    { ...ex(1, "Barbell Squat", "quadriceps", "barbell"), imagePaths: [] },
    { ...ex(2, "Front Lever", "lats", "body only"), slug: "Calisthenics_Front_Lever", trackingType: "duration", calisthenics: true, imagePaths: [] },
  ];
  await signedIn(page);
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-26T00:00:00.000Z" } }));
  await page.goto("/exercises");
  // The list shows a still of it; without an animation there are initials.
  const thumbs = page.getByRole("main").getByTestId("exercise-thumb");
  await expect(thumbs.filter({ hasText: "BS" })).toHaveCount(1);
  const still = thumbs.locator("canvas");
  await expect(still).toHaveCount(1);
  const drawn = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0);
  await expect.poll(() => still.evaluate(drawn)).toBe(true);

  await page.getByRole("button", { name: /^Front Lever/ }).click();
  const figure = page.getByRole("img", { name: "Front Lever demonstration" });
  const pose = () => figure.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const start = await pose();
  await expect.poll(pose).not.toBe(start);
  await page.getByRole("button", { name: "Pause animation" }).click();
  const paused = await pose();
  await page.waitForTimeout(200);
  expect(await pose()).toBe(paused);

  // With reduced motion it waits in the hold until it is started.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByText("Hold", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Play animation" }).click();
  await expect(page.getByRole("button", { name: "Pause animation" })).toBeVisible();
});

test("a licensed yoga illustration synced inline shows its Flaticon credit", async ({ page }) => {
  await signedIn(page);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>').toString("base64");
  const tree = {
    ...ex(1, "Tree Pose (Vrksasana)", "glutes", "body only"),
    slug: "Yoga_Tree_Pose",
    category: "yoga",
    trackingType: "duration",
    imagePaths: [`data:image/svg+xml;base64,${svg}`],
  };
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: [tree], version: "2026-12-18T00:00:00.000Z" } }));
  await page.goto("/exercises");
  await page.getByRole("button", { name: /Tree Pose/ }).click();
  await expect(page.getByRole("img", { name: "Tree Pose (Vrksasana) demonstration" })).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/);
  await expect(page.getByText("Illustration by dDara from")).toBeVisible();
  await expect(page.getByRole("link", { name: "Flaticon" })).toHaveAttribute("href", "https://www.flaticon.com/free-icons/yoga");
});
