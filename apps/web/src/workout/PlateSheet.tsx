import { useEffect } from "react";
import { db } from "../data/db";
import { BAR_CHOICES, calculatePlates, PLATE_CHOICES_KG, plateLook, setBarKg, setPlatesKg, usePlateSettings } from "../data/plates";
import { formatKg } from "./format";

/**
 * Bottom sheet showing which plates to load on each side of the bar: a drawn sleeve with the
 * plates, a summary per side, and the bar and plates this device has, editable in place.
 */
export function PlateSheet({ weightKg, onClose }: { weightKg: number; onClose: () => void }) {
  const settings = usePlateSettings(db);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!settings) return null;
  const load = calculatePlates(weightKg, settings.barKg, settings.platesKg);
  const perSideKg = load ? (load.totalKg - settings.barKg) / 2 : 0;
  const bars = BAR_CHOICES.some((b) => b.kg === settings.barKg) ? BAR_CHOICES : [...BAR_CHOICES, { kg: settings.barKg, label: "Custom" }];

  return (
    <div role="dialog" aria-modal="true" aria-label="Plates" className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={onClose}>
      <div
        className="mx-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl bg-surface px-5 pt-2"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Plate calculator</h2>
            <p className="mt-0.5 text-3xl font-bold tabular-nums">{formatKg(weightKg)} kg</p>
          </div>
          <button onClick={onClose} className="mt-1 text-sm font-semibold text-accent">Done</button>
        </div>

        {!load ? (
          <p className="mt-3 text-sm text-muted">Lighter than the {formatKg(settings.barKg)} kg bar.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted tabular-nums">
              {formatKg(settings.barKg)} kg bar{load.perSide.length > 0 && <> + {formatKg(perSideKg)} kg each side</>}
            </p>
            {!load.exact && (
              <p role="status" className="mt-3 rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn">
                Can't make {formatKg(weightKg)} kg exactly. Closest below: <strong>{formatKg(load.totalKg)} kg</strong>
              </p>
            )}
          </>
        )}

        <BarDrawing perSide={load?.perSide ?? []} barKg={settings.barKg} />

        {load && (
          load.perSide.length ? (
            <ul aria-label="Plates per side" className="mt-3 flex flex-wrap justify-center gap-2">
              {groupPlates(load.perSide).map(({ kg, count }) => (
                <li key={kg} className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pl-1.5 pr-3 text-sm font-semibold tabular-nums">
                  <PlateDot kg={kg} />
                  <span>{count} × {formatKg(kg)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-center text-sm text-muted">Empty bar</p>
          )
        )}

        <section aria-labelledby="plate-equipment" className="mt-6 border-t border-border pt-4">
          <h3 id="plate-equipment" className="font-semibold">Your equipment</h3>
          <p id="plate-sizes" className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Plates (kg)</p>
          <div role="group" aria-labelledby="plate-sizes" className="-mx-5 mt-1 flex gap-2 overflow-x-auto px-5 py-1">
            {PLATE_CHOICES_KG.map((p) => {
              const on = settings.platesKg.includes(p);
              return (
                <button
                  key={p}
                  aria-pressed={on}
                  aria-label={`${formatKg(p)} kg plate`}
                  onClick={() => void setPlatesKg(db, on ? settings.platesKg.filter((x) => x !== p) : [...settings.platesKg, p])}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full py-1.5 pl-1.5 pr-3 text-sm font-semibold tabular-nums ${on ? "bg-surface-2 text-fg ring-2 ring-accent" : "bg-surface-2 text-muted opacity-60"}`}
                >
                  <PlateDot kg={p} />
                  {formatKg(p)}
                </button>
              );
            })}
          </div>
          <p id="bar-choice" className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Bar</p>
          <div role="group" aria-labelledby="bar-choice" className="mt-2 grid auto-cols-fr grid-flow-col gap-2">
            {bars.map((b) => {
              const on = b.kg === settings.barKg;
              return (
                <button
                  key={b.kg}
                  aria-pressed={on}
                  onClick={() => void setBarKg(db, b.kg)}
                  aria-label={`${b.label} ${formatKg(b.kg)} kg`}
                  className={`flex flex-col items-center rounded-2xl px-2 py-2 ${on ? "bg-accent text-white" : "bg-surface-2 text-fg"}`}
                >
                  <span className="text-base font-bold tabular-nums">{formatKg(b.kg)} kg</span>
                  <span className={`text-xs ${on ? "text-white/80" : "text-muted"}`}>{b.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted">Saved on this device. A custom bar weight can be set in Settings → Workouts.</p>
        </section>
      </div>
    </div>
  );
}

function groupPlates(perSide: number[]) {
  const out: { kg: number; count: number }[] = [];
  for (const kg of perSide) {
    const last = out[out.length - 1];
    if (last?.kg === kg) last.count++;
    else out.push({ kg, count: 1 });
  }
  return out;
}

function PlateDot({ kg }: { kg: number }) {
  const look = plateLook(kg);
  return <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border-2 border-black/15" style={{ background: look.color }} />;
}

// Drawing units: the viewBox is 320 × 140; the bar's centre line is at y = 70.
const W = 320;
const H = 140;
const CY = 70;
const SLEEVE_X = 84;
const SLEEVE_END = W - 8;
/** Plates drawn a bit thicker than life so their labels stay readable. */
const SCALE = 1.35;

/** One side of the bar, from the shaft to the end of the sleeve, with the plates heaviest-first from the collar. */
function BarDrawing({ perSide, barKg }: { perSide: number[]; barKg: number }) {
  const looks = perSide.map(plateLook);
  const gap = 2;
  const room = SLEEVE_END - SLEEVE_X - 14;
  const need = looks.reduce((s, l) => s + l.thickness * SCALE + gap, 0);
  // A heavy load can be thicker than the sleeve drawing: shrink every plate's thickness to fit.
  const k = need > room ? room / need : 1;
  const xs = looks.map((_, i) => SLEEVE_X + 10 + looks.slice(0, i).reduce((s, l) => s + (l.thickness * SCALE + gap) * k, 0));
  const end = SLEEVE_X + 10 + need * k;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full shrink-0 rounded-2xl bg-surface-2" data-testid="bar-drawing">
      <defs>
        <linearGradient id="plate-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d4d8de" />
          <stop offset="0.5" stopColor="#9aa1ab" />
          <stop offset="1" stopColor="#6b7280" />
        </linearGradient>
        <linearGradient id="plate-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      {/* shaft with knurl hint, collar, sleeve */}
      <rect x="0" y={CY - 5} width={SLEEVE_X - 8} height="10" fill="url(#plate-steel)" />
      {Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1={8 + i * 8} y1={CY - 5} x2={12 + i * 8} y2={CY + 5} stroke="#000" strokeOpacity="0.15" strokeWidth="1" />
      ))}
      <rect x={SLEEVE_X - 10} y={CY - 16} width="10" height="32" rx="2" fill="url(#plate-steel)" />
      <rect x={SLEEVE_X} y={CY - 9} width={SLEEVE_END - SLEEVE_X} height="18" rx="3" fill="url(#plate-steel)" />
      <text x={(SLEEVE_X - 10) / 2} y={CY + 26} textAnchor="middle" className="fill-muted" fontSize="11" fontWeight="600">
        {formatKg(barKg)} kg bar
      </text>
      {looks.map((l, i) => {
        const t = l.thickness * SCALE * k;
        const h = l.height;
        const px = xs[i]!;
        const label = formatKg(perSide[i]!);
        const fs = Math.min(15, Math.max(7, t * 0.55));
        return (
          <g key={i}>
            <rect x={px} y={CY - h / 2} width={t} height={h} rx={Math.min(4, t / 3)} fill={l.color} stroke="#000" strokeOpacity="0.25" />
            <rect x={px} y={CY - h / 2} width={t} height={h} rx={Math.min(4, t / 3)} fill="url(#plate-shade)" />
            {t >= 8 && (
              <text
                x={px + t / 2}
                y={CY}
                transform={`rotate(-90 ${px + t / 2} ${CY})`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fs}
                fontWeight="700"
                fill={l.ink}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}
      {/* clip collar after the last plate */}
      {looks.length > 0 && <rect x={end - gap * k + 1} y={CY - 12} width="6" height="24" rx="2" fill="#4b5563" />}
    </svg>
  );
}
