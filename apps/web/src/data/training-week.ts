import type { Aim, Exercise, Focus, Gear, Level, Meet, RaceGoal, Sport, TargetSet, TrainingProfile, YogaAim } from "@liftlog/shared";
import type { Activity } from "./activities";
import type { WorkoutFacts } from "./profile-stats";
import { addDays, daysBetween, longestBefore, type GoalWeek } from "./goal-plan";
import { goalSessions } from "./goal-week";
import { CLASS_NAME } from "./class-plan";
import { heavySets, isHeavyPlan, loadable } from "./heavy-plan";
import { heavyOf, isLight, type LiftWeek } from "./block-plan";
import { HEAVY_FOR, heavyFor, heavyRest } from "./powerlifting";
import { NO_EQUIPMENT, placeOr, type Place } from "./places";
import { buildProgram, doseFor, minutesFor, setsFor, type Dose, type Move, type ProgramDays } from "./programs";
import { partOf, type YearPart } from "./season";
import { activitiesOf, goalOf, isEndurance, seasonOf, type EnduranceSport } from "./training-profile";

/**
 * A week of training from the training profile. Worked out from the answers by fixed rules every
 * time, never stored: only the routines the user picks for a session are.
 */

export interface Step {
  /** "10 min", "6 × 400 m". */
  amount: string;
  text: string;
}
export interface PlannedExercise {
  exercise: Exercise;
  list: TargetSet[];
  rest: number;
  note: string | null;
  /** What it can be swapped for: the ones for the same job, and the muscles' other exercises when there is a `move`. */
  swap?: { key: string; options: string[]; move?: Move };
}
export interface Session {
  /** The same for as long as the answers that made it are. */
  key: string;
  sport: Sport;
  /** What doing it is logged as, when that is something else: a run or a strength session for skiers. */
  as?: Sport;
  name: string;
  weekday: number;
  minutes: number | null;
  /** The day trained for. */
  race?: true;
  plan: { kind: "routine"; entries: PlannedExercise[]; place: Place } | { kind: "activity"; activity: Activity; about: string; steps: Step[] } | { kind: "wod"; /** Which of the week's, so that the lift and the skill change. */ index: number } | { kind: "meet"; meet: Meet };
}
export interface TrainingWeek {
  sessions: Session[];
  /** Picked sports that got no day of their own. */
  leftOut: Sport[];
  /** Where in the training year it is, for a sport with a season. */
  part: YearPart | null;
  /** Nothing at any of the places trains the back. */
  noBack: boolean;
}

const WEEKDAYS: Record<number, number[]> = { 2: [1, 5], 3: [0, 2, 5], 4: [0, 1, 3, 5], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 5] };
/** More lifting than this isn't planned, however many days there are. */
const MOST_STRENGTH = 5;
export const dayChoices = (sports: readonly Sport[]): number[] => (sports.length === 1 && sports[0] === "strength" ? [2, 3, 4, 5] : [2, 3, 4, 5, 6]);

/** Days per sport: one each as far as they go, then the main one gets a bit more than half, then the others take turns. */
export function shareDays(sports: readonly Sport[], days: number): Map<Sport, number> {
  const out = new Map<Sport, number>(sports.slice(0, days).map((s) => [s, 1]));
  let left = days - out.size;
  const main = sports[0]!;
  const others = [...out.keys()].slice(1);
  const most = others.length ? Math.ceil((days + 1) / 2) : main === "strength" ? MOST_STRENGTH : days;
  while (left > 0 && out.get(main)! < most) {
    out.set(main, out.get(main)! + 1);
    left--;
  }
  for (let i = 0; left > 0 && others.length; i++, left--) out.set(others[i % others.length]!, out.get(others[i % others.length]!)! + 1);
  return out;
}

/** Spread out so the same kind of training comes back to back as seldom as possible. */
function mix(shares: Map<Sport, number>): Sport[] {
  const left = new Map(shares);
  const order: Sport[] = [];
  for (let n = [...left.values()].reduce((a, b) => a + b, 0); n > 0; n--) {
    const by = [...left].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
    const next = (by.find(([s]) => s !== order.at(-1)) ?? by[0]!)[0];
    order.push(next);
    left.set(next, left.get(next)! - 1);
  }
  return order;
}

type Pick = [slug: string, ...needs: Gear[]];
/** One slot: the first exercise that can be done at the place. */
type Slot = { of: Pick[]; dose: Dose; /** One heavy set, then back-off sets that follow it. */ heavy?: true };
type Plan = { name: string; slots: Slot[] };
const slot = (sets: number, reps: [number, number], rest: number, ...of: Pick[]): Slot => ({ of, dose: { sets, reps, rest } });

const SQUAT: Pick = ["Barbell_Squat", "barbell", "rack"], BENCH: Pick = ["Barbell_Bench_Press_-_Medium_Grip", "barbell", "rack", "bench"], DEADLIFT: Pick = ["Barbell_Deadlift", "barbell"];
const ROW: Pick = ["Bent_Over_Barbell_Row", "barbell"], FRONT: Pick = ["Front_Squat_Clean_Grip", "barbell", "rack"], PLANK: Pick = ["Plank"];
const PULLDOWN: Pick[] = [["Wide-Grip_Lat_Pulldown", "cables"], ["Pullups", "pullupBar"], ROW];

const heavy = (p: Pick): Slot => ({ ...slot(4, [3, 5], 240, p), heavy: true });
const volume = (p: Pick) => slot(4, [6, 8], 180, p);
const PL: Record<"all" | "squat" | "bench" | "deadlift" | "bench2" | "squat2" | "sb" | "db", Plan> = {
  all: { name: "Squat, bench, deadlift", slots: [heavy(SQUAT), heavy(BENCH), heavy(DEADLIFT), slot(3, [30, 45], 60, PLANK)] },
  sb: { name: "Squat and bench", slots: [heavy(SQUAT), heavy(BENCH), slot(3, [6, 8], 120, ROW), slot(3, [30, 45], 60, PLANK)] },
  db: { name: "Deadlift and bench", slots: [heavy(DEADLIFT), volume(BENCH), slot(3, [6, 8], 150, FRONT), slot(3, [8, 10], 90, ...PULLDOWN)] },
  squat: { name: "Squat day", slots: [heavy(SQUAT), slot(3, [6, 8], 180, ["Romanian_Deadlift", "barbell"]), slot(3, [8, 10], 120, ["Leg_Press", "machines"], ["Barbell_Lunge", "barbell", "rack"]), slot(3, [30, 45], 60, PLANK)] },
  bench: { name: "Bench day", slots: [heavy(BENCH), slot(3, [6, 8], 150, ["Close-Grip_Barbell_Bench_Press", "barbell", "rack", "bench"]), slot(4, [6, 8], 120, ROW), slot(3, [10, 15], 60, ["Face_Pull", "cables"], ["Barbell_Rear_Delt_Row", "barbell"])] },
  deadlift: { name: "Deadlift day", slots: [heavy(DEADLIFT), slot(3, [5, 6], 180, FRONT), slot(3, [8, 10], 90, ...PULLDOWN), slot(3, [30, 45], 60, PLANK)] },
  bench2: { name: "Bench volume", slots: [volume(BENCH), slot(3, [6, 8], 150, ["Standing_Military_Press", "barbell"]), slot(3, [8, 10], 90, ...PULLDOWN), slot(3, [10, 12], 60, ["Triceps_Pushdown", "cables"], ["Dips_-_Triceps_Version", "dipBars"], ["Push-Ups_-_Close_Triceps_Position"])] },
  squat2: { name: "Squat volume", slots: [volume(SQUAT), slot(3, [6, 8], 150, ["Good_Morning", "barbell"]), slot(3, [10, 12], 90, ["Lying_Leg_Curls", "machines"], ["Barbell_Lunge", "barbell", "rack"]), slot(3, [30, 45], 60, PLANK)] },
};
const PL_WEEKS: Plan[][] = [[PL.all], [PL.sb, PL.db], [PL.squat, PL.bench, { ...PL.db, name: "Deadlift day" }], [PL.squat, PL.bench, PL.deadlift, PL.bench2], [PL.squat, PL.bench, PL.deadlift, PL.bench2, PL.squat2]];

const lift = (sets: number, ...of: string[]) => slot(sets, [2, 3], 150, ...of.map((s): Pick => [s, "barbell"]));
function olympic(n: number, level: Level): Plan[] {
  const easy = level === "beginner";
  const snatch = easy ? "Power_Snatch" : "Snatch", clean = easy ? "Power_Clean" : "Clean_and_Jerk";
  const A: Plan = { name: "Snatch day", slots: [lift(5, snatch), slot(3, [3, 4], 150, ["Snatch_Pull", "barbell"]), slot(3, [3, 5], 150, ["Overhead_Squat", "barbell"]), slot(4, [4, 6], 180, SQUAT)] };
  const B: Plan = { name: "Clean and jerk day", slots: [lift(5, clean), ...(easy ? [lift(4, "Power_Jerk")] : []), slot(3, [3, 4], 150, ["Clean_Pull", "barbell"]), slot(4, [3, 5], 180, FRONT), slot(3, [30, 45], 60, PLANK)] };
  const C: Plan = { name: "Both lifts", slots: [lift(4, snatch), lift(4, clean), slot(3, [4, 6], 180, FRONT), slot(3, [6, 8], 120, ["Good_Morning", "barbell"])] };
  const D: Plan = { name: "Strength for the lifts", slots: [slot(5, [4, 6], 180, SQUAT), slot(4, [5, 6], 150, ["Standing_Military_Press", "barbell"]), slot(3, [5, 6], 150, ["Romanian_Deadlift", "barbell"]), slot(3, [6, 10], 90, ["Pullups", "pullupBar"], ROW)] };
  const E: Plan = { name: "Technique from the hang", slots: [lift(5, "Hang_Snatch"), lift(5, "Hang_Clean"), lift(4, "Power_Jerk"), slot(3, [30, 45], 60, PLANK)] };
  return n === 1 ? [C] : [A, B, C, D, E].slice(0, n);
}

const REPS: [number, number] = [5, 10], HOLD: [number, number] = [20, 30];
function calisthenics(level: Level): Plan[] {
  const s = (reps: [number, number], ...of: Pick[]) => slot(4, reps, level === "beginner" ? 90 : 120, ...of);
  const c = (name: string) => `Calisthenics_${name}`;
  const ROWS: Pick[] = [["Bodyweight_Mid_Row", "pullupBar"], ["Inverted_Row", "barbell", "rack"]];
  if (level === "beginner")
    return [
      { name: "Pull and push basics", slots: [s([3, 5], [c("Negative_Pull_Up"), "pullupBar"], ["Calisthenics_Cossack_Squat"]), s(REPS, ["Incline_Push-Up"]), s(REPS, ...ROWS, [c("Knee_Push_Up")]), s([8, 12], ["Bodyweight_Squat"]), s(HOLD, [c("Hollow_Body_Hold")])] },
      { name: "Legs and core basics", slots: [s([6, 10], [c("Bulgarian_Split_Squat_Bodyweight")]), s([6, 10], [c("Pike_Push_Up")]), s(HOLD, [c("Dead_Hang"), "pullupBar"], ["Side_Bridge"]), s([8, 12], ["Single_Leg_Glute_Bridge"]), s(HOLD, [c("Planche_Lean")])] },
    ];
  if (level === "intermediate")
    return [
      { name: "Pull and front lever", slots: [s([8, 15], [c("Front_Lever_Tuck"), "pullupBar"], [c("Hollow_Body_Hold")]), s(REPS, ["Pullups", "pullupBar"], ["Pushups"]), s([6, 10], ...ROWS, ["Push-Up_Wide"]), s([5, 8], [c("Toes_to_Bar"), "pullupBar"], ["Side_Bridge"])] },
      { name: "Push and planche", slots: [s([8, 15], [c("Planche_Tuck")]), s([6, 10], ["Dips_-_Triceps_Version", "dipBars"], [c("Archer_Push_Up")]), s([5, 8], [c("Pseudo_Planche_Push_Up")]), s(HOLD, [c("Handstand_Hold_Wall")])] },
      { name: "Legs and L-sit", slots: [s([6, 10], [c("Bulgarian_Split_Squat_Bodyweight")]), s([6, 10], [c("Cossack_Squat")]), s([10, 15], [c("L_Sit")]), s([10, 15], [c("Single_Leg_Calf_Raise_Bodyweight")])] },
    ];
  return [
    { name: "Front lever and muscle-up", slots: [s([5, 10], [c("Front_Lever"), "pullupBar"], [c("Hollow_Body_Hold")]), s([2, 5], [c("Bar_Muscle_Up"), "pullupBar"], ["Pushups"]), s([4, 6], [c("Archer_Pull_Up"), "pullupBar"], [c("Archer_Push_Up")]), s([3, 6], [c("Dragon_Flag")])] },
    { name: "Planche and handstand", slots: [s([5, 10], [c("Planche_Straddle")]), s([3, 6], ["Handstand_Push-Ups"]), s([6, 10], [c("Pseudo_Planche_Push_Up")]), s(HOLD, [c("Handstand_Hold_Wall")])] },
    { name: "Pistols and core", slots: [s([4, 8], [c("Pistol_Squat")]), s([4, 8], [c("Shrimp_Squat")]), s([4, 6], [c("Hanging_Windshield_Wipers"), "pullupBar"], ["Side_Bridge"]), s([15, 20], [c("L_Sit")])] },
  ];
}

const SKI_PULL: Pick[] = [["Pullups", "pullupBar"], ["Wide-Grip_Lat_Pulldown", "cables"], ROW, ["Pushups"]];
/** What pushes the poles and the legs: back, triceps, core and one leg at a time. */
const SKI_STRENGTH: Plan = { name: "Ski strength", slots: [slot(3, [6, 8], 120, ...SKI_PULL), slot(3, [6, 8], 120, ["Barbell_Lunge", "barbell", "rack"], ["Dumbbell_Lunges", "dumbbells"], ["Calisthenics_Bulgarian_Split_Squat_Bodyweight"]), slot(3, [10, 12], 90, ["Straight-Arm_Pulldown", "cables"], ["Bent-Arm_Dumbbell_Pullover", "dumbbells", "bench"], ["Superman"]), slot(3, [8, 12], 90, ["Dips_-_Triceps_Version", "dipBars"], ["Triceps_Pushdown", "cables"], ["Push-Ups_-_Close_Triceps_Position"]), slot(3, [30, 45], 60, PLANK)] };
const SKI_STRENGTH_SHORT: Plan = { name: "Short ski strength", slots: [SKI_STRENGTH.slots[0]!, SKI_STRENGTH.slots[1]!, SKI_STRENGTH.slots[4]!].map((s) => ({ ...s, dose: { ...s.dose, sets: 2 } })) };

type Flow = { name: string; poses: string[] };
/** Poses without the prefix, in the order they are done; a longer hold and more poses the more used to it you are. */
const YOGA: Record<YogaAim, Flow[]> = {
  mobility: [
    { name: "Hips and hamstrings", poses: ["Cat_Pose", "Cow_Pose", "Downward_Facing_Dog", "Low_Lunge", "Pyramid_Pose", "Triangle_Pose", "Garland_Pose", "Butterfly_Pose", "Pigeon_Pose", "Seated_Forward_Bend"] },
    { name: "Back and shoulders", poses: ["Childs_Pose", "Cat_Pose", "Cow_Pose", "Sphinx_Pose", "Downward_Facing_Dog", "Crescent_Moon_Pose", "Half_Lord_of_the_Fishes_Pose", "Forward_Bend_with_Shoulder_Opener", "Camel_Pose", "Corpse_Pose"] },
  ],
  strength: [
    { name: "Standing strength", poses: ["Downward_Facing_Dog", "Plank_Pose", "Chair_Pose", "Warrior_I", "Warrior_II", "Reverse_Warrior", "Extended_Side_Angle_Pose", "Warrior_III", "Tree_Pose", "Childs_Pose"] },
    { name: "Core and arms", poses: ["Cat_Pose", "Plank_Pose", "Side_Plank_Pose", "Upward_Facing_Dog", "Dolphin_Pose", "Half_Boat_Pose", "Boat_Pose", "Crow_Pose", "Bow_Pose", "Childs_Pose"] },
  ],
  calm: [
    { name: "Evening wind-down", poses: ["Childs_Pose", "Cat_Pose", "Cow_Pose", "Low_Lunge", "Standing_Forward_Bend", "Butterfly_Pose", "Half_Lord_of_the_Fishes_Pose", "Seated_Forward_Bend", "Sphinx_Pose", "Corpse_Pose"] },
    { name: "Slow morning", poses: ["Cat_Pose", "Cow_Pose", "Downward_Facing_Dog", "Standing_Forward_Bend", "Crescent_Moon_Pose", "Warrior_II", "Triangle_Pose", "Tree_Pose", "Seated_Forward_Bend", "Corpse_Pose"] },
  ],
};
/** Too much for a beginner's class. */
const YOGA_HARD = new Set(["Warrior_III", "Crow_Pose", "Bow_Pose", "Camel_Pose", "Boat_Pose", "Dolphin_Pose"]);
/** Done on one side at a time, so they get two sets. */
const YOGA_SIDES = new Set(["Low_Lunge", "Pyramid_Pose", "Triangle_Pose", "Pigeon_Pose", "Crescent_Moon_Pose", "Half_Lord_of_the_Fishes_Pose", "Warrior_I", "Warrior_II", "Warrior_III", "Reverse_Warrior", "Extended_Side_Angle_Pose", "Tree_Pose", "Side_Plank_Pose"]);

type Kind = "easy" | "intervals" | "steady" | "long" | "runWalk";
function kinds(aim: Aim, sport: EnduranceSport, level: Level, n: number): Kind[] {
  if (n <= 0) return [];
  if (aim === "start") return Array.from({ length: n }, () => (sport === "running" && level === "beginner" ? "runWalk" : "easy"));
  const hard: Kind = aim === "faster" ? "intervals" : "steady";
  if (n === 1) return [aim === "faster" ? "intervals" : "long"];
  if (n === 2) return [aim === "faster" ? "intervals" : "easy", "long"];
  const middle: Kind[] = n === 3 ? ["easy"] : n === 4 ? ["easy", aim === "faster" ? "steady" : "easy"] : ["easy", aim === "faster" ? "steady" : "easy", ...Array.from({ length: n - 4 }, (): Kind => "easy")];
  return [hard, ...middle, "long"];
}

const NOUN: Record<EnduranceSport, string> = { running: "run", cycling: "ride", swimming: "swim", skiing: "ski" };
const LONGER: Record<EnduranceSport, number> = { running: 1, cycling: 1.6, swimming: 1, skiing: 1.25 };
const TALK = "Easy enough to talk in whole sentences";

/** The longest lately in a sport, that the long session goes on from. */
export interface Lately {
  minutes: number;
  meters: number;
}
/** The longest of the 30 days before `monday`, or half of the months before after a break, as on the way to a goal. */
export function latelyOf(facts: readonly WorkoutFacts[], monday: string): Map<Sport, Lately> {
  const day = addDays(monday, -1);
  const of = (sport: EnduranceSport, what: "distanceM" | "durationSeconds") => Math.max(longestBefore(facts, sport, day, 30, what), longestBefore(facts, sport, day, 100, what) / 2);
  return new Map((["running", "cycling", "swimming", "skiing"] as const).map((s) => [s, { minutes: of(s, "durationSeconds") / 60, meters: of(s, "distanceM") }] as const).filter(([, l]) => l.minutes > 0));
}
/** A session never grows more than this past the longest of the last 30 days (see goal-plan.ts). */
const GROWTH = 1.1;
/** "Go further" stops growing here; longer than this is for a goal with a date. */
const LONGEST_MIN = 150, LONGEST_SWIM_M = 4000;
/** Whole minutes while it is short, so that it can grow at all. */
const tidy = (m: number) => Math.max(10, m < 60 ? Math.floor(m) : Math.floor(m / 5) * 5);

function endurance(sport: EnduranceSport, kind: Kind, level: Level, aim: Aim, lately?: Lately): { name: string; about: string; minutes: number; steps: Step[] } {
  const l = level === "beginner" ? 0 : level === "intermediate" ? 1 : 2;
  const noun = NOUN[sport];
  if (sport === "swimming") return swim(kind, l, aim, lately);
  const min = (n: number) => Math.round((n * LONGER[sport]) / 5) * 5;
  const usual = min([40, 60, 85][l]!), room = lately ? lately.minutes * GROWTH : usual;
  const longMin = tidy(aim === "further" && lately ? Math.min(room, Math.max(usual, LONGEST_MIN * LONGER[sport])) : Math.min(usual, room));
  const warm = 10, cool = 5;
  const around = (about: string, name: string, main: Step, minutes: number) => ({ name, about, minutes: Math.round((warm + minutes + cool) / 5) * 5, steps: [{ amount: `${warm} min`, text: "Warm up, easy" }, main, { amount: `${cool} min`, text: "Cool down, easy" }] });
  switch (kind) {
    case "runWalk":
      return around("Short runs with walking in between, so you can keep going", "Run and walk", { amount: "8 ×", text: "1 min run, then 2 min walk" }, 24);
    case "easy": {
      // Never past the long one.
      const m = Math.min(min([25, 35, 45][l]!), longMin);
      return { name: `Easy ${noun}`, about: "Builds your base without wearing you out", minutes: m, steps: [{ amount: `${m} min`, text: TALK }] };
    }
    case "long": {
      const m = longMin;
      return { name: `Long ${noun}`, about: "The longest of the week, at an easy pace", minutes: m, steps: [{ amount: `${m} min`, text: `${TALK}, all the way` }] };
    }
    case "steady": {
      const m = min([15, 20, 30][l]!);
      return around("A pace you could hold for about an hour", `Steady ${noun}`, { amount: `${m} min`, text: "Steady, a few words at a time" }, m);
    }
    case "intervals": {
      const [n, fast, easy] = ([[6, 1, 2], [8, 2, 2], [5, 4, 2]] as const)[l]!;
      return around("Short and fast, with easy minutes in between", "Intervals", { amount: `${n} ×`, text: `${fast} min fast, then ${easy} min easy` }, n * (fast + easy));
    }
  }
}
function swim(kind: Kind, l: number, aim: Aim, lately?: Lately) {
  const steps = (main: Step) => [{ amount: "100 m", text: "Warm up, easy" }, main, { amount: "50 m", text: "Cool down, any stroke" }];
  const pick = <T>(...of: [T, T, T]) => of[l]!;
  const usual = pick(450, 1350, 2550), room = lately?.meters ? lately.meters * GROWTH : usual;
  if (kind === "long" && lately?.meters && (aim === "further" || room < usual)) {
    const meters = Math.min(room, LONGEST_SWIM_M) - 150;
    const piece = meters < 1000 ? 50 : 100, times = Math.max(2, Math.floor(meters / piece));
    return { name: "Long swim", about: "Goes on from your longest lately, at an easy pace", minutes: Math.max(10, Math.round(((times * piece + 150) / 1000) * pick(30, 24, 20) + times * 0.33)), steps: steps({ amount: `${times} × ${piece} m`, text: "Easy, rest 20 s between" }) };
  }
  if (kind === "long") return { name: "Long swim", about: "Longer pieces at an easy pace", minutes: pick(30, 45, 60), steps: steps({ amount: pick("6 × 50 m", "3 × 400 m", "3 × 800 m"), text: "Easy, rest 30 s between" }) };
  if (kind === "intervals") return { name: "Intervals", about: "Short and fast, with rest at the wall", minutes: pick(25, 35, 45), steps: steps({ amount: pick("8 × 25 m", "10 × 50 m", "12 × 100 m"), text: "Fast, rest 30 s between" }) };
  if (kind === "steady") return { name: "Steady swim", about: "An even pace you can keep to the end", minutes: pick(25, 35, 45), steps: steps({ amount: pick("4 × 50 m", "4 × 200 m", "5 × 300 m"), text: "Steady, rest 20 s between" }) };
  return { name: "Easy swim", about: "Relaxed lengths, think of your technique", minutes: pick(20, 30, 40), steps: steps({ amount: pick("8 × 25 m", "8 × 50 m", "10 × 100 m"), text: "Easy, rest 20 s between" }) };
}

export interface WeekInput {
  profile: TrainingProfile;
  place: Place;
  /** All of them, for the sessions done somewhere else. */
  places?: readonly Place[];
  bySlug: ReadonlyMap<string, Exercise>;
  /** Best estimated one-rep max by exercise id. */
  bests: ReadonlyMap<string, number>;
  /** What the long sessions go on from, by sport. Without it they follow the level. */
  lately?: ReadonlyMap<Sport, Lately>;
  /** 0–11, for sports with a season. */
  month: number;
  /** What is trained for this week. */
  goal?: { goal: RaceGoal; week: GoalWeek } | null;
  /** Where in a block, or on the way to a meet, the heavy sets are. */
  lift?: { week: LiftWeek; meet: Meet | null } | null;
}

/** What comes first now: the goal's sport on the way to it, else the month's, else the usual one. */
export function sportsNow(profile: { sports: Sport[]; mainByMonth?: Sport[] }, month: number, goal?: WeekInput["goal"]): Sport[] {
  const { sports } = profile;
  const first = goal && goal.week.phase !== "wait" ? goal.goal.sport : (profile.mainByMonth?.[month] ?? sports[0]!);
  return goal || sports.includes(first) ? [first, ...sports.filter((s) => s !== first)] : [...sports];
}

export function buildWeek({ profile: answers, place, places = [], bySlug, bests, lately, month, goal: aimed = null, lift = null }: WeekInput): TrainingWeek {
  const profile = { ...answers, sports: sportsNow(answers, month, aimed) };
  const phase = aimed?.week.phase;
  const part = profile.sports.includes("skiing") ? partOf(seasonOf(profile), month) : null;
  // A day less to recover when skiing is what matters most.
  const raceDay = phase === "race" ? daysBetween(aimed!.week.monday, aimed!.goal.date) : null;
  const rested = phase === "after" || (!phase && part === "recovery" && profile.sports[0] === "skiing");
  const total = rested ? Math.max(2, profile.days - 1) : profile.days;
  // Nothing but the day and a few short ones before it, that week.
  const shares: Map<Sport, number> = raceDay === null ? shareDays(profile.sports, total) : new Map([[aimed!.goal.sport, 1 + Math.min(total >= 5 ? 3 : 2, Math.floor(raceDay / 1.6))]]);
  const order = mix(shares);
  if (aimed && order.at(-1) !== aimed.goal.sport) {
    // The long one last, on the weekend.
    order.splice(order.lastIndexOf(aimed.goal.sport), 1);
    order.push(aimed.goal.sport);
  }
  const days = raceDay === null ? (WEEKDAYS[order.length] ?? WEEKDAYS[6]!) : [...([[], [2], [5, 2], [5, 3, 1]][order.length - 1]!).map((d) => Math.max(0, raceDay - d)), raceDay];
  let noBack = false;
  const placeAt = (key: string) => (profile.elsewhere?.[key] ? placeOr([...places, place], profile.elsewhere[key]) : place);
  /** The exercise picked by hand for a row, else the suggested one. */
  const picked = (key: string, slug: string) => bySlug.get(profile.swaps?.[key] ?? slug) ?? bySlug.get(slug);
  if (lift?.meet && lift.week.phase === "meet") return { sessions: meetWeek(lift.meet, lift.week), leftOut: [], part, noBack: false };
  const ready = new Map([...shares].map(([sport, n]) => [sport, sessionsOf(sport, n)]));
  const seen = new Map<Sport, number>();
  const sessions = order.map((sport, i): Session => {
    const at = seen.get(sport) ?? 0;
    seen.set(sport, at + 1);
    return { ...ready.get(sport)![at]!, weekday: days[i]! };
  });
  return { sessions, leftOut: profile.sports.filter((s) => !shares.has(s)), part, noBack };

  /** Two light days and the meet: the last session is usually three to six days before. */
  function meetWeek(meet: Meet, week: LiftWeek): Session[] {
    const day = daysBetween(week.monday, meet.date);
    const bench = meet.lifts === "bench";
    const light = (name: string, weekday: number, ...lifts: [Pick, sets: number, share: number][]): Session => {
      const entries = lifts.flatMap(([[slug], sets, share]): PlannedExercise[] => {
        const exercise = bySlug.get(slug), best = exercise && bests.get(exercise.id);
        const set: TargetSet = { setType: "normal", reps: 2, repsMax: null, weightKg: best ? loadable(best * share, null) : null, durationSeconds: null, distanceM: null };
        return exercise ? [{ exercise, rest: 150, note: null, list: Array.from({ length: sets }, () => ({ ...set })) }] : [];
      });
      return { key: ["strength", "meet", weekday].join("/"), sport: "strength", weekday, name, minutes: minutesFor(entries), plan: { kind: "routine", entries, place } };
    };
    return [
      ...(day >= 5 ? [bench ? light("Light bench", day - 5, [BENCH, 3, 0.75]) : light("Light deadlift and bench", day - 5, [DEADLIFT, 2, 0.7], [BENCH, 3, 0.75])] : []),
      ...(day >= 3 ? [bench ? light("Last light bench", day - 3, [BENCH, 2, 0.7]) : light("Light squat and bench", day - 3, [SQUAT, 3, 0.75], [BENCH, 2, 0.7])] : []),
      { key: `strength/meet/${meet.id}`, sport: "strength", name: meet.name.trim() || "The meet", weekday: day, minutes: null, race: true, plan: { kind: "meet", meet } },
    ];
  }

  function sessionsOf(sport: Sport, n: number): Omit<Session, "weekday">[] {
    const level = profile.levels[sport] ?? "beginner";
    const keyed = (list: Omit<Session, "weekday" | "key" | "sport">[], variant: string) => list.map((s, i) => ({ ...s, sport, key: [sport, variant, n, i].join("/") }));
    if (aimed && sport === aimed.goal.sport) return towards(sport as EnduranceSport, n, level);
    if (sport === "skiing") return skiing(n, level, part!);
    if (isEndurance(sport)) {
      const aim = profile.aim ?? "start";
      return keyed(kinds(aim, sport, level, n).map((k) => {
        const { name, about, minutes, steps } = endurance(sport, k, level, aim, lately?.get(sport));
        return { name, minutes, plan: { kind: "activity", activity: activitiesOf(sport)[0]!, about, steps } };
      }), aim);
    }
    if (sport === "yoga") return keyed(Array.from({ length: n }, (_, i) => yoga(profile.yogaAim ?? "mobility", i, level)), profile.yogaAim ?? "mobility");
    if (sport === "crossfit") {
      // Every day is a whole class around the day's WOD, with another lift and skill each time.
      return keyed(Array.from({ length: n }, (_, i) => ({ name: CLASS_NAME, minutes: null, plan: { kind: "wod" as const, index: i } })), "wod");
    }
    if (sport === "calisthenics") {
      const plans = calisthenics(level);
      return keyed(Array.from({ length: n }, (_, i) => fromPlan(plans[i % plans.length]!, level, [sport, level, n, i].join("/"))), level);
    }
    return keyed(strength(profile.focus ?? "general", n, level), profile.focus ?? "general");
  }

  /** The sessions on the way to the goal. */
  function towards(sport: EnduranceSport, n: number, level: Level): Omit<Session, "weekday">[] {
    const { goal, week } = aimed!;
    const ways = activitiesOf(sport);
    const offSnow = sport === "skiing" && part !== "season" && week.phase !== "race";
    const activity = goal.sport === "swimming" && week.phase === "race" ? ways[1]! : offSnow ? ways[1]! : ways[0]!;
    // Someone who only skis still needs to be strong for it.
    const gym = sport === "skiing" && n >= 4 && !profile.sports.includes("strength") && (week.phase === "build" || week.phase === "close");
    const list = goalSessions(goal, week, level, gym ? n - 1 : n).map((s): Omit<Session, "weekday" | "key" | "sport"> => ({ name: offSnow ? s.name.replace(/ ski$/, " roller ski") : s.name, minutes: s.minutes, race: s.race, plan: { kind: "activity", activity, about: s.about, steps: s.steps } }));
    if (gym) list.splice(1, 0, { ...fromPlan(SKI_STRENGTH, level), as: "strength" });
    return list.map((s, i) => ({ ...s, sport, key: [sport, "goal", week.phase, n, i].join("/") }));
  }

  /** On snow in the season, else roller skis and SkiErg, with running and strength for skiing beside them. */
  function skiing(n: number, level: Level, part: YearPart): Omit<Session, "weekday">[] {
    const aim = profile.aim ?? "start";
    const [snow, roller, erg] = activitiesOf("skiing") as [Activity, Activity, Activity];
    const go = (k: Kind, activity: Activity, sport: EnduranceSport = "skiing") => {
      const { name, about, minutes, steps } = endurance(sport, k, level, aim, lately?.get(sport));
      const title = activity === erg ? (k === "intervals" ? "SkiErg intervals" : "Steady SkiErg") : activity !== roller ? name : k === "intervals" ? "Roller ski intervals" : name.replace(/ ski$/, " roller ski");
      return { name: title, minutes, plan: { kind: "activity" as const, activity, about, steps }, ...(sport === "running" ? { as: "running" as const } : {}) };
    };
    const gym = (short: boolean) => ({ ...fromPlan(short ? SKI_STRENGTH_SHORT : SKI_STRENGTH, level), as: "strength" as const });
    // Those who lift or run already get that from their other days.
    const lifts = profile.sports.includes("strength") ? 0 : part === "base" ? (n >= 4 ? 2 : n >= 2 ? 1 : 0) : part === "pre" ? (n >= 5 ? 2 : n >= 3 ? 1 : 0) : n >= 3 ? 1 : 0;
    const runs = profile.sports.includes("running") ? 0 : part === "base" ? (n >= 3 ? 1 : 0) : part === "recovery" ? 1 : 0;
    const left = Math.max(0, n - lifts - runs);
    const list = kinds(part === "recovery" ? "start" : aim, "skiing", level, left).map((k, i) =>
      part === "season" ? go(k, snow) : part === "pre" && i === 0 && left > 1 ? go(k === "easy" ? "steady" : k, erg) : go(k, roller));
    const run = Array.from({ length: Math.min(runs, n) }, () => go("easy", activitiesOf("running")[0]!, "running"));
    const strong = Array.from({ length: lifts }, (_, i) => gym(part === "season" || part === "recovery" || i > 0));
    // The long one last, the gym between the others.
    const long = list.length > 1 ? [list.pop()!] : [];
    const between = [...strong.slice(0, 1), ...run, ...strong.slice(1)];
    const out: Omit<Session, "weekday" | "key" | "sport">[] = [];
    for (let i = 0; i < Math.max(list.length, between.length); i++) out.push(...[list[i], between[i]].filter((x) => x !== undefined));
    return [...out, ...long].map((s, i) => ({ ...s, sport: "skiing" as const, key: ["skiing", part, aim, n, i].join("/") }));
  }

  function strength(focus: Focus, n: number, level: Level) {
    const goal = goalOf(focus);
    const keyOf = (i: number) => ["strength", focus, n, i].join("/");
    const program = buildProgram({ goal, days: Math.max(2, n) as ProgramDays }, (i) => placeAt(keyOf(i)));
    const lifts: Plan[] | null = focus === "powerlifting" ? PL_WEEKS[n - 1]! : focus === "olympic" ? olympic(n, level) : null;
    const rack = (at: Place) => at.gear.includes("barbell") && at.gear.includes("rack") && at.gear.includes("bench");
    noBack = program.noBack;
    return program.days.slice(0, n).map((day, i) => {
      const key = keyOf(i);
      if (lifts && rack(day.place)) return fromPlan(lifts[i]!, level, key);
      const entries = day.exercises.flatMap((x, row): PlannedExercise[] => {
        const swap = { key: [key, day.place.id, row].join("/"), options: x.options, move: x.move };
        const exercise = picked(swap.key, x.slug);
        return exercise ? [{ exercise, swap, ...withMore(doseFor(goal, x.role, exercise, bests.get(exercise.id), day.place), x.more) }] : [];
      });
      return routine(day.name, lighter(entries, level), day.place);
    });
  }

  /** With a `key`, the session can be done somewhere else and have exercises swapped. */
  function fromPlan(plan: Plan, level: Level, key?: string) {
    const at = key ? placeAt(key) : place;
    const used = new Set<string>();
    const entries = plan.slots.flatMap(({ of, dose, heavy }, row): PlannedExercise[] => {
      const options = of.filter(([s, ...needs]) => bySlug.has(s) && needs.every((g) => at.gear.includes(g as Gear))).map(([s]) => s);
      const slug = options.find((s) => !used.has(s));
      if (!slug) return [];
      used.add(slug);
      const swap = key ? { key: [key, at.id, row].join("/"), options } : undefined;
      const exercise = swap ? picked(swap.key, slug)! : bySlug.get(slug)!;
      if (heavy) return [{ exercise, swap, note: null, rest: heavyRest(level), list: heavySets(lift ? heavyOf(lift.week, level) : heavyFor(HEAVY_FOR[level], level)) }];
      return [{ exercise, swap, ...setsFor(dose, exercise, bests.get(exercise.id), at, "exact") }];
    });
    return routine(plan.name, lighter(entries, level), at);
  }

  function yoga(aim: YogaAim, i: number, level: Level) {
    const flow = YOGA[aim][i % YOGA[aim].length]!;
    const hold = level === "beginner" ? 45 : level === "intermediate" ? 60 : 90;
    const entries = flow.poses
      .filter((p) => level !== "beginner" || !YOGA_HARD.has(p))
      .flatMap((p): PlannedExercise[] => {
        const exercise = bySlug.get(`Yoga_${p}`);
        const set: TargetSet = { setType: "normal", reps: null, repsMax: null, weightKg: null, durationSeconds: p === "Corpse_Pose" ? 180 : hold, distanceM: null };
        return exercise ? [{ exercise, rest: 0, note: null, list: Array.from({ length: YOGA_SIDES.has(p) ? 2 : 1 }, () => ({ ...set })) }] : [];
      });
    const seconds = entries.reduce((n, e) => n + e.list.reduce((m, s) => m + s.durationSeconds! + 15, 0), 0);
    return { name: flow.name, minutes: Math.max(5, Math.round(seconds / 300) * 5), plan: { kind: "routine" as const, entries, place: NO_EQUIPMENT } };
  }

  function routine(name: string, all: PlannedExercise[], at: Place) {
    // Strength keeps what it has built close to the day, with fewer sets.
    const entries = lift && isLight(lift.week) ? all.map((e) => ({ ...e, list: isHeavyPlan(e.list) ? e.list : e.list.slice(-2) })) : phase === "ease" || phase === "after" ? all.map((e) => ({ ...e, list: isHeavyPlan(e.list) ? e.list.filter((s) => s.share == null || s.setType === "warmup") : e.list.slice(-2) })) : all;
    return { name, minutes: minutesFor(entries), plan: { kind: "routine" as const, entries, place: at } };
  }
}

const withMore = <T extends { list: TargetSet[] }>(dose: T, more = 0): T => ({ ...dose, list: [...dose.list, ...Array.from({ length: more }, () => ({ ...dose.list.at(-1)! }))] });

/** A beginner gets a set less of everything that has more than two. */
const lighter = (entries: PlannedExercise[], level: Level): PlannedExercise[] => (level === "beginner" ? entries.map((e) => ({ ...e, list: e.list.length > 2 && !isHeavyPlan(e.list) ? e.list.slice(1) : e.list })) : entries);

/** "Barbell Squat, Romanian Deadlift, …", "10 min easy…" or what a WOD is: what the session is about, in one line. */
export function sessionLine(s: Session): string {
  if (s.plan.kind === "routine") return s.plan.entries.map((e) => e.exercise.name.replace(/ \(.*\)$/, "")).join(", ");
  if (s.plan.kind === "activity") return s.plan.about;
  if (s.plan.kind === "meet") return s.plan.meet.lifts === "bench" ? "Three attempts in the bench press" : "Three attempts in each lift";
  return "Warm-up, skill, strength, the WOD of the day and a cool-down";
}
