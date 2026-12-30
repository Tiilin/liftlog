import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AnyDb } from "../auth";
import {
  dateRangeInput,
  exerciseProgress,
  exerciseProgressInput,
  getExercise,
  getWorkout,
  listBodyWeights,
  listBodyWeightsInput,
  listRoutines,
  listWorkouts,
  listWorkoutsInput,
  logWorkout,
  logWorkoutInput,
  routineInput,
  saveRoutine,
  searchExercises,
  searchExercisesInput,
  trainingSummary,
} from "./data";

const INSTRUCTIONS = `Crosscut is the user's personal workout tracker. Weights are in kg.
Find exercise IDs with search_exercises before creating routines.
Routines can have heavy and light variants that alternate (weekly by ISO week, or every other session);
workouts started from such a routine are tagged heavy or light. An exercise can be limited to heavy or light days (onlyOn).
Body weight log: list_body_weights (training_summary also has the change for its period).
To add a workout the user forgot to log, use log_workout (finished workouts only, one per start time).
New or changed routines and logged workouts appear in the user's app the next time it syncs (on app start or when coming online).`;

/** Keeps each tool response small (Render bills outbound bandwidth). */
export const MAX_RESULT_BYTES = 48_000;

const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const ok = (data: unknown) => {
  // Compact JSON, sent once (no duplicate structuredContent).
  const text = JSON.stringify(data);
  if (text.length > MAX_RESULT_BYTES) {
    return fail(`Result too large (${Math.round(text.length / 1000)} kB). Narrow the date range or lower the limit and try again.`);
  }
  return { content: [{ type: "text" as const, text }] };
};

/** One MCP server instance per request, bound to the authenticated user. */
export function buildMcpServer(db: AnyDb, userId: string, scopes: readonly string[]) {
  const server = new McpServer({ name: "liftlog", title: "Crosscut", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const read = { readOnlyHint: true, openWorldHint: false } as const;

  server.registerTool(
    "search_exercises",
    {
      title: "Search exercises",
      description: "Search the exercise library (about 900 exercises and 47 yoga poses, plus the user's own) by name, primary muscle, equipment, category, calisthenics, functional fitness, or pregnancy-friendly picks.",
      inputSchema: searchExercisesInput,
      annotations: read,
    },
    async (input) => ok(await searchExercises(db, userId, input)),
  );

  server.registerTool(
    "get_exercise",
    {
      title: "Get exercise",
      description: "Full details for one exercise, including muscles and step-by-step instructions.",
      inputSchema: z.object({ exerciseId: z.uuid() }),
      annotations: read,
    },
    async ({ exerciseId }) => {
      const e = await getExercise(db, userId, exerciseId);
      return e ? ok(e) : fail("Exercise not found");
    },
  );

  server.registerTool(
    "list_workouts",
    {
      title: "List workouts",
      description: "Finished workouts, newest first, with exercises and sets (kg × reps). A session is made of parts (warm-up, skill, strength, circuit, guided yoga, WOD, cool-down) and says how each went. Filter by date range.",
      inputSchema: listWorkoutsInput,
      annotations: read,
    },
    async (input) => ok(await listWorkouts(db, userId, input)),
  );

  server.registerTool(
    "get_workout",
    {
      title: "Get workout",
      description: "One workout in full detail, including set types and RPE.",
      inputSchema: z.object({ workoutId: z.uuid() }),
      annotations: read,
    },
    async ({ workoutId }) => {
      const w = await getWorkout(db, userId, workoutId);
      return w ? ok(w) : fail("Workout not found");
    },
  );

  server.registerTool(
    "get_exercise_progress",
    {
      title: "Exercise progress",
      description:
        "Session-by-session progress for one exercise: estimated 1RM (Epley), heaviest weight, best set, volume and reps for strength exercises; reps, time or distance for others. Warm-up sets are excluded.",
      inputSchema: exerciseProgressInput,
      annotations: read,
    },
    async (input) => {
      const p = await exerciseProgress(db, userId, input);
      return p ? ok(p) : fail("Exercise not found");
    },
  );

  server.registerTool(
    "training_summary",
    {
      title: "Training summary",
      description:
        "Aggregate stats for a period: workouts per week, working sets per primary muscle and per muscle group (a secondary muscle counts as half a set there, as in the app), volume, most-trained exercises, heavy vs light days, and body weight change (first and last weigh-in).",
      inputSchema: dateRangeInput,
      annotations: read,
    },
    async (input) => ok(await trainingSummary(db, userId, input)),
  );

  server.registerTool(
    "list_body_weights",
    {
      title: "List body weights",
      description: "The user's logged body weight (kg), newest first. Filter by date range.",
      inputSchema: listBodyWeightsInput,
      annotations: read,
    },
    async (input) => ok(await listBodyWeights(db, userId, input)),
  );

  server.registerTool(
    "list_routines",
    {
      title: "List routines",
      description: "The user's saved routines with exercises and heavy/light targets (sets × reps @ kg). Some have a type: a circuit, guided yoga, WOD, warm-up, skill or cool-down, or a session made of several parts, which are often other routines (routineId). Those are made and changed in the app. Routines friends share with the user come last, marked sharedBy and readOnly: they can be used for workouts but not changed with update_routine.",
      inputSchema: z.object({}),
      annotations: read,
    },
    async () => ok(await listRoutines(db, userId)),
  );

  if (scopes.includes("liftlog:write")) {
    server.registerTool(
      "create_routine",
      {
        title: "Create routine",
        description:
          "Create a workout routine in the user's app. Use exercise IDs from search_exercises. With variantsEnabled, give heavy and (optionally) light targets; light defaults to ~75 % weight with more reps. Set onlyOn to use an exercise on heavy or light days only. Use setList for warm-ups, rep ranges or sets that differ.",
        inputSchema: routineInput,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (input) => {
        try {
          return ok(await saveRoutine(db, userId, input));
        } catch (e) {
          return fail(e instanceof Error ? e.message : String(e));
        }
      },
    );

    server.registerTool(
      "log_workout",
      {
        title: "Log a past workout",
        description:
          "Add a finished workout to the user's history, e.g. one they forgot to log. Use exercise IDs from search_exercises. " +
          "Give startedAt in the user's local time with its UTC offset. Warm-up sets don't count toward volume. " +
          "Confirm the exercises, sets and date with the user before calling; there's no undo here (they can delete it in the app).",
        inputSchema: logWorkoutInput,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (input) => {
        try {
          return ok(await logWorkout(db, userId, input));
        } catch (e) {
          return fail(e instanceof Error ? e.message : String(e));
        }
      },
    );

    server.registerTool(
      "update_routine",
      {
        title: "Update routine",
        description: "Replace an existing routine's name, settings and full exercise list (send the complete new list). Not for sessions, circuits, guided yoga and others with a type.",
        inputSchema: routineInput.extend({ routineId: z.uuid() }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      async ({ routineId, ...input }) => {
        try {
          return ok(await saveRoutine(db, userId, input, routineId));
        } catch (e) {
          return fail(e instanceof Error ? e.message : String(e));
        }
      },
    );
  }

  return server;
}
