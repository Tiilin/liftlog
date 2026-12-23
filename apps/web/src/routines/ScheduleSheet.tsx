import { ALTERNATIONS, isoWeek, WEEK_PARITIES, type Alternation, type WeekParity } from "@liftlog/shared";
import type { RoutineDraft } from "../data/routines";
import { ChevronDown } from "../icons";
import { choices, SheetSelect, Sheet } from "../sheet";
import { Button, SWITCH } from "../ui";

const ALTERNATION_LABEL: Record<Alternation, string> = { weekly: "Every other week", per_session: "Every other session", manual: "I'll choose each time" };
const PARITY_LABEL: Record<WeekParity, string> = { even: "Even weeks", odd: "Odd weeks" };
const FIELD = "inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-border px-3 py-2 text-base";

type Schedule = Pick<RoutineDraft, "variantsEnabled" | "alternation" | "heavyWeekParity">;

/** "Every other week, heavy in odd weeks" */
export function scheduleText(s: Schedule): string {
  if (!s.variantsEnabled) return "Off";
  return s.alternation === "weekly" ? `Every other week, heavy in ${s.heavyWeekParity} weeks` : ALTERNATION_LABEL[s.alternation];
}

/** Heavy and light days on or off, and how they alternate. */
export function ScheduleSheet({ value, onToggle, onChange, onClose }: { value: Schedule; onToggle: (on: boolean) => void; onChange: (patch: Partial<Schedule>) => void; onClose: () => void }) {
  const week = isoWeek(new Date());
  const thisWeek = (week % 2 === 0) === (value.heavyWeekParity === "even") ? "heavy" : "light";
  return (
    <Sheet label="Heavy and light days" title="Heavy and light days" onClose={onClose}>
      <div className="flex flex-col divide-y divide-border rounded-2xl bg-surface-2 px-4">
        <label className="flex items-center justify-between gap-4 py-3.5">
          <span>
            <span className="block font-semibold">Use heavy and light days</span>
            <span className="block text-sm text-muted">Separate targets, alternating to vary the load.</span>
          </span>
          <input type="checkbox" role="switch" checked={value.variantsEnabled} onChange={(e) => onToggle(e.target.checked)} className={`${SWITCH} !bg-border checked:!bg-emerald-500`} />
        </label>
        {value.variantsEnabled && (
          <div className="flex items-center justify-between gap-3 py-3">
            <span>Alternate</span>
            <SheetSelect label="Alternate" title="Alternate" sections={[{ items: choices(ALTERNATIONS, value.alternation, (a) => ALTERNATION_LABEL[a]) }]} onSelect={(alternation) => onChange({ alternation })} className={FIELD}>
              <span>{ALTERNATION_LABEL[value.alternation]}</span>
              <ChevronDown />
            </SheetSelect>
          </div>
        )}
        {value.variantsEnabled && value.alternation === "weekly" && (
          <div className="flex items-center justify-between gap-3 py-3">
            <span>
              Heavy weeks
              <span className="block text-sm text-muted">Week {week}, this week, is {thisWeek}</span>
            </span>
            <SheetSelect label="Heavy weeks" title="Heavy weeks" sections={[{ items: choices(WEEK_PARITIES, value.heavyWeekParity, (p) => PARITY_LABEL[p]) }]} onSelect={(heavyWeekParity) => onChange({ heavyWeekParity })} className={FIELD}>
              <span>{PARITY_LABEL[value.heavyWeekParity]}</span>
              <ChevronDown />
            </SheetSelect>
          </div>
        )}
      </div>
      <Button className="mt-4" onClick={onClose}>Done</Button>
    </Sheet>
  );
}
