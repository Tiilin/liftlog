import type { Exercise } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { z } from "zod";
import { db } from "../data/db";
import { json, localSetting } from "../data/local-setting";
import { requestSync } from "../data/sync";
import { inLibrary } from "../data/own-exercises";
import { syncExercises } from "../data/sync-exercises";
import { ExerciseThumb } from "../library/ExerciseImage";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { Button, Card } from "../ui";
import { ExercisePicker } from "../workout/ExercisePicker";
import { buildImportRows, matchExercises, parseHevyCsv, type MatchResult, type ParseResult } from "./hevy";
import { CircleCheckIcon } from "../icons";

/** Hevy exercise name → exercise id, from earlier imports on this device. */
const rememberedMatches = localSetting("import.hevy.map", {}, json(z.record(z.string(), z.string())));

type Choice = string | null; // exercise id, or null = leave out

/** Settings → Import from Hevy: pick the CSV, check the exercise matches, import. */
export function ImportHevy({ userId }: { userId: string }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [matches, setMatches] = useState<Map<string, MatchResult>>(new Map());
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ imported: number; duplicates: number; sets: number; linked: number; notFound: number } | null>(null);

  const byId = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const result = parseHevyCsv(await file.text());
      if (!result.workouts.length) throw new Error(result.wods ? "There are only WODs in this file, and they can't be imported." : "No workouts found in this file.");
      // Read straight from the DB so a quick pick right after opening the page still works.
      let library = await db.exercises.toArray();
      if (!library.length) {
        // First launch: the exercise library may still be downloading.
        await syncExercises(db);
        library = await db.exercises.toArray();
      }
      if (!library.length) throw new Error("The exercise library hasn't loaded yet. Check your connection and try again.");
      const remembered = await rememberedMatches.get();
      const m = matchExercises(result.exerciseNames, library.filter((e) => inLibrary(e, userId)), remembered);
      setMatches(m);
      // Confident matches are pre-chosen; unsure ones start on the best guess but are flagged for a look.
      setChoices(Object.fromEntries(result.exerciseNames.map((n) => [n, m.get(n)?.exerciseId ?? null])));
      setParsed(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read the file.");
    }
  }

  async function runImport() {
    if (!parsed) return;
    setBusy(true);
    try {
      const existing = (await db.workouts.where("userId").equals(userId).toArray()).filter((w) => !w.deletedAt).map((w) => w.startedAt);
      const routines = await db.routines.where("userId").equals(userId).toArray();
      const rows = buildImportRows(parsed.workouts, choices, userId, existing, routines);
      await db.transaction("rw", [db.workouts, db.workoutExercises, db.workoutSets, db.meta], async () => {
        await db.workouts.bulkAdd(rows.workouts);
        await db.workoutExercises.bulkAdd(rows.workoutExercises);
        await db.workoutSets.bulkAdd(rows.workoutSets);
        // Remember choices so the next export (with newer workouts) imports without questions.
        const remembered = { ...(await rememberedMatches.get()) };
        for (const [name, id] of Object.entries(choices)) if (id) remembered[name] = id;
        await rememberedMatches.set(remembered);
      });
      requestSync();
      setDone({
        imported: rows.workouts.length,
        duplicates: rows.duplicates,
        sets: rows.workoutSets.length,
        linked: rows.linkedToRoutine,
        notFound: rows.routineNotFound,
      });
    } catch {
      setError("Something went wrong while saving. Nothing was imported – try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Page>
        <Card className="flex flex-col items-center gap-2 py-8 text-center">
          <span className="text-good"><CircleCheckIcon /></span>
          <h2 className="text-xl font-bold">
            Imported {done.imported} {done.imported === 1 ? "workout" : "workouts"}
          </h2>
          <p className="text-muted">
            {done.sets.toLocaleString()} sets
            {done.duplicates > 0 && ` · ${done.duplicates} already in Crosscut, skipped`}
          </p>
          {done.linked + done.notFound > 0 && (
            <p className="text-sm text-muted">
              {done.linked} linked to a routine
              {done.notFound > 0 && ` · ${done.notFound} without a matching routine`}
            </p>
          )}
          <p className="text-sm text-muted">They'll sync to your other devices in the background.</p>
        </Card>
        <Button onClick={() => navigate("/history")}>See history</Button>
        <Button variant="secondary" onClick={() => navigate("/profile")}>Back to profile</Button>
      </Page>
    );
  }

  if (!parsed) {
    return (
      <Page>
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold">1. Export from Hevy</h2>
          <p className="text-sm text-muted">
            In Hevy: <strong className="text-fg">Profile → Settings → Export &amp; Import Data → Export Data → Export Workouts</strong>. Save the CSV file.
          </p>
          <h2 className="mt-2 font-semibold">2. Choose the file here</h2>
          <label className="cursor-pointer rounded-xl bg-accent py-3 text-center font-semibold text-white active:bg-accent-strong">
            Choose CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Hevy export file"
              className="sr-only"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          <p className="text-xs text-muted">The file is read on your phone. Workouts you already have (same start time) are skipped, so importing again later is safe.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </Card>
      </Page>
    );
  }

  const names = parsed.exerciseNames;
  const setCount = (name: string) => parsed.workouts.reduce((n, w) => n + w.exercises.filter((e) => e.name === name).reduce((a, e) => a + e.sets.length, 0), 0);
  const unsure = names.filter((n) => !matches.get(n)?.sure);
  const sure = names.filter((n) => matches.get(n)?.sure);
  const first = parsed.workouts[0]!;
  const last = parsed.workouts[parsed.workouts.length - 1]!;
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const included = names.filter((n) => choices[n]).length;

  return (
    <Page>
      <section aria-label="Summary" className="flex flex-col gap-1 rounded-2xl bg-surface p-5">
        <p className="text-2xl font-bold tabular-nums">
          {parsed.workouts.length} <span className="text-base font-medium text-muted">workouts</span>
        </p>
        <p className="text-sm text-muted">
          {fmt(first.startedAt)} – {fmt(last.startedAt)} · {names.length} exercises
        </p>
        {parsed.skippedRows.length > 0 && <p className="text-xs text-warn">{parsed.skippedRows.length} rows couldn't be read and will be left out.</p>}
        {parsed.wods > 0 && <p className="text-xs text-muted">{parsed.wods === 1 ? "1 WOD" : `${parsed.wods} WODs`} in the file can't be imported and will be left out.</p>}
      </section>

      {unsure.length > 0 && (
        <section aria-label="Check these" className="flex flex-col gap-2">
          <h2 className="text-lg font-bold">Check these ({unsure.length})</h2>
          <p className="-mt-1 text-sm text-muted">We weren't sure which exercise these are. Pick one, or leave it out.</p>
          {unsure.map((n) => (
            <MappingRow
              key={n}
              name={n}
              sets={setCount(n)}
              chosen={choices[n] ? byId.get(choices[n]!) : undefined}
              suggestions={matches.get(n)?.suggestions ?? []}
              onChoose={(id) => setChoices((c) => ({ ...c, [n]: id }))}
              onSearch={() => setPicking(n)}
            />
          ))}
        </section>
      )}

      {sure.length > 0 && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl bg-surface p-4 font-semibold">
            Matched automatically ({sure.length})
            <span className="text-sm text-accent group-open:hidden">Show</span>
            <span className="hidden text-sm text-accent group-open:inline">Hide</span>
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {sure.map((n) => (
              <MappingRow
                key={n}
                name={n}
                sets={setCount(n)}
                chosen={choices[n] ? byId.get(choices[n]!) : undefined}
                suggestions={[]}
                onChoose={(id) => setChoices((c) => ({ ...c, [n]: id }))}
                onSearch={() => setPicking(n)}
              />
            ))}
          </div>
        </details>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="sticky bottom-24 flex flex-col gap-2 pt-2">
        <Button onClick={runImport} disabled={busy || included === 0}>
          {busy ? "Importing…" : `Import ${parsed.workouts.length} workouts`}
        </Button>
        {included < names.length && (
          <p className="text-center text-xs text-muted">
            {names.length - included} {names.length - included === 1 ? "exercise is" : "exercises are"} left out.
          </p>
        )}
      </div>

      {picking && (
        <ExercisePicker
          userId={userId}
          single
          title="Choose exercise"
          initialQuery={picking.replace(/\s*\([^)]*\)\s*$/, "")}
          onCancel={() => setPicking(null)}
          onAdd={([id]) => {
            setChoices((c) => ({ ...c, [picking]: id ?? null }));
            setPicking(null);
          }}
        />
      )}
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
      <PageHeader title="Import from Hevy" />
      {children}
    </main>
  );
}

function MappingRow(props: {
  name: string;
  sets: number;
  chosen: Exercise | undefined;
  suggestions: Exercise[];
  onChoose: (id: string | null) => void;
  onSearch: () => void;
}) {
  const { name, sets, chosen } = props;
  const others = props.suggestions.filter((e) => e.id !== chosen?.id).slice(0, 3);
  return (
    <article aria-label={name} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 truncate font-semibold">{name}</p>
        <p className="shrink-0 text-xs text-muted">{sets} {sets === 1 ? "set" : "sets"}</p>
      </div>
      <div className="flex items-center gap-3">
        {chosen ? (
          <>
            <ExerciseThumb exercise={chosen} name={chosen.name} className="h-10 w-10 rounded-full!" />
            <p className="min-w-0 flex-1 text-sm">
              <span className="text-muted">→ </span>
              <span aria-label="Imports as">{chosen.name}</span>
            </p>
          </>
        ) : (
          <p className="flex-1 text-sm text-warn">Left out</p>
        )}
        <button onClick={props.onSearch} className="shrink-0 text-sm font-semibold text-accent">Change</button>
        {chosen && (
          <button onClick={() => props.onChoose(null)} className="shrink-0 text-sm font-semibold text-muted">Skip</button>
        )}
      </div>
      {others.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Suggestions">
          {others.map((e) => (
            <button key={e.id} onClick={() => props.onChoose(e.id)} className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium active:bg-border">
              {e.name}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
