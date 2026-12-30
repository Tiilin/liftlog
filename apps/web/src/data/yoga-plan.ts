import { yogaSeconds, type Exercise, type Level, type Yoga, type YogaFocus, type YogaStep, type YogaStyle } from "@liftlog/shared";

/**
 * Puts together a guided yoga session (issue #264) for a style, a length and a focus. The order follows how a
 * class usually goes: settle in, get warm, stand, sit, rest. Which poses is our own choice.
 */

export const YOGA_MINUTES = [10, 20, 30, 45] as const;
export type YogaMinutes = (typeof YOGA_MINUTES)[number];

export const STYLE_TEXT: Record<YogaStyle, { label: string; about: string }> = {
  flow: { label: "Flow", about: "You move with the breath, with sun salutations and standing poses. Gets you warm." },
  hatha: { label: "Hatha", about: "One pose at a time, held for about a minute, with time to get it right." },
  yin: { label: "Yin", about: "Long, quiet stretches on the floor, a few minutes each. Relax the muscles and let go." },
  rest: { label: "Rest", about: "A few easy poses with pillows and blankets. Nothing to work at." },
};
export const FOCUS_TEXT: Record<YogaFocus, string> = { whole: "Whole body", hips: "Hips and legs", back: "Back and shoulders", strength: "Strength and balance" };
/** Yin has no strength in it, and rest is for the whole body. */
export const focusesOf = (style: YogaStyle): readonly YogaFocus[] => (style === "rest" ? ["whole"] : style === "yin" ? ["whole", "hips", "back"] : ["whole", "hips", "back", "strength"]);
/** Quiet screens for quiet styles. */
export const isCalmStyle = (s: YogaStyle) => s === "yin" || s === "rest";

/** What the guide says on the way in, and halfway through a long hold. Written after how the poses are drawn. */
interface Guide { say: string; stay?: string; /** One side at a time. */ sides?: true; /** From which level it is used. */ from?: Exclude<Level, "beginner"> }
export const GUIDE: Record<string, Guide> = {
  Childs_Pose: { say: "Kneel, and sit back on your heels. Reach your arms forward, and let your forehead rest.", stay: "Breathe into your back." },
  Cat_Pose: { say: "Hands and knees. Round your back." },
  Cow_Pose: { say: "Open your chest and look ahead." },
  Downward_Facing_Dog: { say: "Hands and feet on the floor, hips up and back. Bend your knees as much as you like.", stay: "Press the floor away." },
  Plank_Pose: { say: "Hands under your shoulders, and one long line. Put your knees down if you want it easier.", stay: "Keep breathing, slowly." },
  Upward_Facing_Dog: { say: "From your stomach, press up and open your chest. Let your shoulders drop.", stay: "Lift through your chest." },
  Chair_Pose: { say: "Feet together. Sit back, as if on a chair, and lift your arms.", stay: "Feel the weight in your heels." },
  Warrior_I: { say: "Take a long step. Bend your front knee, and lift your arms.", stay: "Press the back foot down.", sides: true },
  Warrior_II: { say: "Feet wide apart. Bend your front knee, open your arms, and look over your front hand.", stay: "Let your shoulders drop.", sides: true },
  Reverse_Warrior: { say: "Keep your legs as they are. Slide one hand down your back leg, and reach the other one up.", stay: "Keep your front knee bent.", sides: true },
  Extended_Side_Angle_Pose: { say: "Keep your legs as they are. Lean over your front leg, and reach your top arm past your ear.", stay: "Make one long line, from foot to hand.", sides: true, from: "intermediate" },
  Triangle_Pose: { say: "Straighten your legs. Reach forward, then down along your front leg, and lift the other arm.", stay: "Open your chest.", sides: true },
  Pyramid_Pose: { say: "Take a short step. Keep your legs straight, and fold over the front one.", stay: "Soften the front knee if it pulls.", sides: true },
  Warrior_III: { say: "Stand on one leg. Tip forward, and let the other leg float up behind you.", stay: "Rest your eyes on one spot on the floor.", sides: true, from: "intermediate" },
  Half_Moon_Pose: { say: "Lean over one leg, with a hand towards the floor. Lift the other leg, and the other arm.", stay: "Rest your eyes on one spot.", sides: true, from: "advanced" },
  Tree_Pose: { say: "Stand on one leg. Rest the other foot on your calf or thigh, but not on your knee. Lift your arms.", stay: "Rest your eyes on one spot ahead.", sides: true },
  Eagle_Pose: { say: "Cross one leg over the other, and wrap your arms around each other.", stay: "Sit a little deeper.", sides: true, from: "intermediate" },
  Garland_Pose: { say: "Place your feet wide. Sink into a deep squat, and bring your palms together.", stay: "Let your elbows press your knees out." },
  Low_Lunge: { say: "Take a long step, and rest your back knee on the mat. Sink forward, and lift your arms.", stay: "Let your hips get heavy.", sides: true },
  Crescent_Moon_Pose: { say: "Stand tall, with your hands together overhead. Lean slowly to one side.", stay: "Both feet stay heavy.", sides: true },
  Standing_Forward_Bend: { say: "Fold from your hips, with soft knees, and let your head hang.", stay: "Let your neck go." },
  Forward_Bend_with_Shoulder_Opener: { say: "Clasp your hands behind your back. Fold forward, and let your arms fall over.", stay: "Soft knees, and a long neck.", from: "intermediate" },
  Dolphin_Pose: { say: "Rest your forearms on the floor. Lift your hips up and back.", stay: "Push the floor away.", from: "intermediate" },
  Side_Plank_Pose: { say: "With one hand on the floor, turn to the side and lift your hips. Reach your top arm up.", stay: "Keep your hips high.", sides: true, from: "intermediate" },
  Crow_Pose: { say: "Squat, with your hands on the floor and your knees on your upper arms. Lean forward until your feet get light.", stay: "Look ahead, not down.", from: "advanced" },
  Half_Boat_Pose: { say: "Sit down, lean back a little, and lift your feet. Keep your knees bent.", stay: "Keep your back long." },
  Boat_Pose: { say: "Sit down, lean back a little, and lift your legs.", stay: "Bend your knees if your back rounds.", from: "intermediate" },
  Bow_Pose: { say: "Lie on your stomach. Take hold of your ankles, and lift.", stay: "Kick your feet back.", from: "intermediate" },
  Camel_Pose: { say: "Kneel tall. Open your chest, and reach back for your heels.", stay: "Push your hips forward.", from: "intermediate" },
  Sphinx_Pose: { say: "Lie on your stomach, with your elbows under your shoulders. Lift your chest.", stay: "Let your legs and lower back relax." },
  Butterfly_Pose: { say: "Sit with the soles of your feet together, and let your knees fall open.", stay: "Let your knees get heavy." },
  Half_Lord_of_the_Fishes_Pose: { say: "Sit down, and place one foot over the other leg. Turn towards the raised knee.", stay: "Grow taller, then turn a little more.", sides: true },
  Seated_Wide_Angle_Forward_Bend: { say: "Sit with your legs wide apart, and slowly walk your hands forward.", stay: "Only as far as it feels good.", from: "intermediate" },
  Seated_Forward_Bend: { say: "Sit with your legs straight in front of you. Fold forward, and rest your hands where they reach.", stay: "Let your head get heavy." },
  Pigeon_Pose: { say: "Lie on your back. Rest one ankle on the other knee, hold behind that thigh, and draw it in.", stay: "Let your shoulders rest on the floor.", sides: true },
  Plow_Pose: { say: "Lie on your back. Slowly roll your legs over your head, and keep your head still.", stay: "Hands support your back.", from: "advanced" },
  Corpse_Pose: { say: "Lie on your back, with your arms by your sides. There is nothing left to do.", stay: "Let the floor hold you." },
};
/** Moves of a sun salutation: said in one breath. The Mountain is how the forward bend starts. */
const MOVE: Record<string, string> = {
  "Standing_Forward_Bend/stand": "Stand tall, and breathe in.",
  "Standing_Forward_Bend": "Breathe out, and fold forward.",
  "Low_Lunge": "Breathe in, and step one foot back.",
  "Plank_Pose": "Breathe out, and step back to plank.",
  "Upward_Facing_Dog": "Lower down. Breathe in, and lift your chest.",
  "Downward_Facing_Dog": "Breathe out, hips up and back.",
  "Low_Lunge/step": "Breathe in, and step one foot forward.",
  "Standing_Forward_Bend/back": "Breathe in, and rise all the way up.",
  "Cow_Pose": "Breathe in, and open your chest.",
  "Cat_Pose": "Breathe out, and round your back.",
};
const bare = (slug: string) => slug.replace(/^Yoga_/, "");
/** The pose without its Sanskrit name, which a phone reads badly. */
export const poseName = (s: Pick<YogaStep, "name" | "play">) => (s.play ? "Mountain Pose" : s.name.replace(/ \(.*\)$/, ""));

/** What to say and show for a step, given the one before it. */
export function lineFor(s: YogaStep, before?: YogaStep): string {
  const p = bare(s.slug);
  if (s.breath || s.play) return MOVE[`${p}/${s.play ?? (before && bare(before.slug) === "Downward_Facing_Dog" ? "step" : "")}`] ?? MOVE[p] ?? "";
  if (before?.breath && MOVE[p] && p === "Downward_Facing_Dog") return "Breathe out, hips up and back. Stay here, and breathe.";
  if (s.other && before?.slug === s.slug) return "And now, slowly, the other side.";
  return GUIDE[p]?.say ?? "";
}
/** What the voice says for a step: the pose by name first, unless the line says it all. */
export function spokenFor(s: YogaStep, before?: YogaStep): string {
  const line = lineFor(s, before);
  return s.breath || (s.other && before?.slug === s.slug) || (before?.breath && bare(s.slug) === "Downward_Facing_Dog") ? line : `${poseName(s)}. ${line}`;
}
export const READY = { calm: "Make yourself comfortable. We will begin in a moment.", active: "Find your mat, and take a slow breath. We will begin in a moment." };
export const DONE = "That's it. Take your time getting up. Well done.";
export const SAMPLE = "Take a slow breath in. And let it go.";
export const stayLine = (s: YogaStep): string => GUIDE[bare(s.slug)]?.stay ?? "Stay with your breath.";

/* ---- What goes in ---- */

type Ranked = readonly [pose: string, rank: number];
/** The order poses are done in, whatever the session is about. */
const STANDING = ["Plank_Pose", "Side_Plank_Pose", "Dolphin_Pose", "Low_Lunge", "Chair_Pose", "Crescent_Moon_Pose", "Forward_Bend_with_Shoulder_Opener", "Warrior_I", "Warrior_II", "Reverse_Warrior", "Extended_Side_Angle_Pose", "Triangle_Pose", "Pyramid_Pose", "Half_Moon_Pose", "Warrior_III", "Eagle_Pose", "Tree_Pose", "Garland_Pose", "Crow_Pose"];
const FLOOR = ["Half_Boat_Pose", "Boat_Pose", "Sphinx_Pose", "Bow_Pose", "Camel_Pose", "Childs_Pose", "Butterfly_Pose", "Seated_Wide_Angle_Forward_Bend", "Half_Lord_of_the_Fishes_Pose", "Seated_Forward_Bend", "Pigeon_Pose"];
const YIN = ["Childs_Pose", "Low_Lunge", "Sphinx_Pose", "Butterfly_Pose", "Half_Lord_of_the_Fishes_Pose", "Seated_Wide_Angle_Forward_Bend", "Seated_Forward_Bend", "Pigeon_Pose"];
/** Which come first when there isn't time for all of them: the first group, then the second, and so on. The others come last. */
const ACTIVE_FIRST: Record<YogaFocus, readonly string[]> = {
  whole: ["Warrior_II Triangle_Pose Seated_Forward_Bend", "Warrior_I Tree_Pose Sphinx_Pose Half_Lord_of_the_Fishes_Pose", "Chair_Pose Reverse_Warrior Extended_Side_Angle_Pose Butterfly_Pose Pigeon_Pose", "Pyramid_Pose Garland_Pose Half_Boat_Pose Childs_Pose"],
  hips: ["Low_Lunge Pyramid_Pose Garland_Pose Butterfly_Pose Pigeon_Pose", "Warrior_II Triangle_Pose Seated_Forward_Bend", "Seated_Wide_Angle_Forward_Bend", "Reverse_Warrior Half_Lord_of_the_Fishes_Pose Crescent_Moon_Pose"],
  back: ["Crescent_Moon_Pose Forward_Bend_with_Shoulder_Opener Sphinx_Pose Half_Lord_of_the_Fishes_Pose", "Warrior_I Childs_Pose Seated_Forward_Bend", "Eagle_Pose Triangle_Pose Camel_Pose", "Reverse_Warrior Dolphin_Pose"],
  strength: ["Plank_Pose Chair_Pose Warrior_II Seated_Forward_Bend", "Side_Plank_Pose Warrior_III Tree_Pose Half_Boat_Pose Childs_Pose", "Warrior_I Extended_Side_Angle_Pose Boat_Pose", "Half_Moon_Pose Crow_Pose Dolphin_Pose Bow_Pose Reverse_Warrior"],
};
const YIN_FIRST: Record<YogaFocus, readonly string[]> = {
  whole: ["Sphinx_Pose Butterfly_Pose", "Childs_Pose Seated_Forward_Bend", "Half_Lord_of_the_Fishes_Pose Pigeon_Pose", "Low_Lunge"],
  hips: ["Butterfly_Pose Pigeon_Pose", "Low_Lunge", "Seated_Wide_Angle_Forward_Bend Seated_Forward_Bend"],
  back: ["Childs_Pose Sphinx_Pose", "Half_Lord_of_the_Fishes_Pose Seated_Forward_Bend"],
  strength: [],
};
const LAST = 7;
const ranked = (order: readonly string[], first: readonly string[]): Ranked[] => order.map((p): Ranked => { const i = first.findIndex((g) => g.split(" ").includes(p)); return [p, i < 0 ? LAST : i + 1]; });
const REST: readonly Ranked[] = [["Childs_Pose", 1], ["Sphinx_Pose", 4], ["Butterfly_Pose", 2], ["Seated_Forward_Bend", 3]];

const RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };
/** Seconds in a pose, and to get into it. */
const HOLD: Record<YogaStyle, Record<Level, number>> = {
  flow: { beginner: 20, intermediate: 25, advanced: 30 },
  hatha: { beginner: 40, intermediate: 50, advanced: 60 },
  yin: { beginner: 120, intermediate: 180, advanced: 240 },
  rest: { beginner: 240, intermediate: 300, advanced: 300 },
};
const INTO: Record<YogaStyle, number> = { flow: 12, hatha: 16, yin: 22, rest: 26 };
/** Time to hear what to do, and to do it slowly. */
const into = (pose: string, style: YogaStyle) => Math.max(INTO[style], Math.ceil((GUIDE[pose]?.say.split(" ").length ?? 0) * 0.6) + 8);
/** The next move is said first, with everything still. Then comes the time to do it, with a slow breath. */
export const LISTEN = 4;
/** A move with the breath, and a little pause before the next. */
const BREATH: Record<Level, number> = { beginner: 8, intermediate: 7, advanced: 6 };
/** How much longer poses get to fill the time: by three quarters at most. */
const LONGER = 0.75;
/** No more poses go in once holding the ones there are this much longer fills the time. Leaves some for another mix, also in the longest session. */
const SPARE: Record<YogaMinutes, number> = { 10: 0.4, 20: 0.4, 30: 0.5, 45: 0.72 };
/** Starts in the legs of another pose, so it only comes with that one. */
const AFTER: Record<string, string> = { Reverse_Warrior: "Warrior_II", Extended_Side_Angle_Pose: "Warrior_II" };
/** Lying still at the end, by the length of the session: at least this much, and at most twice as much. */
const FINAL: Record<YogaMinutes, number> = { 10: 60, 20: 120, 30: 180, 45: 240 };
/** How a session begins, by the mix. */
const OPENERS = ["Childs_Pose", "Butterfly_Pose", "Sphinx_Pose"] as const;
const SALUTES: Partial<Record<YogaStyle, Record<YogaMinutes, number>>> = { flow: { 10: 1, 20: 1, 30: 2, 45: 3 }, hatha: { 10: 0, 20: 1, 30: 1, 45: 2 } };

export interface YogaInput { style: YogaStyle; focus: YogaFocus; minutes: YogaMinutes; level: Level; mix: number; bySlug: ReadonlyMap<string, Exercise> }

export function yogaPlan({ style, focus: wanted, minutes, level, mix, bySlug }: YogaInput): Yoga {
  const focus = focusesOf(style).includes(wanted) ? wanted : "whole";
  const make = (pose: string, block: string, more: Partial<YogaStep> = {}): YogaStep[] => {
    const e = bySlug.get(`Yoga_${pose}`);
    return e ? [{ exerciseId: e.id, slug: e.slug, name: e.name, block, into: into(pose, style), hold: HOLD[style][level], ...more }] : [];
  };
  const breath = (pose: string, block: string, half: "in" | "out", more: Partial<YogaStep> = {}) => make(pose, block, { into: LISTEN, hold: BREATH[level], breath: half, ...more });
  const held = (pose: string, block: string, more: Partial<YogaStep> = {}) => (GUIDE[pose]?.sides ? [...make(pose, block, more), ...make(pose, block, { into: Math.min(INTO[style], 12), ...more, other: true })] : make(pose, block, more));

  const salute = (other: boolean): YogaStep[] => {
    const block = "Sun salutations", side = { other };
    return [
      ...breath("Standing_Forward_Bend", block, "in", { play: "stand" }), ...breath("Standing_Forward_Bend", block, "out"),
      ...breath("Low_Lunge", block, "in", side), ...breath("Plank_Pose", block, "out"), ...breath("Upward_Facing_Dog", block, "in"),
      ...make("Downward_Facing_Dog", block, { into: LISTEN + 8, hold: 15 }),
      ...breath("Low_Lunge", block, "in", side), ...breath("Standing_Forward_Bend", block, "out"), ...breath("Standing_Forward_Bend", block, "in", { play: "back" }),
    ];
  };
  const calm = isCalmStyle(style);
  const opener = calm ? "" : OPENERS[mix % OPENERS.length]!;
  const opening = calm ? [] : [
    ...make(opener, "Settle in", { into: 14, hold: minutes === 10 ? 20 : 40 }),
    ...Array.from({ length: minutes === 10 ? 2 : 4 }, (_, i) => { const more = i ? { into: 0 } : {}; return [...breath("Cow_Pose", "Settle in", "in", more), ...breath("Cat_Pose", "Settle in", "out", more)]; }).flat(),
  ];
  const rounds = (n: number) => Array.from({ length: n }, () => [...salute(false), ...salute(true)]).flat();
  let before = [...opening, ...rounds(SALUTES[style]?.[minutes] ?? 0)];
  const fits = ([pose]: Ranked) => bySlug.has(`Yoga_${pose}`) && RANK[GUIDE[pose]?.from ?? "beginner"] <= RANK[level];
  const turn = <T,>(list: readonly T[], at: number) => (list.length ? [...list.slice(at % list.length), ...list.slice(0, at % list.length)] : []);
  // On the floor the order is free, so another mix has another one. Standing poses build on each other.
  const floor = (list: readonly Ranked[]) => turn(list, mix * 3);
  const arc: (readonly Ranked[])[] = calm ? [[], floor(style === "rest" ? REST : ranked(YIN, YIN_FIRST[focus]))] : [ranked(STANDING, ACTIVE_FIRST[focus]), floor(ranked(FLOOR, ACTIVE_FIRST[focus]))];
  const blocks = ["Standing", "On the floor"] as const;

  const body = (chosen: ReadonlySet<string>): YogaStep[] => arc.flatMap((list, i) => {
    const poses = list.filter(([p]) => chosen.has(`${i}/${p}`)).map(([p]) => p);
    if (style !== "flow" || i === 1) return poses.flatMap((p) => held(p, blocks[i]!));
    // In a flow, poses that go on from each other are done on one side first, and then all of them on the other.
    const out: YogaStep[] = [];
    for (let at = 0; at < poses.length; ) {
      const run: string[] = [];
      while (at < poses.length && GUIDE[poses[at]!]?.sides && run.length < 4) run.push(poses[at++]!);
      if (!run.length) { out.push(...held(poses[at++]!, blocks[0])); continue; }
      out.push(...run.flatMap((p) => make(p, blocks[0])));
      if (run.length > 1) out.push(...make("Downward_Facing_Dog", blocks[0], { into: 10, hold: 15 }));
      out.push(...run.flatMap((p) => make(p, blocks[0], { other: true })));
    }
    return out;
  });
  const rest = (seconds: number) => make("Corpse_Pose", "Rest", { into: 16, hold: seconds });
  const target = minutes * 60, final = style === "rest" ? Math.max(FINAL[minutes], 180) : FINAL[minutes];
  let room = target - yogaSeconds({ steps: [...before, ...rest(final)] });

  const heldIn = (all: readonly YogaStep[]) => all.reduce((n, s) => n + s.hold, 0);
  /** Poses in this order, until those that are in can be held a little longer to fill the time. */
  const choose = (queue: readonly string[]) => {
    const chosen = new Set<string>();
    for (const key of queue) {
      const now = body(chosen), after = AFTER[key.slice(2)];
      if (room - yogaSeconds({ steps: now }) <= SPARE[minutes] * heldIn(now)) break;
      if (after && !chosen.has(`0/${after}`)) continue;
      chosen.add(key);
      if (yogaSeconds({ steps: body(chosen) }) > room) chosen.delete(key);
    }
    return chosen;
  };
  // The most important ones first.
  const pools = arc.map((list, i) => list.filter((x) => fits(x) && x[0] !== opener).map(([p, rank]) => ({ key: `${i}/${p}`, rank })).sort((a, b) => a.rank - b.rank));
  const byRank = (all: typeof pools) => all.flat().sort((a, b) => a.rank - b.rank).map((x) => x.key);
  let chosen = choose(byRank(pools));
  if (mix) {
    // Another mix goes on from where the one before stopped, among the standing poses and on the floor alike.
    const count = pools.map((p) => p.filter((x) => chosen.has(x.key)).length);
    const turned = pools.map((p, i) => {
      const n = Math.max(1, count[i]!), about = p.filter((x) => x.rank < LAST), others = p.filter((x) => x.rank === LAST);
      if (focus === "whole") return turn(p, mix * n);
      if (about.length >= n * 1.6) return [...turn(about, mix * n), ...others];
      // Few poses are about this: two of them for each other one.
      const a = turn(about, mix * Math.ceil((n * 2) / 3)), o = turn(others, (mix - 1) * Math.ceil(n / 3));
      return Array.from({ length: Math.max(Math.ceil(a.length / 2), o.length) }, (_, k) => [...a.slice(2 * k, 2 * k + 2), ...o.slice(k, k + 1)]).flat();
    });
    const share = (i: number, k: number) => (k + 0.5) / Math.max(0.5, count[i]!);
    chosen = choose(turned.flatMap((p, i) => p.map((x, k) => ({ key: x.key, at: share(i, k) }))).sort((a, b) => a.at - b.at).map((x) => x.key));
  }
  let steps = body(chosen);
  // Every pose is in and there is time left: more sun salutations.
  const round = rounds(1), seconds = yogaSeconds({ steps: round });
  while (!calm && room - yogaSeconds({ steps }) > seconds + LONGER * heldIn(steps)) {
    before = [...before, ...round];
    room -= seconds;
  }
  // What is left over makes the poses longer, and what is left after that goes to lying still.
  const holding = heldIn(steps), over = room - yogaSeconds({ steps });
  const longer = holding ? Math.min(1 + LONGER, 1 + Math.max(0, over) / holding) : 1;
  steps = steps.map((s) => ({ ...s, hold: Math.floor((s.hold * longer) / 5) * 5 }));
  const all = [...before, ...steps];
  const last = rest(1)[0];
  if (last) all.push({ ...last, hold: Math.max(final, target - yogaSeconds({ steps: all }) - last.into) });
  return { style, focus, minutes, level, mix, steps: all };
}

/* ---- For the lists ---- */

export interface Outline { block: string; seconds: number; poses: { slug: string; name: string; exerciseId: string; seconds: number; sides: boolean; times: number }[] }
/** The session in short: its blocks, and each pose in them once. */
export function outlineOf(y: Pick<Yoga, "steps">): Outline[] {
  const out: Outline[] = [];
  for (const s of y.steps) {
    let b = out.at(-1);
    if (b?.block !== s.block) out.push((b = { block: s.block, seconds: 0, poses: [] }));
    b!.seconds += s.into + s.hold;
    const known = b!.poses.find((p) => p.slug === s.slug);
    if (known) { known.times++; if (s.other) known.sides = true; }
    else b!.poses.push({ slug: s.slug, name: poseName({ name: s.name }), exerciseId: s.exerciseId, seconds: s.hold, sides: !!s.other, times: 1 });
  }
  return out;
}
/** The poses it is about, without the way in and the rest at the end. */
export const mainPoses = (y: Pick<Yoga, "steps">): string[] => [...new Set(y.steps.filter((s) => s.block === "Standing" || s.block === "On the floor").map((s) => poseName({ name: s.name })))];
export const poseCount = (y: Pick<Yoga, "steps">) => new Set(y.steps.map((s) => s.slug)).size;
/** "Hatha · Hips and legs · 14 poses" */
export const yogaLine = (y: Yoga): string => [STYLE_TEXT[y.style].label, ...(y.style === "rest" ? [] : [FOCUS_TEXT[y.focus]]), `${poseCount(y)} poses`].join(" · ");
