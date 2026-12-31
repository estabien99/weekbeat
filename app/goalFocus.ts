import { musclesFor, type Exercise, type MuscleGroup, type Profile } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { knowledgeRules } from '../knowledge/index.ts';
import { leadingAim } from './aim.ts';

const byId = (id: string) => exerciseLibrary.find((e) => e.id === id);
/** Stretches and balance have no dose in a workout, so their muscle groups ask for nothing there. */
const inWorkouts = (e: Exercise) => e.category === 'strength' || e.category === 'core';
/** A muscle group belongs to a skill when at least this share of its steps trains it. */
const SHARE = 1 / 3;

/** Muscle groups that the steps of a skill train, the most frequent first. */
function ofSkill(journeyId: string): MuscleGroup[] {
  const steps = (journeys.find((j) => j.id === journeyId)?.steps ?? [])
    .flatMap((s) => byId(s.exerciseId) ?? [])
    .filter(inWorkouts);
  const times = new Map<MuscleGroup, number>();
  for (const g of steps.flatMap((e) => e.primary)) times.set(g, (times.get(g) ?? 0) + 1);
  return [...times]
    .filter(([, n]) => n >= steps.length * SHARE)
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g);
}

/**
 * The muscle groups workouts should train for the goal in front (#372): those of its sport by the sourced `focus`
 * rules, of its skill by the skill's own steps, or of the exercise it counts. None for goals that name nothing.
 */
export function goalFocus(profile: Profile): MuscleGroup[] {
  const aim = leadingAim(profile);
  if (!aim) return [];
  const skill = aim.kind === 'skill' && aim.journeyId ? ofSkill(aim.journeyId) : [];
  if (skill.length > 0) return skill;
  const number = aim.kind === 'number' ? profile.collectGoals?.find((g) => g.id === aim.collectId) : undefined;
  if (number?.kind === 'number') return byId(number.exerciseId)?.primary ?? [];
  const sport = aim.activityTypeId ?? aim.bigGoal?.activityTypeId ?? number?.activityTypeIds?.[0];
  return sport ? musclesFor(sport, knowledgeRules) : [];
}
