import { schema } from "@liftlog/db";
import { and, eq, isNull, or } from "drizzle-orm";

const e = schema.exercises;

/** A library exercise. An own exercise kept for friends after its owner deleted their account has no owner either. */
export const inLibrary = () => and(isNull(e.ownerId), eq(e.isCustom, false))!;

/** The library and the user's own exercises. */
export const visibleExercises = (userId: string) => or(inLibrary(), eq(e.ownerId, userId))!;
