import { useEffect, useRef, useState } from "react";
import { db } from "../data/db";
import { Card } from "../ui";
import { buildExportFile, deliverFile } from "./csv";

type Prepared = { file: File; workouts: number };

/**
 * Settings → Export data. The file is built when the card mounts, so a tap can open the iOS share
 * sheet straight away (Safari only allows it while the tap is fresh). If the share is refused
 * anyway, the next tap tries again with the file already in hand.
 */
export function ExportData({ userId }: { userId: string }) {
  const prepared = useRef<Promise<Prepared> | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const prepare = () => {
    prepared.current ??= buildExportFile(db, userId);
    return prepared.current;
  };

  const refresh = () => {
    prepared.current = null;
    void prepare().then((p) => setCount(p.workouts), () => undefined);
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function exportNow() {
    setBusy(true);
    setStatus(null);
    try {
      const { file, workouts } = await prepare();
      if (!workouts) setStatus("No finished workouts to export yet.");
      else if ((await deliverFile(file)) !== "cancelled") setStatus(`Exported ${workouts} ${workouts === 1 ? "workout" : "workouts"}.`);
      // Build afresh for the next tap so workouts logged meanwhile are included.
      refresh();
    } catch {
      // Keep the built file: the retry tap can then share it at once.
      setStatus("Couldn't open the share sheet. Tap Export again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="font-semibold">Export data</span>
          <span className="text-sm text-muted">
            All workouts as a CSV file{count ? ` (${count} ${count === 1 ? "workout" : "workouts"})` : ""}. Works with apps that read Hevy exports.
          </span>
        </div>
        <button
          onClick={() => void exportNow()}
          disabled={busy}
          className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 font-semibold text-accent active:bg-border disabled:opacity-50"
        >
          Export
        </button>
      </div>
      {status && (
        <p role="status" aria-label="Export status" className="text-sm text-muted">
          {status}
        </p>
      )}
    </Card>
  );
}
