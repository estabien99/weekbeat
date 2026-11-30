// Public surface of the planner (re-exported by core/index.ts).
export { planWeek, trainingWeeks } from './plan.ts';
export { sessionLength } from './candidates.ts';
export { monthlyLimit, placeFits } from './constraints.ts';
export * from './types.ts';
export { BODY_AREAS, weekCoverage, type BodyAreaId, type CoverageInput, type WeekCoverage } from './coverage.ts';
export { replan, FALLBACK_MIN, type ReplanOffer, type ReplanRequest } from './replan.ts';
