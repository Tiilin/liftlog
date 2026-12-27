import { dayNumber, type Wod, type WodMove } from "@liftlog/shared";
import { KNOWN_WODS } from "./wods";

/**
 * The WOD suggested today: every third day a well-known one, else one put together here. Worked out
 * from the date alone, so it needs no server, works offline and is the same for everyone.
 */

type Group = "legs" | "push" | "pull" | "core" | "cardio";
/** `amount` is for one AMRAP round. `loads` are the two suggested weights, heavier first. */
type PoolMove = { group: Group; slug: string; name: string; amount: number; unit?: "m"; loads?: readonly [number, number] };

const POOL: readonly PoolMove[] = [
  { group: "legs", slug: "Bodyweight_Squat", name: "Air squats", amount: 15 },
  { group: "legs", slug: "Bodyweight_Walking_Lunge", name: "Walking lunges", amount: 12 },
  { group: "legs", slug: "Front_Box_Jump", name: "Box jumps", amount: 10 },
  { group: "legs", slug: "Barbell_Thruster", name: "Thrusters", amount: 8, loads: [42.5, 30] },
  { group: "legs", slug: "Wall_Ball", name: "Wall balls", amount: 12, loads: [9, 6] },
  { group: "legs", slug: "Goblet_Squat", name: "Goblet squats", amount: 10, loads: [24, 16] },
  { group: "push", slug: "Pushups", name: "Push-ups", amount: 10 },
  { group: "push", slug: "Push_Press", name: "Push presses", amount: 8, loads: [42.5, 30] },
  { group: "push", slug: "Handstand_Push-Ups", name: "Handstand push-ups", amount: 5 },
  { group: "pull", slug: "Pullups", name: "Pull-ups", amount: 6 },
  { group: "pull", slug: "Two-Arm_Kettlebell_Swings", name: "Kettlebell swings", amount: 12, loads: [24, 16] },
  { group: "pull", slug: "Barbell_Deadlift", name: "Deadlifts", amount: 8, loads: [80, 55] },
  { group: "pull", slug: "Power_Clean", name: "Power cleans", amount: 6, loads: [50, 35] },
  { group: "pull", slug: "Dumbbell_Snatch", name: "Dumbbell snatches", amount: 10, loads: [22.5, 15] },
  { group: "core", slug: "Sit-Up", name: "Sit-ups", amount: 15 },
  { group: "core", slug: "Calisthenics_Toes_to_Bar", name: "Toes-to-bar", amount: 8 },
  { group: "cardio", slug: "Burpees", name: "Burpees", amount: 8 },
  { group: "cardio", slug: "Double-Unders", name: "Double-unders", amount: 30 },
  { group: "cardio", slug: "Running_Outdoor", name: "Run", amount: 200, unit: "m" },
  { group: "cardio", slug: "Rowing_Stationary", name: "Row", amount: 200, unit: "m" },
];
const FIRST = ["Cold", "Steel", "Long", "Early", "Wild", "Salt", "Stone", "Night", "Red", "North", "Quick"];
const LAST = ["Harbour", "Engine", "Ladder", "Storm", "Bridge", "Anchor", "Summit", "Tide", "Forge", "Road"];

/** The suggested weights of a move in a WOD made here. */
export const dailyLoads = (slug: string | null): readonly number[] => POOL.find((m) => m.slug === slug)?.loads ?? [];

/** The same numbers for the same text, 0 to 1. */
function random(text: string) {
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PREFIX = "daily-";
export const isDaily = (id: string) => id.startsWith(PREFIX);

/** The suggestion for a day (YYYY-MM-DD). `other` counts the taps on "Another one". */
export function dailyWod(day: string, other = 0): Wod {
  const n = dayNumber(day);
  // Steps of 5 through 13 well-known ones: all of them before one comes back.
  if ((n + other) % 3 === 0) return KNOWN_WODS[(((n + other) / 3) * 5) % KNOWN_WODS.length]!;
  return madeWod(`${PREFIX}${day}-${other}`, n * 7 + other);
}

/** One made here, again, from its id; for opening it from a link or the history. */
export function dailyById(id: string): Wod | undefined {
  const [, day, other] = id.match(/^daily-(\d{4}-\d{2}-\d{2})-(\d+)$/) ?? [];
  return day && Number.isFinite(dayNumber(day)) ? madeWod(id, dayNumber(day) * 7 + Number(other)) : undefined;
}

function madeWod(id: string, seq: number): Wod {
  const rnd = random(id);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
  const kind = pick(["amrap", "amrap", "rounds", "rounds", "scheme", "emom"] as const);
  const size = kind === "scheme" ? 2 : 3;

  // One move per part of the body, and at most one that needs weights, so the floor isn't full of gear.
  const groups: Group[] = ["legs", "push", "pull", "core", "cardio"];
  const chosen: PoolMove[] = [];
  while (chosen.length < size) {
    const group = pick(groups);
    groups.splice(groups.indexOf(group), 1);
    const loaded = chosen.some((m) => m.loads);
    chosen.push(pick(POOL.filter((m) => m.group === group && !(loaded && m.loads) && !(kind === "scheme" && m.unit))));
  }

  /** 20 or more in fives: nobody writes 23 sit-ups on the whiteboard. */
  const tidy = (n: number) => (n >= 20 ? Math.round(n / 5) * 5 : Math.round(n));
  const times = kind === "rounds" ? 1.5 : 1;
  const moves = chosen.map((m): WodMove => ({
    slug: m.slug, name: m.name, unit: m.unit ?? "reps", kg: m.loads?.[0] ?? null,
    amount: kind === "scheme" ? null : m.unit ? m.amount * (kind === "rounds" ? 2 : 1) : tidy(m.amount * times),
  }));
  const base = { id, name: `${FIRST[seq % FIRST.length]} ${LAST[seq % LAST.length]}`, moves, minutes: null, rounds: 1, scheme: null, alternate: false };
  if (kind === "amrap") return { ...base, format: "amrap", minutes: pick([10, 12, 15, 18, 20]) };
  if (kind === "emom") return { ...base, format: "emom", minutes: pick([12, 15, 18]), alternate: true };
  if (kind === "rounds") return { ...base, format: "time", rounds: pick([3, 4, 5]) };
  const scheme = pick([[21, 15, 9], [15, 12, 9, 6], [30, 20, 10], [10, 8, 6, 4, 2]]);
  return { ...base, format: "time", scheme, rounds: scheme.length };
}
