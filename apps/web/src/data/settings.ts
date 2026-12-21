import { bool, boolWord, localSetting, number } from "./local-setting";

/** The device-local settings shown in Settings. Rest and plates have theirs in `rest.ts` and `plates.ts`. */

const showRpe = localSetting("settings.showRpe", false, bool);
export const useShowRpe = showRpe.use;
export const setShowRpe = showRpe.set;

export const DEFAULT_WEEKLY_GOAL = 3;
/** Workouts per week that count toward the week streak. Saved to the account too: change it with `updateSettings` in `social.ts`. */
export const weeklyGoal = localSetting("settings.weeklyGoal", DEFAULT_WEEKLY_GOAL, number(1));
export const useWeeklyGoal = weeklyGoal.use;

/** What friends see. Saved to the account, like the weekly goal. */
export const shareProfile = localSetting("settings.shareProfile", true, boolWord);
export const shareRecords = localSetting("settings.shareRecords", true, boolWord);

/** "Beat last time" chips, live PR badges, their sounds and the finish summary. On by default. */
const rewards = localSetting("settings.rewards", true, bool);
export const useRewards = rewards.use;
export const setRewards = rewards.set;

/** Short beep when 10 seconds of rest are left. On by default. */
const restWarning = localSetting("settings.restWarning", true, bool);
export const useRestWarning = restWarning.use;
export const setRestWarning = restWarning.set;

/** Plate button on barbell sets. On by default. */
const plateCalculator = localSetting("settings.plateCalculator", true, bool);
export const usePlateCalculator = plateCalculator.use;
export const setPlateCalculator = plateCalculator.set;
