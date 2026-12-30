import type { Exercise, PartKind, SessionPart, Wod } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import { partMinutes } from "../data/class-plan";
import { dailyWod } from "../data/daily-wod";
import { db } from "../data/db";
import { inLibrary } from "../data/own-exercises";
import { placeOr, usePlaces, type Place } from "../data/places";
import { recentBests } from "../data/programs";
import { getRoutineFull, listRoutines, suggestedVariant, toDraft, type RoutineDraft } from "../data/routines";
import { blockKind, isSession, type KnownRoutine } from "../data/routine-kind";
import { partLine } from "../data/sessions";
import { useToday } from "../data/today";
import { useTrainingProfile } from "../data/training-profile";
import { wodAt, wodLevel } from "../data/wod-levels";
import { KNOWN_WODS, useOwnWods } from "../data/wods";
import { CheckIcon, DumbbellIcon, FlameIcon, HeartPulseIcon, LeafIcon, RepeatIcon, TargetIcon, YogaIcon } from "../icons";
import { VariantBadge } from "../routines/VariantBadge";
import { MenuSheet } from "../sheet";
import { wodFormatLine } from "@liftlog/shared";

export const KIND_TEXT: Record<PartKind, { label: string; about: string }> = {
  warmup: { label: "Warm-up", about: "A list to tick off" },
  skill: { label: "Skill practice", about: "One hard move while you are fresh" },
  strength: { label: "Strength", about: "Exercises with sets and weights" },
  circuit: { label: "Circuit", about: "Rounds, by the clock or by reps" },
  yoga: { label: "Guided yoga", about: "Moves on by itself, with a voice" },
  wod: { label: "WOD", about: "Today's, a classic or your own" },
  cooldown: { label: "Cool-down", about: "Stretches to tick off" },
};
/** What the parts that are lists are for, said where they are edited and done. */
export const LIST_TEXT: Partial<Record<PartKind, string>> = {
  warmup: "Easy moves to get warm before the hard part. Tick them off as you go.",
  skill: "Time to practise one hard move while you are fresh. Tick off each exercise as you go. Nothing here counts as sets.",
  cooldown: "Calm down and stretch what you have trained. Tick off as you go.",
};
const ICON: Record<PartKind, ReactNode> = {
  warmup: <HeartPulseIcon size={22} />, skill: <TargetIcon size={22} />, strength: <DumbbellIcon />, circuit: <RepeatIcon size={22} />, yoga: <YogaIcon size={22} />, wod: <FlameIcon size={22} />, cooldown: <LeafIcon size={22} />,
};
export function PartIcon({ kind, done = false }: { kind: PartKind; done?: boolean }) {
  return <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${done ? "bg-good/15 text-good" : "bg-accent/15 text-accent"}`}>{done ? <CheckIcon /> : ICON[kind]}</span>;
}

export interface Kit { bySlug: ReadonlyMap<string, Exercise>; byId: ReadonlyMap<string, Exercise>; bests: ReadonlyMap<string, number>; place: Place; /** Your own routines and sessions, and the ones friends share with you. */ routines: ReadonlyMap<string, KnownRoutine> }
/** What a suggested session is made from. */
export function useKit(userId: string): Kit | undefined {
  const places = usePlaces(userId);
  const profile = useTrainingProfile(userId);
  const data = useLiveQuery(async () => {
    const rows = await db.exercises.filter((e) => inLibrary(e, userId)).toArray();
    const theirs = await db.routines.filter((r) => r.userId !== userId && !r.deletedAt).toArray();
    const all = [...(await listRoutines(db, userId)), ...(await Promise.all(theirs.map((r) => getRoutineFull(db, r.id)))).filter((r) => r !== null)];
    const known = await Promise.all(all.map(async (full): Promise<[string, KnownRoutine]> => [full.routine.id, { draft: toDraft(full), kind: blockKind(full.routine), day: await suggestedVariant(db, full.routine), friend: full.routine.userId !== userId }]));
    return { routines: new Map(known), bySlug: new Map(rows.map((e) => [e.slug, e])), byId: new Map(rows.map((e) => [e.id, e])), bests: await recentBests(db, userId, rows.map((e) => e.id)) };
  }, [userId]);
  return places && data && profile !== undefined ? { ...data, place: placeOr(places, profile?.placeId) } : undefined;
}

/** Today's WOD at the level picked last. */
export function useDailyWod(): Wod {
  const level = wodLevel.use();
  return wodAt(dailyWod(useToday()), level);
}

/** What a routine or a session holds, in one line. */
export function routineLine(d: RoutineDraft, kit: Kit, daily: Wod): string {
  if (isSession(d)) return (d.parts ?? []).map((p) => (p.routineId ? (kit.routines.get(p.routineId)?.draft.name ?? "") : p.name)).filter(Boolean).join(" · ");
  const names = d.exercises.map((e) => kit.byId.get(e.exerciseId)?.name ?? "");
  return d.parts?.[0] ? partLine(d.parts[0], [], daily) : names.join(", ");
}

/** A part as a row: what it is, what it holds and about how long it takes. */
export function PartSummary({ part, draft, kit, daily }: { part: SessionPart; draft: Pick<RoutineDraft, "exercises">; kit: Kit; daily: Wod }) {
  const names = draft.exercises.filter((e) => e.partId === part.id).map((e) => kit.byId.get(e.exerciseId)?.name ?? "");
  const minutes = partMinutes(part, draft.exercises, daily);
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{part.name}{part.variant && <span className="ml-2"><VariantBadge variant={part.variant} /></span>}</span>
        {minutes > 0 && <span className="shrink-0 text-sm tabular-nums text-muted">{minutes} min</span>}
      </span>
      <span className="mt-0.5 line-clamp-2 text-sm text-muted">{partLine(part, names, daily)}</span>
    </span>
  );
}

/** The day's, the user's own, or a well-known one. Null = the one of the day it is done. */
export function WodPicker({ userId, value, onPick, onClose }: { userId: string; value: Wod | null; onPick: (w: Wod | null) => void; onClose: () => void }) {
  const own = useOwnWods(userId) ?? [];
  const row = (w: Wod) => ({ value: w as Wod | null, label: `${w.name}, ${wodFormatLine(w)}`, checked: value?.id === w.id });
  return (
    <MenuSheet
      label="Choose WOD"
      title="Choose WOD"
      sections={[{ items: [{ value: null as Wod | null, label: "WOD of the day, new every day", checked: value === null }] }, ...(own.length ? [{ title: "Yours", items: own.map(row) }] : []), { title: "Well-known", items: KNOWN_WODS.map(row) }]}
      onSelect={onPick}
      onClose={onClose}
    />
  );
}
