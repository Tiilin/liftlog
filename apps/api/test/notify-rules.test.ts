import type { ProfileSummary } from "@liftlog/shared";
import { describe, expect, it } from "vitest";
import { isNudgeTime, isSummaryTime, localClock, nudge, weeklySummary } from "../src/notify-rules";

const TZ = "Europe/Stockholm"; // UTC+1 in December
const at = (iso: string) => localClock(TZ, new Date(iso));
const WED_18 = at("2026-12-16T17:00:00Z");
const FRI_17 = at("2026-12-18T16:00:00Z");
const SAT_18 = at("2026-12-19T17:00:00Z");

const base: ProfileSummary = {
  weekStart: "2026-12-14",
  weeklyGoal: 3,
  thisWeek: 1,
  streak: 0,
  workoutsThisMonth: 4,
  totalWorkouts: 40,
  lastWorkout: null,
  achievements: { unlocked: 3, total: 30, recent: [] },
};
const s = (patch: Partial<ProfileSummary>): ProfileSummary => ({ ...base, ...patch });

/** Words that would shame, guilt or compare. None of the copy may contain them. */
const SHAME = /miss|didn'?t|did not|broke|break|lost|lose|behind|fail|lazy|skip|only|friends? (are|did)|than/i;

describe("localClock", () => {
  it("gives local day, weekday, hour and Monday in the user's time zone", () => {
    expect(WED_18).toEqual({ day: "2026-12-16", weekday: 3, hour: 18, weekStart: "2026-12-14" });
    // Sunday 23:30 in Stockholm is still last week; Monday 00:30 starts a new one.
    expect(at("2026-12-20T22:30:00Z")).toMatchObject({ weekday: 7, weekStart: "2026-12-14" });
    expect(at("2026-12-20T23:30:00Z")).toMatchObject({ weekday: 1, hour: 0, weekStart: "2026-12-21" });
    expect(localClock("America/New_York", new Date("2026-12-16T17:00:00Z"))).toMatchObject({ hour: 12, weekday: 3 });
  });

  it("sends nudges Wednesday and Saturday evenings and the summary Friday from 17:00", () => {
    expect(isNudgeTime(WED_18)).toBe(true);
    expect(isNudgeTime(SAT_18)).toBe(true);
    expect(isNudgeTime(at("2026-12-16T16:00:00Z"))).toBe(false); // Wed 17:00
    expect(isNudgeTime(at("2026-12-17T17:00:00Z"))).toBe(false); // Thursday
    expect(isSummaryTime(FRI_17)).toBe(true);
    expect(isSummaryTime(at("2026-12-18T15:00:00Z"))).toBe(false); // Fri 16:00
    expect(isSummaryTime(at("2026-12-18T21:00:00Z"))).toBe(false); // Fri 22:00
  });
});

describe("nudges", () => {
  it("nudges when a running streak needs this week's goal", () => {
    const n = nudge(s({ streak: 6, thisWeek: 1 }), WED_18);
    expect(n).toMatchObject({ url: "/", body: "2 more workouts this week keeps your 6-week streak going 💪" });
    expect(nudge(s({ streak: 6, thisWeek: 2 }), SAT_18)?.body).toBe("One more workout this week keeps your 6-week streak going 💪");
  });

  it("nudges without a streak only when the goal is just about reachable", () => {
    expect(nudge(s({ thisWeek: 1 }), WED_18)).toBeNull(); // 2 left, 5 days: plenty of room
    expect(nudge(s({ thisWeek: 1 }), SAT_18)?.body).toBe("2 more workouts this week and you've hit your goal of 3. You've got this 💪");
    expect(nudge(s({ weeklyGoal: 5, thisWeek: 0 }), WED_18)).not.toBeNull(); // 5 left, 5 days
  });

  it("stays quiet once the goal is met or can no longer be reached", () => {
    expect(nudge(s({ streak: 6, thisWeek: 3 }), SAT_18)).toBeNull();
    expect(nudge(s({ streak: 6, thisWeek: 4 }), WED_18)).toBeNull();
    expect(nudge(s({ streak: 6, thisWeek: 0 }), SAT_18)).toBeNull(); // 3 left, 2 days: don't rub it in
    expect(nudge(s({ weeklyGoal: 7, thisWeek: 1 }), WED_18)).toBeNull();
  });

  it("rolls a summary from last week forward: the streak counts only if last week's goal was met", () => {
    expect(nudge(s({ weekStart: "2026-12-07", thisWeek: 3, streak: 4 }), WED_18)?.body).toBe("3 more workouts this week keeps your 4-week streak going 💪");
    expect(nudge(s({ weekStart: "2026-12-07", thisWeek: 2, streak: 4 }), WED_18)).toBeNull(); // last week missed: no streak, plenty of room
  });

  it("never uses shaming words", () => {
    for (const thisWeek of [0, 1, 2]) for (const streak of [0, 1, 12]) for (const c of [WED_18, SAT_18]) {
      const n = nudge(s({ thisWeek, streak, weeklyGoal: 3 }), c);
      if (n) expect(`${n.title} ${n.body}`).not.toMatch(SHAME);
    }
  });
});

describe("Friday summary", () => {
  it("celebrates the week: workouts, volume, time, PRs, streak and new badges", () => {
    const sum = weeklySummary(
      s({
        thisWeek: 3,
        streak: 6,
        week: { volumeKg: 12_430, minutes: 185, prs: 2 },
        achievements: { unlocked: 4, total: 30, recent: [{ id: "a", icon: "🦍", title: "Gorilla", day: "2026-12-17" }, { id: "b", icon: "🥉", title: "Old one", day: "2026-11-02" }] },
      }),
      FRI_17,
    );
    expect(sum).toEqual({
      title: "Your week: 3 workouts 💪",
      body: "12.4 t lifted · 3 h 05 min trained · 2 new PRs 📈 · 6-week streak 🔥 · Unlocked 🦍 Gorilla",
      url: "/profile",
      tag: "summary",
    });
  });

  it("never mentions a missed goal or a streak that's not secured", () => {
    const sum = weeklySummary(s({ thisWeek: 1, streak: 8, week: { volumeKg: 640, minutes: 50, prs: 0 } }), FRI_17);
    expect(sum.title).toBe("Your week: 1 workout 💪");
    expect(sum.body).toBe("640 kg lifted · 50 min trained");
  });

  it("a week without workouts gets a warm weekend message, never 'you didn't train'", () => {
    for (const summary of [s({ thisWeek: 0, streak: 5 }), s({ weekStart: "2026-11-30", thisWeek: 4 })]) {
      const sum = weeklySummary(summary, FRI_17);
      expect(sum.title).toBe("Weekend's here 🌿");
      expect(`${sum.title} ${sum.body}`).not.toMatch(SHAME);
      expect(sum.body).not.toMatch(/0|zero|no workouts/i);
    }
  });

  it("works with summaries from older apps that don't publish week totals", () => {
    expect(weeklySummary(s({ thisWeek: 2 }), FRI_17).body).toBe("Nice work this week. Enjoy the weekend!");
    expect(weeklySummary(s({ thisWeek: 3, streak: 1 }), FRI_17).body).toBe("Weekly goal reached ✅");
  });

  it("never uses shaming words", () => {
    for (const thisWeek of [0, 1, 3, 5]) for (const streak of [0, 1, 9]) for (const prs of [0, 3]) {
      const sum = weeklySummary(s({ thisWeek, streak, week: { volumeKg: thisWeek * 3000, minutes: thisWeek * 60, prs } }), FRI_17);
      expect(`${sum.title} ${sum.body}`).not.toMatch(SHAME);
    }
  });
});
