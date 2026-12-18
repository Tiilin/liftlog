import { db } from "../data/db";
import { calculatePlates, usePlateSettings } from "../data/plates";
import { formatKg } from "./format";

/** Bottom sheet showing which plates to load on each side of the bar. */
export function PlateSheet({ weightKg, onClose }: { weightKg: number; onClose: () => void }) {
  const settings = usePlateSettings(db);
  if (!settings) return null;
  const load = calculatePlates(weightKg, settings.barKg, settings.platesKg);

  return (
    <div role="dialog" aria-modal="true" aria-label="Plates" className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={onClose}>
      <div
        className="mx-auto w-full max-w-md rounded-t-3xl bg-surface p-5"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">{formatKg(weightKg)} kg</h2>
          <button onClick={onClose} className="text-sm font-semibold text-accent">Done</button>
        </div>
        <p className="mt-1 text-sm text-muted">{formatKg(settings.barKg)} kg bar</p>

        {!load ? (
          <p className="mt-4">Lighter than the bar.</p>
        ) : (
          <>
            {!load.exact && (
              <p role="status" className="mt-4 rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn">
                Can't make {formatKg(weightKg)} kg exactly. Closest below: <strong>{formatKg(load.totalKg)} kg</strong>
              </p>
            )}
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Each side</p>
            {load.perSide.length ? (
              <ul aria-label="Plates per side" className="mt-2 flex flex-wrap gap-2">
                {load.perSide.map((p, i) => (
                  <li key={i} className="rounded-lg bg-surface-2 px-3 py-2 text-lg font-semibold tabular-nums">
                    {formatKg(p)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2">Empty bar</p>
            )}
          </>
        )}
        <p className="mt-4 text-xs text-muted">Change bar and plates in Settings.</p>
      </div>
    </div>
  );
}
