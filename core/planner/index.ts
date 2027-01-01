// Public surface of the planner (re-exported by core/index.ts).
export { planWeek, trainingWeeks } from './plan.ts';
export { comesAlong, sessionLength } from './candidates.ts';
export { monthlyLimit, placeFits } from './constraints.ts';
export * from './types.ts';
export { blockDaysAhead, journeyDays, practisedDays, suggestSnacks } from './journey.ts';
export { BODY_AREAS, weekCoverage, type BodyAreaId, type CoverageInput, type WeekCoverage } from './coverage.ts';
export {
  SHORT_VARIANT_MIN,
  SKIP_LOOKBACK_WEEKS,
  SKIP_MIN_WEEKS,
  skipPatterns,
  skipText,
  type SkipPattern,
} from './skips.ts';
export { avoidOutdoorDates, needsOutdoors, weatherConflicts, type WeatherConflict } from './weather.ts';
export {
  otherDays,
  replan,
  rightNow,
  FALLBACK_MIN,
  LAST_RESORT_MIN,
  type ReplanOffer,
  type ReplanRequest,
} from './replan.ts';
export { startOn, timeNow, type NowOffer } from './now.ts';
export { fitIn, type FitIn, type FitOffer, type FitReason } from './fitIn.ts';
export { extraIdeas, gapIdeas, startsOn } from './extras.ts';
export { usualRound, type Round } from './mix.ts';
export { hasRideKinds, isHard as isHardSession } from './rides.ts';
export { sunTimes } from './daylight.ts';
export {
  aimParts,
  isSeated,
  openParts,
  partStates,
  servesPart,
  type AimPart,
  type AimPartId,
  type AimPartState,
} from './aimParts.ts';
export {
  amountThatFits,
  asksMore,
  endOfNumber,
  forNumberIn,
  numberPace,
  roundPace,
  sessionsForNumber,
  type NumberPace,
} from './pace.ts';
