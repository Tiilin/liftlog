/** The app's own shapes: rings a little uneven, like in a tree. Small enough for icons, timers and loading. */
const wobble = (a: number) => 1 + 0.03 * Math.sin(2 * a + 0.6) + 0.022 * Math.sin(3 * a + 2.1) + 0.008 * Math.sin(5 * a + 1);
/** Part of a ring in a 100 x 100 picture, from and to in turns, clockwise from the top. */
function ring(r: number, from = 0, to = 1) {
  const steps = Math.max(2, Math.round(60 * (to - from)));
  return `M${Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * Math.PI * 2 - Math.PI / 2;
    const d = r * wobble(a);
    return `${(50 + d * Math.cos(a)).toFixed(1)} ${(50 + d * Math.sin(a)).toFixed(1)}`;
  }).join("L")}`;
}
const CUT = [[38, 7.5], [27.5, 7], [18, 6], [9, 5.5]] as const;
/** The crack that makes the rings a C, wider the closer to the middle. */
const crack = (r: number) => 0.045 + 0.55 / r;

/** The logo: rings with a crack, a C. Shades of the text colour. `growing` draws the rings one after the other, over and over. */
export function RingMark({ className, growing = false }: { className?: string; growing?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" className={className}>
      {CUT.map(([r, w], i) => <path key={r} d={ring(r, 0.25 + crack(r), 1.25 - crack(r))} strokeWidth={w} strokeOpacity={1 - i * 0.17} pathLength={1} className={growing ? "ring-growing" : undefined} style={growing ? { animationDelay: `${(3 - i) * 0.18}s` } : undefined} />)}
    </svg>
  );
}

/** Time or progress as a ring that grows round older ones. `part` is 0 to 1. */
export function GrowingRing({ part, className }: { part: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" className={className}>
      {[10, 20, 30].map((r) => <path key={r} d={`${ring(r)}Z`} strokeWidth="4" className="ring-old" />)}
      <path d={`${ring(43)}Z`} strokeWidth="9" className="ring-track" />
      {part > 0 && <path d={ring(43, 0, Math.min(1, part))} strokeWidth="9" strokeLinecap="round" className="ring-new" />}
    </svg>
  );
}

/** The weekly goal as a ring in as many parts as there are workouts in it. */
export function GoalRing({ done, goal, className }: { done: number; goal: number; className?: string }) {
  const gap = goal > 1 ? 0.035 + 0.02 * (7 / goal) : 0;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" className={className}>
      <circle cx="50" cy="50" r="9" className="ring-heart" />
      {Array.from({ length: goal }, (_, i) => <path key={i} d={ring(38, i / goal + gap / 2 + 0.02, (i + 1) / goal - gap / 2 - 0.02 + (goal === 1 ? 0.04 : 0))} strokeWidth="16" strokeLinecap="round" className={i < done ? "ring-new" : "ring-track"} />)}
    </svg>
  );
}

/** Something is done: a check in the middle of a whole slice. */
export function RingCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" className={className}>
      {([[47, "ring-bark"], [42.5, "ring-new-fill"], [37.5, "wood-light"], [31, "wood-running"], [28.5, "wood-light"], [21.5, "wood-heavy"]] as const).map(([r, c]) => <path key={r} d={`${ring(r)}Z`} className={c} />)}
      <path d="M40.5 50.5l7 7L60.5 43" stroke="#fff8ec" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
