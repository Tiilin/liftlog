export const SET_TYPES = ["normal", "warmup", "dropset", "failure"] as const;
export type SetType = (typeof SET_TYPES)[number];

export const TRACKING_TYPES = ["weight_reps", "reps_only", "duration", "distance_duration", "weight_distance"] as const;
export type TrackingType = (typeof TRACKING_TYPES)[number];

export const VARIANTS = ["heavy", "light"] as const;
export type Variant = (typeof VARIANTS)[number];

export const ALTERNATIONS = ["weekly", "per_session", "manual"] as const;
export type Alternation = (typeof ALTERNATIONS)[number];

export const WEEK_PARITIES = ["even", "odd"] as const;
export type WeekParity = (typeof WEEK_PARITIES)[number];
