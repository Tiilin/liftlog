import type { PartKind, SessionPart } from "@liftlog/shared";
import { toDraft, type RoutineDraft, type RoutineFull } from "./routines";

/** Two levels (issue #217): a routine is one block of a kind, and a session is several of them in order. */
type Typed = { type?: PartKind | "session" | null };
export const isSession = (r: Typed): boolean => r.type === "session";
/** Without a type it is what a routine always was: exercises with sets. */
export const blockKind = (r: Typed): PartKind => (r.type && r.type !== "session" ? r.type : "strength");

export interface KnownRoutine { draft: RoutineDraft; kind: PartKind; day: "heavy" | "light"; /** A friend's, shared with you. */ friend?: boolean }

/**
 * A session with what its routines hold right now in place of the pointers to them, so a change in a routine
 * shows in every session it is in. Strength follows the day whose turn it is. A routine that is gone is left out.
 */
export function expand<D extends Pick<RoutineDraft, "parts" | "exercises">>(session: D, routines: ReadonlyMap<string, KnownRoutine>): D {
  const parts: SessionPart[] = [];
  const exercises: RoutineDraft["exercises"] = [];
  for (const part of session.parts ?? []) {
    if (!part.routineId) {
      parts.push(part);
      exercises.push(...session.exercises.filter((e) => e.partId === part.id));
      continue;
    }
    const r = routines.get(part.routineId);
    if (!r) continue;
    const block = r.draft.parts?.[0];
    if (block) {
      parts.push({ ...block, id: part.id, name: r.draft.name, routineId: part.routineId });
      continue;
    }
    const on = r.draft.variantsEnabled;
    parts.push({ ...part, kind: "strength", name: r.draft.name, variant: on ? r.day : null });
    for (const e of r.draft.exercises.map(({ id: _id, ...x }) => x)) {
      if (on && e.variant && e.variant !== r.day) continue;
      exercises.push({ ...e, partId: part.id, variant: null, heavy: on && r.day === "light" ? e.light : e.heavy });
    }
  }
  return { ...session, parts, exercises };
}

/** The part on its own, no longer following the routine. */
export function detach(part: SessionPart, routines: ReadonlyMap<string, KnownRoutine>): { part: SessionPart; exercises: RoutineDraft["exercises"] } {
  const own = expand({ parts: [part], exercises: [] }, routines);
  return { part: { ...own.parts![0]!, routineId: null, variant: null }, exercises: own.exercises };
}

/** A copy of a friend's session: what followed their routines is your own from here on. */
export function ownParts<D extends Pick<RoutineDraft, "parts" | "exercises">>(session: D, routines: ReadonlyMap<string, KnownRoutine>): D {
  const theirs = (p: SessionPart) => !!p.routineId && !!routines.get(p.routineId)?.friend;
  if (!session.parts?.some(theirs)) return session;
  const parts = session.parts.map((p) => (theirs(p) ? detach(p, routines) : { part: p, exercises: [] }));
  return { ...session, parts: parts.map((p) => p.part), exercises: [...session.exercises, ...parts.flatMap((p) => p.exercises)] };
}

/** A friend's routines from loose rows, by id, for a session that isn't on this device yet. */
export const knownFrom = (list: readonly RoutineFull[]): Map<string, KnownRoutine> =>
  new Map(list.map((full) => [full.routine.id, { draft: toDraft(full), kind: blockKind(full.routine), day: "heavy", friend: true }]));
