import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Drawn, hardest, loop } from "./moves";
import { boundsOf, type Muscles, render } from "./picture";

/** Dots per point and how often it is drawn. A phone that can't keep up gets fewer pictures a second, never a blurry one. */
const pace = { dots: 3, slow: 0, every: 1 };

/** Makes the canvas as sharp as the screen. False while it has no size. */
function fit(c: HTMLCanvasElement): boolean {
  const dots = Math.min(pace.dots, devicePixelRatio || 1), w = Math.round(c.clientWidth * dots), h = Math.round(c.clientHeight * dots);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return w > 0 && h > 0;
}

/** Draws again when the theme or the size changes. */
function redrawOn(c: HTMLCanvasElement, draw: () => void) {
  const theme = new MutationObserver(draw), size = new ResizeObserver(draw);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  size.observe(c);
  return () => { theme.disconnect(); size.disconnect(); };
}

/** Loops one exercise with play/pause. Starts paused, in the hardest position, when the phone asks for less motion. */
export function ExerciseAnimation({ move: m, name, primaryMuscles, secondaryMuscles }: { move: Drawn; name: string } & Muscles) {
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const time = useRef(playing ? 0 : hardest(m));
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const box = useMemo(() => boundsOf(m), [m]);

  useLayoutEffect(() => {
    const c = canvas.current!;
    const show = () => {
      if (!fit(c)) return;
      const phase = render(c, m, time.current, box, { primaryMuscles, secondaryMuscles });
      if (label.current && label.current.textContent !== phase) label.current.textContent = phase;
    };
    show();
    const stop = redrawOn(c, show);
    if (!playing) return stop;
    let last = 0, count = 0, visible = true;
    const watcher = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; });
    watcher.observe(c);
    let id = requestAnimationFrame(function step(now) {
      const passed = last ? Math.min(now - last, 60) : 0;
      last = now;
      id = requestAnimationFrame(step);
      if (!visible) return;
      pace.slow = passed > 26 ? pace.slow + 1 : Math.max(0, pace.slow - 0.5);
      if (pace.slow > 12) { pace.slow = 0; if (pace.dots > 2) pace.dots = 2; else pace.every = 2; }
      time.current = (time.current + passed) % loop(m);
      if (count++ % pace.every === 0) show();
    });
    return () => { cancelAnimationFrame(id); watcher.disconnect(); stop(); };
  }, [m, playing, box, primaryMuscles, secondaryMuscles]);

  return (
    <div className="relative mt-4 h-72 overflow-hidden rounded-2xl bg-surface">
      <canvas ref={canvas} role="img" aria-label={`${name} demonstration`} className="block h-full w-full" />
      <span ref={label} className="absolute left-3 top-3 rounded-full bg-surface-2/85 px-3 py-1 text-xs font-semibold text-muted" />
      <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause animation" : "Play animation"} className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center text-muted">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
    </div>
  );
}

/** The hardest position as a still picture, for lists. */
export function AnimationThumb({ move: m, className = "", primaryMuscles, secondaryMuscles }: { move: Drawn; className?: string } & Muscles) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!, at = hardest(m), box = boundsOf(m, 5, [at]);
    // Runs once by itself as soon as the picture has a size.
    return redrawOn(c, () => { if (fit(c)) render(c, m, at, box, { primaryMuscles, secondaryMuscles }); });
  }, [m, primaryMuscles, secondaryMuscles]);
  return (
    <div data-testid="exercise-thumb" className={`shrink-0 overflow-hidden rounded-xl bg-surface-2 ${className}`}>
      <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
    </div>
  );
}
