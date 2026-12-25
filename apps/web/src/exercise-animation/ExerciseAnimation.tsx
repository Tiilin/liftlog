import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { type Animation, bodyAt, duration, hardest, LOW_RINGS, moment, type Prop, WALL_BEHIND } from "./animations";
import type { Pose } from "./poses";
import { draw, type Shape } from "./skin";

interface Muscles { primaryMuscles: string[]; secondaryMuscles: string[] }
interface Box { x: number; y: number; w: number; h: number }

const FLOOR_PROPS: Prop[] = ["floor", "wall", "wall-behind", "bench", "step", "low-rings"];

function bounds(a: Animation, poses: Pose[], thumb: boolean): Box {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const pose of poses)
    for (const p of draw(pose).reach) {
      x1 = Math.min(x1, p.x); x2 = Math.max(x2, p.x); y1 = Math.min(y1, p.y); y2 = Math.max(y2, p.y);
    }
  if (FLOOR_PROPS.includes(a.prop)) y2 = 3;
  if (a.prop === "wall") x2 = Math.max(x2, 29);
  if (a.prop === "wall-behind") x1 = WALL_BEHIND - 1.5;
  if (a.prop === "rings") y1 = Math.min(y1, -40);
  if (a.seat && !thumb) { x1 = Math.min(x1, a.seat.x); x2 = Math.max(x2, a.seat.x + a.seat.w); }
  const pad = thumb ? 2 : 6;
  return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + 2 * pad, h: y2 - y1 + 2 * pad };
}

/** Drawn behind the figure; `grip` parts are drawn at the hands (0,0). */
function Equipment({ prop, seat, box, id }: Pick<Animation, "prop" | "seat"> & { box: Box; id: string }) {
  const bottom = box.y + box.h;
  const line = "stroke-surface-2";
  const floor = <path d={`M${box.x} 1.5H${box.x + box.w}`} className="stroke-border" strokeWidth="3" />;
  const low = prop === "step" ? 1.5 : bottom + 5;
  const step = seat && <path d={`M${seat.x} ${low}V${seat.y + 3}q0-3 3-3h${seat.w - 6}q3 0 3 3V${low}z`} className="fill-border" />;
  switch (prop) {
    case "bar":
    case "low-bar":
      return <><path d={`M0 0V${bottom + 5}`} className={line} strokeWidth="4" />{step}</>;
    case "parallel-bars":
      return <path d={`M-34 2V${bottom + 5}M34 2V${bottom + 5}`} className={line} strokeWidth="4" />;
    case "rings":
    case "low-rings": {
      const held = prop === "low-rings";
      return <>{held && floor}<path d={`M0 ${(held ? -LOW_RINGS : 0) - RING}V${box.y - 5}`} className={line} strokeWidth="3" /></>;
    }
    case "floor":
      return floor;
    case "wall":
    case "wall-behind":
      return <>{floor}<path d={`M${prop === "wall" ? 27.5 : WALL_BEHIND} 1.5V${box.y - 5}`} className="stroke-border" strokeWidth="3" /></>;
    case "step":
      return <>{step}{floor}</>;
    case "bench":
      return (
        <>
          {floor}
          <path d={`M${seat!.x + 15} ${seat!.y + 6}V0M${seat!.x + seat!.w - 17} ${seat!.y + 6}V0`} className="stroke-border" strokeWidth="5" />
          <rect x={seat!.x} y={seat!.y} width={seat!.w} height="7" rx="3" fill={`url(#${id}iron)`} />
        </>
      );
  }
}

/** Height of a ring; the hands hold the bottom of it. */
const RING = 21;

function Grip({ prop, id }: { prop: Prop; id: string }) {
  if (prop === "bar" || prop === "low-bar") return <circle r="3.4" cy="1" fill={`url(#${id}iron)`} />;
  if (prop === "parallel-bars") return <rect x="-40" y="0" width="80" height="4.4" rx="2.2" fill={`url(#${id}iron)`} />;
  if (prop === "rings" || prop === "low-rings") return <circle r={RING / 2} cy={(prop === "low-rings" ? -LOW_RINGS : 0) + 1 - RING / 2} fill="none" stroke={`url(#${id}iron)`} strokeWidth="3" />;
  return null;
}

function Gradients({ id }: { id: string }) {
  const g = (name: string, vertical = false) => (
    <linearGradient id={id + name} x1="0" y1="0" x2={vertical ? 0 : 1} y2={vertical ? 1 : 0}>
      <stop offset="0" style={{ stopColor: `var(--fig-${name}-a)` }} />
      <stop offset=".5" style={{ stopColor: `var(--fig-${name})` }} />
      <stop offset="1" style={{ stopColor: `var(--fig-${name}-b)` }} />
    </linearGradient>
  );
  return <defs>{g("main")}{g("also")}{g("iron", true)}</defs>;
}

const FILL: Partial<Record<Shape["look"], string>> = { far: "var(--fig-far)", body: "var(--fig-body)", shade: "var(--fig-shade)", light: "var(--fig-light)" };

/** The figure in one pose. `register` collects the elements a running animation moves. */
function Figure({ animation: a, muscles, shapes, effort, box, className, label, register }: {
  animation: Animation; muscles: Muscles; shapes: Shape[]; effort: number; box: Box; className: string; label?: string;
  register?: (parts: (SVGGElement | null)[]) => void;
}) {
  const id = useId().replace(/\W/g, "");
  const refs = useRef<(SVGGElement | null)[]>([]);
  useEffect(() => register?.(refs.current), [register]);
  const role = (m: string) => (muscles.primaryMuscles.includes(m) ? "main" : muscles.secondaryMuscles.includes(m) ? "also" : null);
  const paths = ({ look, d, muscle }: Shape): ReactNode => {
    if (look === "edge") return <path d={d} fill="none" style={{ stroke: "var(--fig-edge)" }} strokeWidth="0.55" strokeLinecap="round" />;
    if (look !== "muscle") return <path d={d} style={{ fill: FILL[look] }} />;
    const r = role(muscle!);
    return (
      <>
        <path d={d} style={{ fill: "var(--fig-idle)" }} />
        {r && <path d={d} fill={`url(#${id}${r})`} style={{ opacity: "var(--effort)" }} />}
      </>
    );
  };
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={className} style={{ ["--effort" as string]: effort }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <Gradients id={id} />
      <Equipment prop={a.prop} seat={a.seat} box={box} id={id} />
      {shapes.map((s, i) =>
        s.look === "behind-hands" ? <Grip key={i} prop={a.prop} id={id} /> : <g key={i} ref={(el) => { refs.current[i] = el; }} transform={s.at}>{paths(s)}</g>,
      )}
    </svg>
  );
}

const effortAt = (a: Animation, k: number) => (a.rest ?? 0.15) + (1 - (a.rest ?? 0.15)) * k;

/** Loops one exercise with play/pause. Starts paused, in the hardest position, when the phone asks for less motion. */
export function ExerciseAnimation({ animation: a, name, ...muscles }: { animation: Animation; name: string } & Muscles) {
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const parts = useRef<(SVGGElement | null)[]>([]);
  const register = useRef((els: (SVGGElement | null)[]) => { parts.current = els; }).current;
  const label = useRef<HTMLSpanElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const [startAt] = useState(() => (playing ? 0 : a.phases[0]![1] + 1));
  const time = useRef(startAt);
  const first = moment(a, startAt);
  const box = useMemo(() => bounds(a, Array.from({ length: 40 }, (_, i) => a.pose(bodyAt(a, (i / 40) * duration(a)))), false), [a]);

  useEffect(() => {
    if (!playing) return;
    let last = 0;
    let visible = true;
    const watcher = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; });
    watcher.observe(frameBox.current!);
    let frame = requestAnimationFrame(function step(now) {
      const passed = last ? Math.min(now - last, 60) : 0;
      last = now;
      frame = requestAnimationFrame(step);
      if (!visible) return;
      time.current = (time.current + passed) % duration(a);
      const { phase, k } = moment(a, time.current);
      draw(a.pose(bodyAt(a, time.current))).shapes.forEach((shape, i) => {
        const el = parts.current[i];
        if (!el) return;
        if (shape.at) el.setAttribute("transform", shape.at);
        else for (const path of el.children) path.setAttribute("d", shape.d);
      });
      parts.current.find(Boolean)?.ownerSVGElement?.style.setProperty("--effort", effortAt(a, k).toFixed(3));
      if (label.current && label.current.textContent !== phase) label.current.textContent = phase;
    });
    return () => { cancelAnimationFrame(frame); watcher.disconnect(); };
  }, [a, playing]);

  // The running frame loop owns the transforms, so the first render must stay the same.
  const figure = useMemo(
    () => <Figure animation={a} muscles={muscles} shapes={draw(playing ? a.pose(bodyAt(a, startAt)) : hardest(a)).shapes} effort={effortAt(a, first.k)} box={box} register={register} label={`${name} demonstration`} className="h-full w-full" />,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [a, box],
  );
  return (
    <div ref={frameBox} className="relative mt-4 h-72 overflow-hidden rounded-2xl bg-surface">
      {figure}
      <span ref={label} className="absolute left-3 top-3 rounded-full bg-surface-2/85 px-3 py-1 text-xs font-semibold text-muted">{first.phase}</span>
      <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause animation" : "Play animation"} className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center text-muted">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
    </div>
  );
}

/** The hardest position as a still picture, for lists. */
export function AnimationThumb({ animation: a, className = "", ...muscles }: { animation: Animation; className?: string } & Muscles) {
  const box = useMemo(() => bounds(a, [hardest(a)], true), [a]);
  return (
    <div data-testid="exercise-thumb" className={`shrink-0 overflow-hidden rounded-xl bg-surface-2 ${className}`}>
      <Figure animation={a} muscles={muscles} shapes={draw(hardest(a)).shapes} effort={1} box={box} className="h-full w-full" />
    </div>
  );
}
