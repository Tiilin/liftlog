import type { YogaStep } from "@liftlog/shared";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { isCalm, animationFor, type Box, type Drawn } from "./moves";
import { duration } from "./animations";
import { boundsOf, render } from "./picture";

/** The same mat and the same distance for every pose, so that only the body changes. */
const STAGE = { w: 250, h: 252, top: -240 };
const NONE = { primaryMuscles: [], secondaryMuscles: [] };
const TAIL = 1500;

/** The pose with the session's own times and breath: into it once, and then it stays. `from` is where in the loop it starts. */
function guided(step: YogaStep, breathe: (ms: number) => number): { move: Drawn; from: number; box: Box; mirrored: boolean } | null {
  const m = animationFor({ slug: step.slug });
  if (!m) return null;
  const all = (step.into + step.hold) * 1000, moves = step.breath || step.play, b = boundsOf(m);
  // Still for a moment while it is said, and then slowly into it.
  const wait = moves ? 0 : Math.min(2500, step.into * 250), move = moves ? all * 0.78 : Math.min(step.into * 1000 - wait, 9000);
  // Four phases: in, stay, back, and the start position.
  const phases: [string, number][] = step.play ? [["", 1000], ["", 1000], ["", move], ["", all + TAIL]] : [["", move], ["", all - wait - move + TAIL], ["", 1000], ["", Math.max(1000, wait)]];
  const drawn = { ...m, phases } as Drawn, one = duration(drawn);
  const start = step.play === "back" ? 2000 : step.play === "stand" ? 2000 + move + 10 : wait ? one - wait : 0;
  // Poses that can be drawn on both sides do so every other loop. The rest is turned around.
  const both = isCalm(m) && !!m.alternate, from = start + (both && !step.other === !!wait ? one : 0);
  drawn.breathe = (ms) => breathe((((ms - start) % one) + one) % one);
  return { move: drawn, from, box: { x: b.x + b.w / 2 - STAGE.w / 2, y: STAGE.top, w: STAGE.w, h: STAGE.h }, mirrored: !both && !!step.other };
}

/** `now` gives the time in the step whenever a picture is drawn; `breathe` the breath then, -1 (out) to 1 (in). */
export function YogaFigure({ step, at, now, breathe, paused, className = "" }: { step: YogaStep; /** Changes with every step. */ at: number; now: () => number; breathe: (ms: number) => number; paused: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const old = useRef<HTMLCanvasElement>(null);
  const g = useMemo(() => guided(step, breathe), [step, breathe]);
  const time = useRef(now);
  useEffect(() => { time.current = now; });

  // The last picture of the pose before fades out over the new one.
  const mirroredBefore = useRef(false);
  useLayoutEffect(() => {
    const c = canvas.current!, o = old.current!;
    if (!c.width) return;
    o.width = c.width; o.height = c.height;
    o.getContext("2d")!.drawImage(c, 0, 0);
    o.style.transform = mirroredBefore.current ? "scaleX(-1)" : "";
    mirroredBefore.current = !!g?.mirrored;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { o.style.opacity = "0"; return; }
    o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: step.breath ? 900 : 1600, easing: "ease-in-out", fill: "forwards" });
  }, [at, g, step]);

  useLayoutEffect(() => {
    if (!g) return;
    const c = canvas.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = () => {
      const dots = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dots), h = Math.round(c.clientHeight * dots);
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const ms = Math.min(time.current(), (step.into + step.hold) * 1000);
      render(c, g.move, g.from + (calm && !step.play ? Math.max(ms, (step.into || step.hold) * 1000 - 100) : ms), g.box, NONE);
    };
    draw();
    const size = new ResizeObserver(draw);
    size.observe(c);
    if (paused) return () => size.disconnect();
    // Slow movements: 30 pictures a second are plenty, and spare the battery in a long session.
    let last = 0;
    let id = requestAnimationFrame(function next(t) {
      id = requestAnimationFrame(next);
      if (t - last < 30) return;
      last = t;
      draw();
    });
    return () => { cancelAnimationFrame(id); size.disconnect(); };
  }, [g, step, paused]);

  return (
    <div className={`relative ${className}`}>
      <canvas ref={canvas} role="img" aria-label={step.name} className="absolute inset-0 h-full w-full" style={g?.mirrored ? { transform: "scaleX(-1)" } : undefined} />
      <canvas ref={old} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity: 0 }} />
    </div>
  );
}
