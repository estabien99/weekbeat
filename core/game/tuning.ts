import type { Intensity } from '../model/types.ts';

/**
 * Game tuning: how many points things are worth. These are game design values chosen by the user
 * (23.11.2026, issue #7), not fitness rules, and they never steer the planner. Change them freely; nothing
 * here claims a health effect.
 */
export const GAME_TUNING = {
  /** XP per minute of a counted session, by WHO intensity band (the band itself comes from knowledge/). */
  xpPerMinute: { sedentary: 1, light: 1, moderate: 2, vigorous: 3 } satisfies Record<Intensity, number>,
  /** Bonus XP per counted session, once per reason. */
  bonus: { combo: 20, together: 20, variety: 20, complement: 20 },
  /** Recovery bonus for a planned rest day kept free, at most once a week (user decision 23.11.2026, #4). */
  restDayXp: 20,
  /** Share of the week's goal from which an ended week counts for the weeks in a row (#230): 5 of 7 is a good week. */
  partlyFrom: 0.5,
  /** Level n + 1 is reached at levelStep × n(n+1)/2 total XP: 500, 1500, 3000, … */
  levelStep: 500,
  /** Scenes of a story the sessions of one week can open (#218): nobody has to train more to see the end. */
  storyScenesPerWeek: 3,
  /** Badges: total counted sessions, weeks in a row, categories in one week. */
  badgeSessions: [10, 50, 100],
  badgeStreaks: [4, 12, 26],
  badgeVarietyWeek: 3,
  /** Rule quests (monthly): weeks with the strength rule's days met; sessions that fit a complement rule. */
  questStrengthWeeks: 3,
  questComplementSessions: 4,
} as const;

/**
 * Seasonal quests (monthly, by local calendar month): game ideas chosen by the user on 23.11.2026, no fitness
 * claim. `indoor`/`outdoor` count activities whose setting allows it; `swimming` counts the category;
 * `categories` counts different categories.
 */
export const SEASONAL_QUESTS = [
  { key: 'winter-indoor', months: [12, 1, 2], kind: 'indoor', target: 4 },
  { key: 'spring-outdoor', months: [3, 4, 5], kind: 'outdoor', target: 4 },
  { key: 'summer-water', months: [6, 7, 8], kind: 'swimming', target: 2 },
  { key: 'autumn-mix', months: [9, 10, 11], kind: 'categories', target: 3 },
] as const;

export type BonusReason = keyof typeof GAME_TUNING.bonus;

/** A journey's song (#139): how it grows. Design values, no fitness claim. */
export const SONG_TUNING = {
  /** Bars a practice day adds, however many sets it had. */
  barsPerDay: 2,
  /** This many days without practice become a quiet part of so many bars. */
  quietAfterDays: 14,
  quietBars: 4,
  /** The final mix: bars before the first part, at least per part (time to read), at the end, and to fade out. */
  mix: { intro: 4, part: 8, finale: 8, outro: 2 },
} as const;

/**
 * Hidden milestones (#177): when a journey's three finds show, and how much a day adds at most, so one long day is
 * never the short way. Design values (100, 500, 1,000 chosen by the owner, 24.12.2026), no fitness claim.
 */
export const MILESTONE_TUNING = {
  reps: { at: [100, 500, 1000], perDay: 60 },
  seconds: { at: [180, 900, 1800], perDay: 120 },
  days: { at: [5, 15, 30], perDay: 1 },
} as const;

/**
 * Big challenges (#177): how much in one day, one after the other (100 repetitions is the owner's idea, 24.12.2026).
 * One shows after `closeDays` different days with at least `closeShare` of it. Game values, deliberately careful; no
 * training advice.
 */
export const CHALLENGE_TUNING = {
  targets: { reps: [50, 75, 100, 150], seconds: [120, 180, 240, 300] },
  closeShare: 2 / 3,
  closeDays: 3,
} as const;

/**
 * Two things together (#230): steps of a skill and weeks with a session of an activity that open an extra. Game
 * values, no training advice.
 */
export const PAIR_TUNING = { steps: 2, weeks: 4 } as const;

/** The audience (#395): after so many days without anything, coming back brings a fan. A game value, no fitness claim. */
export const FAN_TUNING = { backAfterDays: 21 } as const;

/** "Your track" (#138): how the week sounds. Design values, no fitness claim: MET only sets the mood of the loop. */
export const TRACK_TUNING = {
  bpm: { min: 72, max: 112, base: 66, perMet: 6 },
} as const;

/** Patterns (#138): when one is shown. Design values that keep chance out of it, no fitness claim. */
export const PATTERN_TUNING = {
  /** Weeks looked at, the running one not included. */
  weeks: 12,
  /** Sessions needed on both sides of a comparison, and how far apart their shares must be. */
  minSessions: 6,
  minGap: 0.3,
  /** Share ticked off that makes a pattern good, and the one that makes a time a bad fit. */
  good: 0.8,
  bad: 0.4,
  /** Session lengths compared: up to so many minutes against longer ones. */
  lengths: [30, 45, 60],
  /** How many are shown at once. */
  shown: 3,
} as const;

/** Remix (#138): design values, no fitness claim. */
export const REMIX_TUNING = {
  /** Weeks with songs before the first question. */
  minSongs: 4,
  /** Recent songs the examples start from. */
  recentSongs: 4,
  /** An activity counts as new when it was not done for so many weeks. */
  unheardWeeks: 12,
  /** Sessions an example aims for when the person has no sessions goal. */
  exampleSessions: 3,
} as const;

/**
 * Three small challenges a week (#320): how much each asks, when a sport counts as "not for a while", and the stars
 * that bring a badge. Game values, no training advice; all of them fit into the person's own weekly goal.
 */
export const WEEK_CHALLENGE_TUNING = {
  targets: { moves: 3, days: 3 },
  againWeeks: 12,
  /** Weeks that show what somebody does anyway. */
  recentWeeks: 4,
  badges: [5, 15, 40, 100],
} as const;
