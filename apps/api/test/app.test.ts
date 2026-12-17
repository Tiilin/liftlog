import { PGlite } from "@electric-sql/pglite";
import { MIGRATIONS_FOLDER, schema, upsertLibraryExercises } from "@liftlog/db";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { createAuth } from "../src/auth";
import type { Mailer } from "../src/mailer";
import { exerciseListResponseSchema } from "@liftlog/shared";
import { z } from "zod";

const ORIGIN = "http://localhost:5173";
const sent: { to: string; url: string }[] = [];
const mailer: Mailer = { async sendMagicLink(to, url) { sent.push({ to, url }); } };

let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await upsertLibraryExercises(db, [
    {
      id: "11111111-1111-5111-8111-111111111111",
      slug: "Barbell_Squat",
      name: "Barbell Squat",
      category: "strength",
      equipment: "barbell",
      primaryMuscles: ["quadriceps"],
      imagePaths: ["Barbell_Squat/0.jpg"],
    },
  ]);
  const auth = createAuth(
    db,
    {
      secret: "test-secret-test-secret-test-secret-123",
      baseURL: ORIGIN,
      webOrigin: ORIGIN,
      rpID: "localhost",
      allowedEmails: "tim@example.com, Friend@Example.com",
    },
    mailer,
  );
  app = createApp(db, auth);
}, 30_000);

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json", origin: ORIGIN },
  body: JSON.stringify(body),
});

async function signIn(email: string): Promise<string | null> {
  const before = sent.length;
  const res = await app.request("/api/auth/sign-in/magic-link", json({ email, callbackURL: "/" }));
  expect(res.status).toBe(200);
  const mail = sent[before];
  if (!mail) return null;
  const verify = new URL(mail.url);
  const res2 = await app.request(verify.pathname + verify.search, { headers: { origin: ORIGIN } });
  const cookie = res2.headers.get("set-cookie");
  return cookie ? cookie.split(";")[0]! : null;
}

describe("api", () => {
  it("serves health without auth", async () => {
    const res = await app.request("/api/health");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("rejects unauthenticated requests", async () => {
    expect((await app.request("/api/exercises")).status).toBe(401);
  });

  it("does not send magic links to non-invited emails", async () => {
    expect(await signIn("stranger@example.com")).toBeNull();
  });

  it("signs in an invited email via magic link and lists exercises", async () => {
    const cookie = await signIn("friend@example.com");
    expect(cookie).toBeTruthy();

    const me = await app.request("/api/me", { headers: { cookie: cookie! } });
    expect(z.object({ email: z.string() }).parse(await me.json()).email).toBe("friend@example.com");

    const res = await app.request("/api/exercises", { headers: { cookie: cookie! } });
    expect(res.status).toBe(200);
    const body = exerciseListResponseSchema.parse(await res.json());
    expect(body.exercises).toHaveLength(1);
    expect(body.exercises[0]?.name).toBe("Barbell Squat");

    const later = await app.request(`/api/exercises?since=${encodeURIComponent(body.version)}`, {
      headers: { cookie: cookie! },
    });
    expect(exerciseListResponseSchema.parse(await later.json()).exercises).toHaveLength(0);
  });
});
