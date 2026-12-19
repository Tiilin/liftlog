import { expect, test } from "@playwright/test";
import { createSyncStore, dismissCelebration, signedIn } from "./helpers";

test("log, chart, edit and delete body weight from the profile @android", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-19T08:00:00") });
  page.on("dialog", (d) => d.accept());
  const store = createSyncStore();
  await signedIn(page, store);
  await page.goto("/profile");
  await dismissCelebration(page);

  const tile = page.getByRole("region", { name: "Dashboard" }).getByRole("button", { name: /Body weight/ });
  await expect(tile).toContainText("Log weight");
  await tile.click();
  await expect(page.getByRole("heading", { name: "Body weight" })).toBeVisible();
  await expect(page.getByText("Log your weight now and then")).toBeVisible();

  // First entry: today by default; a decimal comma works.
  await page.getByRole("button", { name: "Log weight" }).click();
  const sheet = page.getByRole("dialog", { name: "Log weight" });
  await expect(sheet.getByLabel("Date")).toHaveValue("2026-12-19");
  await sheet.getByLabel("Weight (kg)").fill("8");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Enter a weight between 20 and 400 kg.");
  await sheet.getByLabel("Weight (kg)").fill("82,5");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("region", { name: "Latest weigh-in" })).toContainText("82.5 kg");

  // Second entry: the last weight is prefilled; backdate it a week with a note.
  await page.getByRole("button", { name: "Log weight" }).click();
  await expect(sheet.getByLabel("Weight (kg)")).toHaveValue("82.5");
  await sheet.getByLabel("Weight (kg)").fill("83.4");
  await sheet.getByLabel("Date").fill("2026-12-12");
  await sheet.getByLabel("Note (optional)").fill("After holiday");
  await sheet.getByRole("button", { name: "Save" }).click();

  const list = page.getByRole("list", { name: "Weigh-ins" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByRole("listitem").nth(1)).toContainText("After holiday");
  await expect(page.getByRole("img", { name: "Body weight over 2 days" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Latest weigh-in" })).toContainText("−0.9 kg");

  // The week view only covers the last 7 days.
  await page.getByRole("radio", { name: "Week" }).click();
  await expect(page.getByRole("img", { name: "Body weight over 1 day" })).toBeVisible();
  await page.getByRole("radio", { name: "Year" }).click();
  await expect(page.getByRole("img", { name: "Body weight over 2 weeks" })).toBeVisible();

  // Edit, then delete.
  await list.getByRole("button", { name: /After holiday/ }).click();
  const edit = page.getByRole("dialog", { name: "Edit weigh-in" });
  await edit.getByLabel("Weight (kg)").fill("83");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(list).toContainText("83 kg");
  await list.getByRole("button", { name: /82\.5 kg/ }).click();
  await edit.getByRole("button", { name: "Delete weigh-in" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Latest weigh-in" })).toContainText("83 kg");

  // Entries sync like workouts (the delete is soft).
  await expect
    .poll(() => [...store.rows.values()].filter((r) => r.table === "bodyWeights").map((r) => (r.row as unknown as { deletedAt: string | null }).deletedAt === null))
    .toEqual(expect.arrayContaining([true, false]));

  await page.getByRole("button", { name: "Back" }).click();
  await expect(tile).toContainText("83 kg");
});
