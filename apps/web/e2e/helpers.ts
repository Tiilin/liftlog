import type { Page } from "@playwright/test";

export const ex = (n: number, name: string, muscle: string, equipment: string | null) => ({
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
  { ...ex(4, "Plank", "abdominals", null), trackingType: "duration" },
];

export async function signedIn(page: Page) {
  const user = { id: "u1", email: "tim@example.com", name: "Tim", emailVerified: true, createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  const session = { id: "s1", userId: "u1", token: "t", expiresAt: "2027-03-01T00:00:00Z", createdAt: "2026-12-17T00:00:00Z", updatedAt: "2026-12-17T00:00:00Z" };
  await page.route("**/api/auth/get-session", (r) => r.fulfill({ json: { session, user } }));
  await page.route("**/api/auth/passkey/list-user-passkeys", (r) => r.fulfill({ json: [{ id: "p1" }] }));
  await page.route("**/api/exercises*", (r) => r.fulfill({ json: { exercises, version: "2026-12-17T20:56:00.000Z" } }));
}

