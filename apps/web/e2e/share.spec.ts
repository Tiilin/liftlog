import { expect, test, type Page } from "@playwright/test";
import { askByEmail, signedIn } from "./helpers";

const squatId = "00000000-0000-5000-8000-000000000003";

/** Replace the Web Share API and clipboard with recorders (`share: false` = a browser without Web Share). */
async function stubShare(page: Page, { share }: { share: boolean }) {
  await page.addInitScript((withShare) => {
    const w = window as unknown as { shared: unknown[]; copied: string[] };
    w.shared = [];
    w.copied = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: withShare ? async (data: unknown) => void w.shared.push(data) : undefined,
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => void w.copied.push(text) },
    });
  }, share);
}

test("share an exercise with the native share sheet", { tag: "@android" }, async ({ page }) => {
  await stubShare(page, { share: true });
  await signedIn(page);
  await page.goto("/exercises");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Share exercise" }).click();
  const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([{ title: "Barbell Squat", url: `${new URL(page.url()).origin}/exercises/${squatId}` }]);
});

test("copy the link when the browser can't share, and open it", { tag: "@android" }, async ({ page }) => {
  await stubShare(page, { share: false });
  await signedIn(page);
  await page.goto("/exercises");
  await page.getByRole("button", { name: /Barbell Squat/ }).click();
  await page.getByRole("button", { name: "Share exercise" }).click();
  await expect(page.getByRole("status")).toHaveText("Link copied");
  const [link] = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
  expect(link).toMatch(new RegExp(`/exercises/${squatId}$`));

  // Opening the link (fresh load) shows the exercise; back goes to the library.
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: "Barbell Squat" })).toBeVisible();
  await page.getByRole("button", { name: "Exercises" }).first().click();
  await expect(page.getByText("4 exercises")).toBeVisible();
});

test("no share button on a custom exercise", async ({ page }) => {
  await signedIn(page);
  const custom = {
    id: "00000000-0000-5000-8000-000000000099", slug: "my_press", name: "My Press", primaryMuscles: ["chest"], secondaryMuscles: [],
    equipment: null, category: "strength", level: null, force: null, mechanic: null, instructions: [], imagePaths: [],
    trackingType: "weight_reps", isCustom: true, ownerId: "u1", updatedAt: "2026-12-17T20:56:00.000Z", deletedAt: null,
  };
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises: [custom], version: "2026-12-17T20:56:00.000Z" } }));
  await page.goto(`/exercises/${custom.id}`);
  await expect(page.getByRole("heading", { name: "My Press" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share exercise" })).toHaveCount(0);
});

test("a shared link opened while signed out asks to sign in and returns to the exercise", async ({ page }) => {
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ status: 200, body: "null", contentType: "application/json" }));
  await page.goto(`/exercises/${squatId}`);
  await expect(page.getByText("Sign in to see this exercise.")).toBeVisible();

  await page.unroute("**/api/auth/get-session");
  await signedIn(page);
  let session = false;
  await page.route("**/api/auth/get-session", (r) => (session ? r.fallback() : r.fulfill({ status: 200, body: "null", contentType: "application/json" })));
  await page.route("**/api/auth/email-otp/send-verification-otp", (r) => r.fulfill({ json: { success: true } }));
  await page.route("**/api/auth/sign-in/email-otp", async (r) => {
    session = true;
    await r.fulfill({ json: { token: "t", user: { id: "u1", email: "tim@example.com", name: "Tim" } } });
  });
  await askByEmail(page);
  await page.getByPlaceholder("you@example.com").fill("tim@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from the email").fill("482913");
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "Barbell Squat" })).toBeVisible();
});
