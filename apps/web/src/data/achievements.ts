import { FALLBACK_ART, type BadgeArtKey, type BadgeTier } from "../badge-art";
import { BODY_PART_OF, countsForMuscles, workoutPartners, type BodyPart, type MuscleGroup } from "@liftlog/shared";
import type { Activity } from "./activities";
import { weekStart, type WorkoutFacts } from "./profile-stats";
import { recordLabels } from "./records";
import { levelOf } from "./wod-levels";

/**
 * Achievements are derived, never stored: replaying finished workouts in order
 * tells us what is unlocked and when. Only "which ones has the user already
 * celebrated" is kept (locally) so the unlock animation shows once.
 */

export type AchievementGroup = "training" | "trophies" | "distance" | "variety" | "wod" | "together" | "goals" | "fun";

export interface AchievementDef {
  id: string;
  group: AchievementGroup;
  /** Illustration key (`badge-art.tsx`). */
  icon: BadgeArtKey;
  /** Medallion metal. */
  tier: BadgeTier;
  title: string;
  description: string;
  /** Steps of the same thing are shown as one row (`SERIES`). */
  series?: SeriesId;
  /** The step, written on the medal and under it: "10 km". */
  mark?: string;
  /** Target for the progress bar; omitted for one-off achievements. */
  target?: number;
  unit?: "workouts" | "weeks" | "kg" | "records" | "hours" | "exercises" | "km" | "m" | "poses" | "WODs" | "goals" | "sets" | "trophies";
  /** What `target` is compared with. */
  metric?: Metric;
}

export interface AchievementState extends AchievementDef {
  unlockedAt: string | null;
  /** Progress toward `target` (capped at it). */
  value: number;
}

export type SeriesId = keyof typeof SERIES;
export type Metric =
  | "workouts" | "weeks" | "kg" | "records" | "hours" | "exercises"
  | "footKm" | "wheelsKm" | "waterKm" | "runKm" | "walkKm" | "rideKm" | "swimM"
  | "yoga" | "calisthenics" | "crossfit" | "bodyWeeks" | "wods" | "together" | "goals"
  | "beaten" | "cupWeight" | "cupVolume" | "cupReps";

/** In the order they are shown within their group. */
export const SERIES = {
  workouts: { title: "Workouts", about: "Finished in total" },
  streak: { title: "Week streaks", about: "Weeks in a row with your goal met" },
  volume: { title: "Total lifted", about: "Every set added up" },
  records: { title: "Personal records", about: "Set in total" },
  beaten: { title: "Better than last time", about: "Sets that went better than the time before" },
  cupWeight: { title: "Weight trophies", about: "Heavier than ever on an exercise" },
  cupVolume: { title: "Volume trophies", about: "Your best set yet, weight times reps" },
  cupReps: { title: "Reps trophies", about: "More reps than ever, on exercises without weight" },
  hours: { title: "Time", about: "Hours of training" },
  foot: { title: "On foot", about: "Running and walking in total" },
  wheels: { title: "On wheels", about: "Riding in total" },
  water: { title: "In the water", about: "Swimming in total" },
  run: { title: "Longest run", about: "In one go" },
  walk: { title: "Longest walk", about: "In one go" },
  ride: { title: "Longest ride", about: "In one go" },
  swim: { title: "Longest swim", about: "In one go" },
  exercises: { title: "Different exercises", about: "Trained at least once" },
  yoga: { title: "Yoga", about: "Different poses" },
  calisthenics: { title: "Calisthenics", about: "Different exercises" },
  body: { title: "Head to toe", about: "Weeks with all six body parts trained" },
  wods: { title: "WODs", about: "Finished in total" },
  friends: { title: "With friends", about: "Workouts together" },
  goals: { title: "Goals reached", about: "Exercises where you got to your goal weight" },
} as const;

export const GROUP_LABEL: Record<AchievementGroup, string> = {
  training: "Training",
  trophies: "Trophies",
  distance: "Distance",
  variety: "Ways to train",
  wod: "WOD",
  together: "Together",
  goals: "Goals",
  fun: "Just for fun",
};

type Step = [target: number, tier: BadgeTier, title: string, description: string, icon?: BadgeArtKey];
/** The steps of a series. Ids are `<series>-<target>`. */
const steps = (series: SeriesId, group: AchievementGroup, metric: Metric, unit: NonNullable<AchievementDef["unit"]>, icon: BadgeArtKey, list: Step[]): AchievementDef[] =>
  list.map(([target, tier, title, description, own]) => ({
    id: `${series}-${target}`, group, series, metric, unit, target, tier, title, description, icon: own ?? icon,
    mark: unit === "km" ? `${target.toLocaleString("en")} km` : unit === "m" ? `${target / 1000} km` : target.toLocaleString("en"),
  }));

const workoutDefs: AchievementDef[] = [
  { id: "workouts-1", series: "workouts", metric: "workouts", mark: "1", group: "training", icon: "party", tier: "bronze", title: "First rep", description: "Finish your first workout", target: 1, unit: "workouts" },
  { id: "workouts-10", series: "workouts", metric: "workouts", mark: "10", group: "training", icon: "kettlebell", tier: "bronze", title: "Getting started", description: "Finish 10 workouts", target: 10, unit: "workouts" },
  { id: "workouts-25", series: "workouts", metric: "workouts", mark: "25", group: "training", icon: "barbell", tier: "bronze", title: "Regular", description: "Finish 25 workouts", target: 25, unit: "workouts" },
  { id: "workouts-50", series: "workouts", metric: "workouts", mark: "50", group: "training", icon: "medal-bronze", tier: "bronze", title: "Half century", description: "Finish 50 workouts", target: 50, unit: "workouts" },
  { id: "workouts-100", series: "workouts", metric: "workouts", mark: "100", group: "training", icon: "medal-silver", tier: "silver", title: "Centurion", description: "Finish 100 workouts", target: 100, unit: "workouts" },
  { id: "workouts-250", series: "workouts", metric: "workouts", mark: "250", group: "training", icon: "medal-gold", tier: "gold", title: "Lifer", description: "Finish 250 workouts", target: 250, unit: "workouts" },
  { id: "workouts-500", series: "workouts", metric: "workouts", mark: "500", group: "training", icon: "crown", tier: "gold", title: "Iron legend", description: "Finish 500 workouts", target: 500, unit: "workouts" },
];

export const streakDefs = (goal: number): AchievementDef[] =>
  [
    [2, "flame", "bronze", "On a roll"],
    [4, "calendar-4", "bronze", "A month strong"],
    [12, "calendar-12", "silver", "Quarter"],
    [26, "bolt", "gold", "Half a year"],
    [52, "trophy", "gold", "Full year"],
  ].map(([n, icon, tier, title]) => ({
    id: `streak-${n}`,
    group: "training" as const,
    series: "streak" as const,
    metric: "weeks" as const,
    mark: `${n}`,
    icon: icon as BadgeArtKey,
    tier: tier as BadgeTier,
    title: title as string,
    description: `Hit your weekly goal (${goal} ${goal === 1 ? "workout" : "workouts"}) ${n} weeks in a row`,
    target: n as number,
    unit: "weeks" as const,
  }));

// Rough real-world weights, rounded so the joke lands rather than the decimals.
const volumeDefs: AchievementDef[] = [
  [1_000, "car", "bronze", "Small car", "Lift 1 tonne in total – about a small car"],
  [6_000, "elephant", "bronze", "Elephant", "Lift 6 tonnes in total – about an African elephant"],
  [40_000, "truck", "silver", "Loaded truck", "Lift 40 tonnes in total – about a fully loaded truck"],
  [150_000, "whale", "gold", "Blue whale", "Lift 150 tonnes in total – about a blue whale"],
  [500_000, "plane", "gold", "Jumbo jet", "Lift 500 tonnes in total – more than a fully loaded jumbo jet"],
  [1_000_000, "tower", "gold", "Megaton-ish", "Lift 1,000 tonnes in total"],
].map(([kg, icon, tier, title, description]) => ({
  id: `volume-${kg}`,
  group: "training" as const,
  series: "volume" as const,
  metric: "kg" as const,
  mark: `${(kg as number) / 1000} t`,
  icon: icon as BadgeArtKey,
  tier: tier as BadgeTier,
  title: title as string,
  description: description as string,
  target: kg as number,
  unit: "kg" as const,
}));

const recordDefs: AchievementDef[] = [
  { id: "records-1", series: "records", metric: "records", mark: "1", group: "trophies", icon: "chart-up", tier: "bronze", title: "New best", description: "Beat your best on an exercise", target: 1, unit: "records" },
  { id: "records-10", series: "records", metric: "records", mark: "10", group: "trophies", icon: "rocket", tier: "silver", title: "Climbing", description: "Set 10 personal records", target: 10, unit: "records" },
  { id: "records-50", series: "records", metric: "records", mark: "50", group: "trophies", icon: "star", tier: "gold", title: "Record breaker", description: "Set 50 personal records", target: 50, unit: "records" },
  { id: "records-100", series: "records", metric: "records", mark: "100", group: "trophies", icon: "comet", tier: "gold", title: "Out of this world", description: "Set 100 personal records", target: 100, unit: "records" },
];

const timeDefs: AchievementDef[] = [
  { id: "hours-10", series: "hours", metric: "hours", mark: "10 h", group: "training", icon: "stopwatch", tier: "bronze", title: "Ten hours", description: "Train for 10 hours in total", target: 10, unit: "hours" },
  { id: "hours-50", series: "hours", metric: "hours", mark: "50 h", group: "training", icon: "hourglass", tier: "silver", title: "Fifty hours", description: "Train for 50 hours in total", target: 50, unit: "hours" },
  { id: "hours-100", series: "hours", metric: "hours", mark: "100 h", group: "training", icon: "clock", tier: "gold", title: "Hundred hours", description: "Train for 100 hours in total", target: 100, unit: "hours" },
  { id: "hours-250", series: "hours", metric: "hours", mark: "250 h", group: "training", icon: "sun-moon", tier: "gold", title: "Day and night", description: "Train for 250 hours in total", target: 250, unit: "hours" },
];

const varietyDefs: AchievementDef[] = [
  { id: "variety-10", series: "exercises", metric: "exercises", mark: "10", group: "variety", icon: "puzzle", tier: "bronze", title: "Explorer", description: "Train 10 different exercises", target: 10, unit: "exercises" },
  { id: "variety-25", series: "exercises", metric: "exercises", mark: "25", group: "variety", icon: "map", tier: "silver", title: "Well rounded", description: "Train 25 different exercises", target: 25, unit: "exercises" },
  { id: "variety-50", series: "exercises", metric: "exercises", mark: "50", group: "variety", icon: "compass", tier: "gold", title: "Try everything", description: "Train 50 different exercises", target: 50, unit: "exercises" },
];

const funDefs: AchievementDef[] = [
  { id: "early-bird", group: "fun", icon: "sunrise", tier: "silver", title: "Early bird", description: "Start a workout before 7:00" },
  { id: "night-owl", group: "fun", icon: "owl", tier: "silver", title: "Night owl", description: "Start a workout after 21:00" },
  { id: "weekend", group: "fun", icon: "sofa", tier: "silver", title: "No days off", description: "Train on both Saturday and Sunday of the same weekend" },
  { id: "heavy-light", group: "fun", icon: "wave", tier: "silver", title: "Wave rider", description: "Do both the heavy and the light variant of a routine" },
];

const trophyDefs: AchievementDef[] = [
  ...steps("beaten", "trophies", "beaten", "sets", "step-up", [
    [25, "bronze", "One better", "Beat last time in 25 sets"],
    [100, "silver", "Step by step", "Beat last time in 100 sets"],
    [500, "gold", "Always forward", "Beat last time in 500 sets"],
    [1000, "gold", "Unstoppable", "Beat last time in 1,000 sets"],
  ]),
  ...steps("cupWeight", "trophies", "cupWeight", "trophies", "cup-weight", [
    [10, "bronze", "Heavier", "Win 10 weight trophies"],
    [50, "silver", "Plate collector", "Win 50 weight trophies"],
    [100, "gold", "Heavyweight", "Win 100 weight trophies"],
  ]),
  ...steps("cupVolume", "trophies", "cupVolume", "trophies", "cup-volume", [
    [10, "bronze", "Big sets", "Win 10 volume trophies"],
    [50, "silver", "Bigger sets", "Win 50 volume trophies"],
    [100, "gold", "Trophy cabinet", "Win 100 volume trophies"],
  ]),
  ...steps("cupReps", "trophies", "cupReps", "trophies", "cup-reps", [
    [10, "bronze", "One more", "Win 10 reps trophies"],
    [50, "gold", "And one more", "Win 50 reps trophies"],
  ]),
  { id: "full-set", group: "trophies", icon: "cup-full", tier: "silver", title: "Full set", description: "Win the weight, volume and 1RM trophies on one exercise in one workout" },
  { id: "hat-trick", group: "trophies", icon: "cups", tier: "gold", title: "Hat trick", description: "Win trophies on three exercises in one workout" },
];

const distanceDefs: AchievementDef[] = [
  { id: "activity-first", group: "distance", icon: "door", tier: "bronze", title: "Out the door", description: "Finish your first run, ride, walk, swim or ski" },
  ...steps("foot", "distance", "footKm", "km", "shoe", [
    [25, "bronze", "Warmed up", "Run and walk 25 km in total"],
    [100, "silver", "On foot", "Run and walk 100 km in total"],
    [250, "silver", "Well worn soles", "Run and walk 250 km in total"],
    [500, "gold", "New shoes, please", "Run and walk 500 km in total"],
    [1000, "gold", "A thousand on foot", "Run and walk 1,000 km in total"],
  ]),
  ...steps("wheels", "distance", "wheelsKm", "km", "bike", [
    [100, "bronze", "Rolling", "Ride 100 km in total"],
    [500, "silver", "On wheels", "Ride 500 km in total"],
    [1000, "silver", "Four figures", "Ride 1,000 km in total"],
    [2500, "gold", "Long hauler", "Ride 2,500 km in total"],
    [5000, "gold", "Road legend", "Ride 5,000 km in total"],
  ]),
  ...steps("water", "distance", "waterKm", "km", "goggles", [
    [2, "bronze", "Wet hair", "Swim 2 km in total"],
    [10, "silver", "In the water", "Swim 10 km in total"],
    [25, "silver", "Half fish", "Swim 25 km in total"],
    [50, "gold", "Dolphin", "Swim 50 km in total"],
  ]),
  ...steps("run", "distance", "runKm", "km", "bib", [
    [5, "bronze", "Five K", "Run 5 km in one go"],
    [10, "silver", "Ten K", "Run 10 km in one go"],
    [21.1, "gold", "Half marathon", "Run 21.1 km in one go"],
    [42.2, "gold", "Marathon", "Run 42.2 km in one go"],
  ]),
  ...steps("ride", "distance", "rideKm", "km", "helmet", [
    [50, "silver", "Fifty on wheels", "Ride 50 km in one go"],
    [100, "gold", "Hundred on wheels", "Ride 100 km in one go"],
  ]),
  ...steps("walk", "distance", "walkKm", "km", "signpost", [
    [10, "bronze", "Long walk", "Walk 10 km in one go"],
    [20, "silver", "All-day walk", "Walk 20 km in one go"],
  ]),
  ...steps("swim", "distance", "swimM", "m", "buoy", [
    [1000, "bronze", "One K swim", "Swim 1 km in one go"],
    [3000, "gold", "Three K swim", "Swim 3 km in one go"],
  ]),
  { id: "triathlete", group: "distance", icon: "triathlon", tier: "gold", title: "Triathlete", description: "Swim, ride and run in the same week" },
];

const waysDefs: AchievementDef[] = [
  ...steps("yoga", "variety", "yoga", "poses", "lotus", [
    [10, "silver", "Sun salutation", "Train 10 different yoga poses"],
    [25, "gold", "Yogi", "Train 25 different yoga poses"],
  ]),
  ...steps("calisthenics", "variety", "calisthenics", "exercises", "rings", [
    [10, "silver", "Own body weight", "Train 10 different calisthenics exercises"],
    [25, "gold", "Gravity's friend", "Train 25 different calisthenics exercises"],
  ]),
  ...steps("body", "variety", "bodyWeeks", "weeks", "figure", [
    [1, "silver", "Head to toe", "Train all six body parts in one week"],
    [10, "gold", "Head to toe, again", "Train all six body parts in 10 different weeks"],
  ]),
  { id: "crossfit-10", group: "variety", icon: "jump-rope", tier: "silver", title: "Box regular", description: "Train 10 different functional fitness exercises", target: 10, unit: "exercises", metric: "crossfit" },
  { id: "inventor", group: "variety", icon: "bulb", tier: "bronze", title: "Inventor", description: "Train an exercise you made yourself" },
];

const wodDefs: AchievementDef[] = [
  ...steps("wods", "wod", "wods", "WODs", "whistle", [
    [1, "bronze", "3, 2, 1, go", "Finish your first WOD"],
    [10, "silver", "Against the clock", "Finish 10 WODs"],
    [50, "gold", "WOD machine", "Finish 50 WODs"],
  ]),
  { id: "wod-rx", group: "wod", icon: "clipboard", tier: "silver", title: "As written", description: "Finish a WOD at the Rx level" },
];

const togetherDefs: AchievementDef[] = [
  ...steps("friends", "together", "together", "workouts", "friends", [
    [1, "bronze", "Better together", "Finish a workout with a friend"],
    [10, "silver", "Dream team", "Finish 10 workouts with friends"],
    [50, "gold", "Inseparable", "Finish 50 workouts with friends"],
  ]),
  { id: "full-house", group: "together", icon: "house", tier: "gold", title: "Full house", description: "Train with three friends in the same workout" },
];

const goalDefs: AchievementDef[] = steps("goals", "goals", "goals", "goals", "target", [
  [1, "silver", "Goal getter", "Reach a goal weight you set"],
  [5, "gold", "Aim high", "Reach a goal weight on 5 different exercises"],
]);

export function achievementDefs(goal: number): AchievementDef[] {
  return [...workoutDefs, ...streakDefs(goal), ...volumeDefs, ...timeDefs, ...recordDefs, ...trophyDefs, ...distanceDefs, ...varietyDefs, ...waysDefs, ...wodDefs, ...togetherDefs, ...goalDefs, ...funDefs];
}

/** Series that share one drawing, so the step is written on the medal. The others have a drawing per step. */
const OWN_DRAWINGS: readonly (SeriesId | undefined)[] = [undefined, "workouts", "streak", "volume", "records", "hours", "exercises"];
export const medalMark = (d: Pick<AchievementDef, "series" | "mark">) => (OWN_DRAWINGS.includes(d.series) ? undefined : d.mark);

const looks = new Map(achievementDefs(1).map((d) => [d.id, { icon: d.icon, tier: d.tier, mark: medalMark(d) }]));

/**
 * Art and tier for an achievement id, e.g. one in a friend's published summary. Looked up by id
 * rather than trusting the summary's `icon`, which older apps filled with an emoji.
 */
export function achievementLook(id: string): { icon: BadgeArtKey; tier: BadgeTier; mark?: string } {
  return looks.get(id) ?? { icon: FALLBACK_ART, tier: "gold" };
}

/** Skiing has no distances of its own to collect (issue #251). */
const SPORT: Record<Activity["slug"], "run" | "walk" | "ride" | "swim" | "ski"> = {
  Running_Outdoor: "run", Trail_Running_Walking: "run", Walking_Outdoor: "walk", Mountain_Biking: "ride", Bicycling: "ride", Swimming_Pool: "swim", Swimming_Open_Water: "swim", Cross_Country_Skiing: "ski", Roller_Skiing: "ski", SkiErg: "ski",
};

/** Replay finished workouts (any order) and report every achievement's state. */
export function computeAchievements(facts: readonly WorkoutFacts[], goal: number): AchievementState[] {
  const defs = achievementDefs(goal);
  const unlocked = new Map<string, string>();
  const progress = new Map<string, number>();
  const sorted = [...facts].sort((a, b) => a.workout.startedAt.localeCompare(b.workout.startedAt));

  let workouts = 0;
  let volume = 0;
  let minutes = 0;
  let records = 0;
  let bestStreak = 0;
  const exercises = new Set<string>();
  const perWeek = new Map<number, number>();
  const metWeeks = new Set<number>();
  const weekendDays = new Map<number, Set<number>>();
  const variants = new Map<string, Set<string>>();
  const sums = { footKm: 0, wheelsKm: 0, waterKm: 0, runKm: 0, walkKm: 0, rideKm: 0, swimM: 0, wods: 0, together: 0, beaten: 0, cupWeight: 0, cupVolume: 0, cupReps: 0 };
  const seen = { yoga: new Set<string>(), calisthenics: new Set<string>(), crossfit: new Set<string>(), goals: new Set<string>() };
  const partsByWeek = new Map<number, Set<BodyPart>>();
  const fullWeeks = new Set<number>();
  const sportsByWeek = new Map<number, Set<string>>();

  for (const f of sorted) {
    const w = f.workout;
    const start = new Date(w.startedAt);
    const at = w.finishedAt ?? w.startedAt;
    workouts += 1;
    volume += f.volumeKg;
    minutes += f.durationMin;
    records += f.records.length;

    for (const id of f.exerciseIds) exercises.add(id);

    // Week goal: a week counts once it reaches the goal; streak = consecutive met weeks ending here.
    const wk = weekStart(start).getTime();
    perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
    if (perWeek.get(wk)! >= goal && !metWeeks.has(wk)) {
      metWeeks.add(wk);
      let run = 0;
      // Step by calendar days (not ms) so daylight-saving weeks don't break the chain.
      for (const c = new Date(wk); metWeeks.has(c.getTime()); c.setDate(c.getDate() - 7)) run += 1;
      bestStreak = Math.max(bestStreak, run);
    }

    const day = start.getDay();
    if (day === 6 || day === 0) {
      const days = weekendDays.get(wk) ?? new Set<number>();
      days.add(day);
      weekendDays.set(wk, days);
    }
    if (w.routineId && w.variant) {
      const v = variants.get(w.routineId) ?? new Set<string>();
      v.add(w.variant);
      variants.set(w.routineId, v);
    }

    const done = { "activity-first": !!f.logged, triathlete: false, inventor: false, "wod-rx": false, "full-house": false, "full-set": false, "hat-trick": f.records.length >= 3 } as Record<string, boolean>;
    sums.beaten += f.beaten ?? 0;
    for (const r of f.records) {
      // The same marks as in the history: one per metric, exercise and workout.
      const won = recordLabels(r.values);
      if (won.includes("Weight")) sums.cupWeight += 1;
      if (won.includes("Volume")) sums.cupVolume += 1;
      if (won.includes("Reps")) sums.cupReps += 1;
      if (["Weight", "Volume", "1RM"].every((x) => won.includes(x))) done["full-set"] = true;
    }
    if (f.logged) {
      const km = (f.logged.set.distanceM ?? 0) / 1000;
      const sport = SPORT[f.logged.activity.slug];
      if (sport === "run" || sport === "walk") sums.footKm += km;
      if (sport === "ride") sums.wheelsKm += km;
      if (sport === "swim") sums.waterKm += km;
      if (sport === "swim") sums.swimM = Math.max(sums.swimM, km * 1000);
      else if (sport !== "ski") sums[`${sport}Km`] = Math.max(sums[`${sport}Km`], km);
      const sports = sportsByWeek.get(wk) ?? new Set<string>();
      sportsByWeek.set(wk, sports.add(sport));
      done.triathlete = ["swim", "ride", "run"].every((x) => sports.has(x));
    }
    for (const { exercise: e } of f.exerciseSets) {
      if (e.category === "yoga") seen.yoga.add(e.id);
      if (e.calisthenics) seen.calisthenics.add(e.id);
      if (e.crossfit) seen.crossfit.add(e.id);
      if (e.isCustom && e.ownerId === w.userId) done.inventor = true;
      if (!countsForMuscles(e)) continue;
      const parts = partsByWeek.get(wk) ?? new Set<BodyPart>();
      for (const m of e.primaryMuscles) parts.add(BODY_PART_OF[m as MuscleGroup]);
      partsByWeek.set(wk, parts);
      if (parts.size === 6) fullWeeks.add(wk);
    }
    // A WOD for time stopped before the end has `parts`.
    if (w.wod?.result && w.wod.result.parts === null) {
      sums.wods += 1;
      done["wod-rx"] = levelOf(w.wod) === "rx";
    }
    const friends = workoutPartners(w).length;
    if (friends) sums.together += 1;
    done["full-house"] = friends >= 3;
    for (const id of f.goalsReached ?? []) seen.goals.add(id);

    const hour = start.getHours();
    const values: Record<Metric, number> = {
      ...sums,
      yoga: seen.yoga.size,
      calisthenics: seen.calisthenics.size,
      crossfit: seen.crossfit.size,
      goals: seen.goals.size,
      bodyWeeks: fullWeeks.size,
      workouts,
      weeks: bestStreak,
      kg: volume,
      records,
      hours: minutes / 60,
      exercises: exercises.size,
    };
    for (const d of defs) {
      if (unlocked.has(d.id)) continue;
      let on: boolean;
      if (d.metric) on = values[d.metric] >= d.target! - 1e-6;
      else if (d.id in done) on = done[d.id]!;
      else if (d.id === "early-bird") on = hour < 7;
      else if (d.id === "night-owl") on = hour >= 21;
      else if (d.id === "weekend") on = (weekendDays.get(wk)?.size ?? 0) === 2;
      else on = w.routineId !== null && (variants.get(w.routineId)?.size ?? 0) >= 2;
      if (on) unlocked.set(d.id, at);
    }
    for (const d of defs) if (d.metric) progress.set(d.id, values[d.metric]);
  }

  return defs.map((d) => ({
    ...d,
    unlockedAt: unlocked.get(d.id) ?? null,
    value: d.target ? Math.min(d.target, progress.get(d.id) ?? 0) : unlocked.has(d.id) ? 1 : 0,
  }));
}

/** Several unlocked by the same workout: the biggest first. */
export const biggestFirst = <T extends { tier: BadgeTier }>(list: readonly T[]): T[] => [...list].sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier));
const TIERS: readonly BadgeTier[] = ["bronze", "silver", "gold"];

/**
 * When the achievements of issue #211 came. Earlier workouts unlock them too, but that isn't news:
 * friends' feeds leave out the ones earned before this (`buildSummary()`).
 */
const ADDED_AT = "2026-12-30T00:00:00.000Z";
const FIRST_ONES = new Set([
  ...[1, 10, 25, 50, 100, 250, 500].map((n) => `workouts-${n}`), ...[2, 4, 12, 26, 52].map((n) => `streak-${n}`),
  ...[1_000, 6_000, 40_000, 150_000, 1_000_000].map((n) => `volume-${n}`), ...[1, 10, 50].map((n) => `records-${n}`),
  ...[10, 50, 100].map((n) => `hours-${n}`), ...[10, 25, 50].map((n) => `variety-${n}`), "early-bird", "night-owl", "weekend", "heavy-light",
]);
export const isNews = (a: Pick<AchievementState, "id" | "unlockedAt">) => a.unlockedAt !== null && (FIRST_ONES.has(a.id) || a.unlockedAt >= ADDED_AT);

/** Unlocked ones, most recent first. */
export function recentlyUnlocked(states: readonly AchievementState[]): AchievementState[] {
  return states.filter((s) => s.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!));
}

export function formatProgress(s: AchievementState): string {
  const v = s.value;
  switch (s.unit) {
    case "kg": {
      const t = (kg: number) => (s.target! < 10_000 ? (kg / 1000).toFixed(1) : Math.floor(kg / 1000).toLocaleString());
      return `${t(v)} / ${t(s.target!)} t`;
    }
    case "hours":
      return `${Math.floor(v)} / ${s.target} h`;
    case "km":
      return `${(Math.floor(v * 10) / 10).toLocaleString("en")} / ${s.target!.toLocaleString("en")} km`;
    case "m":
      return `${(Math.floor(v / 10) / 100).toLocaleString("en")} / ${s.target! / 1000} km`;
    default:
      return `${Math.floor(v)} / ${s.target}`;
  }
}
