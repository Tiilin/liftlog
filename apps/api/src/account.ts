import { schema } from "@liftlog/db";
import { deleteAccountRequestSchema, FORMER_FRIEND } from "@liftlog/shared";
import { and, eq, exists, isNotNull, ne, or, sql } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { Hono } from "hono";
import type { AnyDb, Auth } from "./auth";

const { exercises, invites, routineExercises, routineShares, routines, user, verification, workoutExercises, workouts } = schema;

/**
 * Deletes a user and everything they own, for good (issue #185). Most tables cascade from the user
 * row; what friends keep is prepared first:
 * - Friends' workouts with this person stay, under the name "Former friend". The id left on them
 *   points at nobody, which every reader already handles. `synced_at` makes their phones fetch them.
 * - Own exercises that friends have used, or may have used without having synced yet (from a shared
 *   routine or a workout together), stay for
 *   their history, without an owner and marked as deleted.
 */
export async function deleteUser(db: AnyDb, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [me] = await tx.select({ email: user.email }).from(user).where(eq(user.id, userId)).for("update");
    if (!me) return;
    const email = me.email.toLowerCase();

    const tag = sql`jsonb_build_object('userId', ${userId}::text)`;
    const renamed = sql`(select jsonb_agg(case when p @> ${tag} then p || jsonb_build_object('name', ${FORMER_FRIEND}::text) else p end order by i) from jsonb_array_elements(${workouts.morePartners}) with ordinality as x(p, i))`;
    await tx
      .update(workouts)
      .set({
        partnerName: sql`case when ${workouts.partnerUserId} = ${userId} then ${FORMER_FRIEND}::text else ${workouts.partnerName} end`,
        morePartners: sql`case when ${workouts.morePartners} @> jsonb_build_array(${tag}) then ${renamed} else ${workouts.morePartners} end`,
        syncedAt: sql`clock_timestamp()`,
      })
      .where(and(ne(workouts.userId, userId), or(eq(workouts.partnerUserId, userId), sql`${workouts.morePartners} @> jsonb_build_array(${tag})`)));

    const usedBy = (t: typeof workoutExercises | typeof routineExercises) => exists(tx.select({ one: sql`1` }).from(t).where(and(eq(t.exerciseId, exercises.id), ne(t.userId, userId))));
    const wasShared = exists(
      tx
        .select({ one: sql`1` })
        .from(routineExercises)
        .innerJoin(routineShares, eq(routineShares.routineId, routineExercises.routineId))
        .where(and(eq(routineExercises.exerciseId, exercises.id), isNotNull(routineShares.acceptedAt))),
    );
    const doneTogether = exists(
      tx
        .select({ one: sql`1` })
        .from(workoutExercises)
        .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
        .where(and(eq(workoutExercises.exerciseId, exercises.id), isNotNull(workouts.partnerUserId))),
    );
    await tx
      .update(exercises)
      .set({ ownerId: null, deletedAt: sql`now()`, updatedAt: sql`now()`, syncedAt: sql`clock_timestamp()` })
      .where(and(eq(exercises.ownerId, userId), or(usedBy(workoutExercises), usedBy(routineExercises), wasShared, doneTogether)));

    // Before the exercises they use, which don't cascade to them.
    await tx.delete(workouts).where(eq(workouts.userId, userId));
    await tx.delete(routines).where(eq(routines.userId, userId));
    await tx.delete(invites).where(eq(invites.email, email));
    await tx.delete(verification).where(eq(verification.identifier, `sign-in-otp-${email}`));
    // A change of email under way: its keys end with the user id, or hold it before the new address.
    await tx.delete(verification).where(sql`position(${userId} in ${verification.identifier}) > 0`);
    await tx.delete(user).where(eq(user.id, userId));
  });
}

const CODE_ERRORS: Record<string, string> = {
  INVALID_OTP: "That code isn't right. Try again.",
  OTP_EXPIRED: "That code is too old. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many tries. Send a new code.",
};

/** Why a code was refused, for the user. Null = it wasn't even six digits. */
export const codeError = (e: APIError | null): string => (e ? (CODE_ERRORS[String(e.body?.code)] ?? "That code didn't work. Send a new one.") : CODE_ERRORS.INVALID_OTP!);

/** The signed-in user's own account. `GET /me` is in app.ts. */
export function createAccountRoutes(db: AnyDb, auth: Auth) {
  const app = new Hono<{ Variables: { userId: string; email: string; name: string } }>();

  app.delete("/", async (c) => {
    const body = deleteAccountRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: codeError(null) }, 400);
    try {
      // Uses the code up and counts wrong tries. The session it starts goes with the account.
      await auth.api.signInEmailOTP({ body: { email: c.get("email"), otp: body.data.code } });
    } catch (e) {
      if (!(e instanceof APIError)) throw e;
      return c.json({ error: codeError(e) }, 400);
    }
    await deleteUser(db, c.get("userId"));
    return c.json({ ok: true });
  });

  return app;
}
