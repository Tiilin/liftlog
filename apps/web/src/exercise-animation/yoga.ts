/** The yoga poses of the library: a slim, dressed figure on a mat, that moves with the breath. */
import type { Animation } from "./animations";
import type { Move } from "./moves";
import { lerp, pike, type Point, reach, through, toes } from "./poses";
import { fromSide, SIDE } from "./side";
import { STRETCH_SIDE } from "./stretch";
import { sideAt, type SidePose, YOGA_SIDE } from "./yoga-side";

const TOE: Point = { x: -124, y: 0 };
/** From plank the hips float up and back; the heels sink last. */
const DOWNWARD_DOG: Animation = { slug: "Yoga_Downward_Facing_Dog", prop: "floor", phases: [["Breathe out", 3400], ["Breathe out", 1500], ["Breathe in", 3400], ["Breathe in", 900]], rest: 0.35,
  pose(b) {
    const foot = lerp(68, 9, b.feet), toe = toes(foot), [x, y] = through(b.k, [[0, 8, -63.4], [0.5, -19, -60.5], [1, -40, -48]]) as [number, number], at = { x, y: y + 0.5 * b.breath * b.k };
    return { ...pike(at, { x: TOE.x - toe.x, y: TOE.y - toe.y }, foot), curl: 5 * (1 - b.k) - 3 * b.k + 2.2 * b.breath, head: lerp(-6, 9, b.head), shrug: lerp(-1, 2, b.k), arm: reach({ x: -at.x, y: -4 - at.y }, -1, { wrist: true, flare: 60 }), hand: "flat" };
  } };

const onMat = (p: SidePose): Move => ({ slug: p.slug, phases: p.phases, prop: "floor", view: SIDE, seen: "side", rest: 0.25, yoga: p.armUnder ? { armUnder: true } : {}, ...(p.wall === undefined ? {} : { scene: { rods: [], boxes: [], wall: p.wall } }), pose: (b) => sideAt(p, b) });
export const YOGA_MOVES: Move[] = [{ ...fromSide(DOWNWARD_DOG), yoga: { box: { x: -158, y: -126, w: 212, h: 136 } } }, ...[...YOGA_SIDE, ...STRETCH_SIDE].map(onMat)];
