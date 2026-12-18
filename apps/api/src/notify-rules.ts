import { summaryAsOf, type ProfileSummary, type PushPayload } from "@liftlog/shared";

/**
 * When and what to push for nudges and the Friday summary. Pure functions over the published
 * ProfileSummary, so the server never reads workout history.
 *
 * Copy rules (issue #26): always encouraging. Never mention a missed goal, a broken streak or
 * friends; nudge only while the goal is still reachable, and never once it is met.
 */

export interface LocalClock {
  /** Local calendar day, "YYYY-MM-DD". */
  day: string;
  /** 1 = Monday … 7 = Sunday. */
  weekday: number;
  hour: number;
  /** Monday of this local week, "YYYY-MM-DD" (same as the app's `weekStart()`). */
  weekStart: string;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function localClock(timeZone: string, now: Date): LocalClock {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const [y, m, d] = [Number(parts.year), Number(parts.month), Number(parts.day)];
  const weekday = WEEKDAYS[parts.weekday!]!;
  const monday = new Date(Date.UTC(y, m - 1, d - (weekday - 1)));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    weekday,
    hour: Number(parts.hour) % 24,
    weekStart: monday.toISOString().slice(0, 10),
  };
}

/** Nudges go out Wednesday and Saturday from 18:00; the Friday summary from 17:00. Later hours catch a delayed or skipped job run. */
export const NUDGE_DAYS = [3, 6];
export const NUDGE_HOURS = [18, 21] as const;
export const SUMMARY_DAY = 5;
export const SUMMARY_HOURS = [17, 21] as const;

const inWindow = (hour: number, [from, to]: readonly [number, number]) => hour >= from && hour < to;
export const isNudgeTime = (c: LocalClock) => NUDGE_DAYS.includes(c.weekday) && inWindow(c.hour, NUDGE_HOURS);
export const isSummaryTime = (c: LocalClock) => c.weekday === SUMMARY_DAY && inWindow(c.hour, SUMMARY_HOURS);

const workouts = (n: number) => (n === 1 ? "One more workout" : `${n} more workouts`);

/**
 * A nudge when the weekly goal or the streak is at risk but still reachable:
 * - a running streak would end if this week's goal isn't met, or
 * - the workouts left are at least the days left (today included).
 * Null when the goal is met, can no longer be reached, or nothing is at risk.
 */
export function nudge(summary: ProfileSummary, clock: LocalClock): PushPayload | null {
  const { thisWeek, streak } = summaryAsOf(summary, clock.weekStart);
  const left = summary.weeklyGoal - thisWeek;
  const daysLeft = 8 - clock.weekday;
  if (left <= 0 || left > daysLeft) return null;
  if (streak > 0) {
    return {
      title: "Keep your streak going 🔥",
      body: `${workouts(left)} this week keeps your ${streak}-week streak going 💪`,
      url: "/",
      tag: "nudge",
    };
  }
  if (left >= daysLeft) {
    return {
      title: "Your weekly goal is in reach",
      body: `${workouts(left)} this week and you've hit your goal of ${summary.weeklyGoal}. You've got this 💪`,
      url: "/",
      tag: "nudge",
    };
  }
  return null;
}

function formatVolume(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1).replace(/\.0$/, "")} t lifted`;
  return `${Math.round(kg)} kg lifted`;
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h ${String(m).padStart(2, "0")} min trained` : `${m} min trained`;
}

/**
 * The Friday summary. Leads with what the user did this week; a week without workouts gets a
 * warm weekend message instead, never a "you didn't train".
 */
export function weeklySummary(summary: ProfileSummary, clock: LocalClock): PushPayload {
  const current = summary.weekStart === clock.weekStart;
  const done = current ? summary.thisWeek : 0;
  if (done === 0) {
    return {
      title: "Weekend's here 🌿",
      body: "Rest, move, or squeeze in a session – whatever feels good. You've got this 💪",
      url: "/profile",
      tag: "summary",
    };
  }
  const parts: string[] = [];
  const week = summary.week;
  if (week && week.volumeKg >= 1) parts.push(formatVolume(week.volumeKg));
  if (week && week.minutes >= 1) parts.push(formatMinutes(week.minutes));
  if (week && week.prs > 0) parts.push(`${week.prs} new PR${week.prs === 1 ? "" : "s"} 📈`);
  if (done >= summary.weeklyGoal) parts.push(summary.streak >= 2 ? `${summary.streak}-week streak 🔥` : "Weekly goal reached ✅");
  const unlocked = summary.achievements.recent.filter((a) => a.day >= clock.weekStart);
  if (unlocked.length) parts.push(`Unlocked ${unlocked[0]!.icon} ${unlocked[0]!.title}${unlocked.length > 1 ? ` +${unlocked.length - 1}` : ""}`);
  return {
    title: `Your week: ${done} workout${done === 1 ? "" : "s"} 💪`,
    body: parts.length ? parts.join(" · ") : "Nice work this week. Enjoy the weekend!",
    url: "/profile",
    tag: "summary",
  };
}
