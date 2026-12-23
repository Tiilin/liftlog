import { BODY_PARTS, type BodyPart } from "@liftlog/shared";
import { useEffect, useRef, useState } from "react";
import type { BodyPartStats } from "../data/profile-stats";
import { ChevronDown } from "../icons";
import { titleCase } from "../library/filter";

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const fmtChange = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "±0");

/** Radar chart of working sets per body part and the same numbers as a list. Tapping a body part in either opens it in the list. */
export function MuscleDistribution({ stats, period }: { stats: BodyPartStats; period: string }) {
  const [open, setOpen] = useState<BodyPart | null>(null);
  const { current, previous } = stats;
  const toggle = (part: BodyPart) => setOpen(open === part ? null : part);
  const before = `the ${period} before`;
  const top = Math.max(...BODY_PARTS.map((p) => current[p].total));

  if (top === 0) {
    return (
      <section aria-label="Muscle distribution" className="rounded-2xl bg-surface p-4">
        <h2 className="mb-1 text-lg font-semibold">Muscle distribution</h2>
        <p className="py-4 text-center text-muted">No sets to show in this period.</p>
      </section>
    );
  }

  return (
    <>
      <section aria-label="Muscle distribution" className="rounded-2xl bg-surface p-4">
        <h2 className="text-lg font-semibold">Muscle distribution</h2>
        <p className="text-sm text-muted">{previous ? `Compared with ${before}. Tap a group for details.` : "Tap a group for details."}</p>
        <Radar stats={stats} open={open} onToggle={toggle} />
        <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="w-4 border-t-[3px] border-accent" />
            Last {period}
          </span>
          {previous && (
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-muted" />
              {before[0]!.toUpperCase() + before.slice(1)}
            </span>
          )}
        </div>
      </section>

      <section aria-label="Sets per muscle group" className="rounded-2xl bg-surface p-4">
        <h2 className="text-lg font-semibold">Sets per muscle group</h2>
        <p className="text-sm text-muted">Working sets. A secondary muscle counts as half a set.</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-4 rounded-full bg-accent" />
            Primary muscle
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-4 rounded-full bg-accent/40" />
            Secondary muscle
          </span>
        </div>
        <ul className="mt-1 divide-y divide-border">
          {[...BODY_PARTS]
            .sort((a, b) => current[b].total - current[a].total)
            .map((part) => {
              const { primary, secondary, total, muscles, exercises } = current[part];
              return (
                <li key={part}>
                  <button
                    onClick={() => toggle(part)}
                    aria-expanded={open === part}
                    className="grid min-h-12 w-full grid-cols-[5rem_1fr_2.75rem_2.5rem_1rem] items-center gap-2 text-left text-sm"
                  >
                    <span>{titleCase(part)}</span>
                    <span aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">
                      <span className="bg-accent" style={{ width: `${(primary / top) * 100}%` }} />
                      <span className="bg-accent/40" style={{ width: `${(secondary / top) * 100}%` }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums">{fmt(total)}</span>
                    <span className="text-right tabular-nums text-muted">{previous && fmtChange(total - previous[part].total)}</span>
                    <span className={`text-muted ${open === part ? "rotate-180" : ""}`}>
                      <ChevronDown />
                    </span>
                  </button>
                  {open === part && (
                    <div className="flex flex-col gap-3 pb-4 text-sm">
                      {total === 0 && <p className="text-muted">No sets in this period.</p>}
                      {muscles.length > 1 && (
                        <Breakdown title="Muscles (one set can train several)" rows={muscles.map((m) => [titleCase(m.muscle), m.sets])} />
                      )}
                      {total > 0 && <Breakdown title="Most sets from" rows={exercises.slice(0, 4).map((e) => [e.name, e.sets])} />}
                    </div>
                  )}
                </li>
              );
            })}
        </ul>
      </section>
    </>
  );
}

function Breakdown({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div>
      <h3 className="mb-1 text-muted">{title}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
        {rows.map(([name, sets]) => (
          <div key={name} className="contents">
            <dt>{name}</dt>
            <dd className="text-right tabular-nums">{fmt(sets)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const H = 320;
/** Room for the labels beside and above the chart. */
const LABEL_X = 50;
const LABEL_Y = 28;

function Radar({ stats: { current, previous }, open, onToggle }: { stats: BodyPartStats; open: BodyPart | null; onToggle: (part: BodyPart) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = BODY_PARTS.length;
  const totals = [...BODY_PARTS.map((p) => current[p].total), ...BODY_PARTS.map((p) => previous?.[p].total ?? 0)];
  const max = Math.max(...totals);
  const shown = useEased(totals.map((t) => t / max));

  const cx = width / 2;
  const cy = H / 2;
  const r = Math.max(60, Math.min(112, width / 2 - 72));
  const at = (i: number, dx: number, dy = dx): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * dx, cy + Math.sin(a) * dy];
  };
  const polygon = (values: number[]) => values.map((v, i) => at(i, v * r).join(",")).join(" ");

  return (
    <div ref={wrap} className="relative mt-2" style={{ height: H }}>
      {BODY_PARTS.map((part, i) => {
        const [left, top] = at(i, r + LABEL_X, r + LABEL_Y);
        return (
          <button
            key={part}
            onClick={() => onToggle(part)}
            aria-pressed={open === part}
            aria-label={`${titleCase(part)}, ${fmt(current[part].total)} sets`}
            style={{ left, top }}
            className={`absolute flex min-h-12 min-w-17 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-xl text-sm leading-tight ${open === part ? "bg-surface-2" : ""}`}
          >
            {titleCase(part)}
            <span className="text-lg font-semibold leading-tight tabular-nums">{fmt(current[part].total)}</span>
          </button>
        );
      })}
      {/* The labels and the list below say the same as the picture. */}
      <svg width={width} height={H} aria-hidden="true" className="pointer-events-none absolute inset-0">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <circle key={f} cx={cx} cy={cy} r={r * f} className="fill-none stroke-border" />
        ))}
        {BODY_PARTS.map((part, i) => {
          const [x2, y2] = at(i, r);
          return <line key={part} x1={cx} y1={cy} x2={x2} y2={y2} strokeWidth={open === part ? 2 : 1} className={open === part ? "stroke-accent" : "stroke-border"} />;
        })}
        {previous && <polygon points={polygon(shown.slice(n))} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" className="fill-none stroke-muted" />}
        <polygon points={polygon(shown.slice(0, n))} strokeWidth={2.5} strokeLinejoin="round" className="fill-accent/20 stroke-accent" />
        {BODY_PARTS.map((part, i) => {
          const [x, y] = at(i, shown[i]! * r);
          return <circle key={part} cx={x} cy={y} r={open === part ? 6 : 4} strokeWidth={2} className="fill-accent stroke-surface" />;
        })}
      </svg>
    </div>
  );
}

/** Follows `target` with a short ease-out when it changes. Jumps straight there with reduced motion. */
function useEased(target: number[], ms = 320): number[] {
  const [shown, setShown] = useState(target);
  const latest = useRef(target);
  const key = target.join();
  useEffect(() => {
    const to = key.split(",").map(Number);
    const from = latest.current;
    const show = (values: number[]) => {
      latest.current = values;
      setShown(values);
    };
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      start ??= now;
      const t = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) ** 3;
      show(to.map((v, i) => from[i]! + (v - from[i]!) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, ms]);
  return shown;
}
