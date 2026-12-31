import {
  blockDaysAhead,
  focusRun,
  getAvailability,
  practisedDays,
  stepNow,
  type JourneyFocus,
  type JourneyRun,
  type PlannedSession,
  type PlannedSnack,
  type PracticeBlock,
  type PracticeSet,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';

export interface JourneyData {
  runs: JourneyRun[];
  sets: PracticeSet[];
  blocks: PracticeBlock[];
  sessions: PlannedSession[];
}

/** Everything a person's progress on journeys is derived from. */
export async function loadJourneyData(profileId: string): Promise<JourneyData> {
  const of = <T>(table: { where(key: 'profileId'): { equals(id: string): { toArray(): Promise<T[]> } } }) =>
    table.where('profileId').equals(profileId).toArray();
  const [runs, sets, blocks, sessions] = await Promise.all([
    of<JourneyRun>(db.journeyRuns),
    of<PracticeSet>(db.practiceSets),
    of<PracticeBlock>(db.practiceBlocks),
    of<PlannedSession>(db.plannedSessions),
  ]);
  return { runs, sets, blocks, sessions };
}

/** What a goal is measured by: the skill, everything logged, planned practice and the free times. */
export async function loadAimFacts(profileId: string) {
  const [journey, logs, snacks, availability] = await Promise.all([
    loadJourneyData(profileId),
    db.loggedActivities.where('profileId').equals(profileId).toArray(),
    db.plannedSnacks.where('profileId').equals(profileId).toArray(),
    getAvailability(db, profileId),
  ]);
  return { ...journey, logs, snacks, windows: availability?.windows ?? [] };
}

/** The open step of the journey in focus, for the planner (#177); none at a fork, when finished or without a journey. */
export function journeyFocusFrom(
  data: JourneyData & { snacks: readonly PlannedSnack[] },
  profileId: string,
  today: string,
): JourneyFocus | undefined {
  const focus = focusRun({ journeys, ...data, exercises: exerciseLibrary });
  const step = stepNow(focus?.progress)?.step;
  if (!focus || !step) return undefined;
  const days = (list: string[]) => [...new Set(list.map((x) => x.slice(0, 10)))].sort();
  return {
    profileId,
    journeyId: focus.journey.id,
    journeyName: focus.journey.name,
    exerciseId: step.exerciseId,
    practisedOn: practisedDays(step.exerciseId, data.sets, data.blocks),
    snacksOn: days(data.snacks.filter((s) => s.exerciseId === step.exerciseId).map((s) => s.on)),
    blockOn: blockDaysAhead(step.exerciseId, data.blocks, today),
  };
}

/** `today`: a planned snack of an earlier day that did not happen is simply gone. */
export async function loadJourneyFocus(profileId: string, today: string): Promise<JourneyFocus | undefined> {
  const [data, snacks] = await Promise.all([
    loadJourneyData(profileId),
    db.plannedSnacks.where('profileId').equals(profileId).toArray(),
  ]);
  return journeyFocusFrom({ ...data, snacks: snacks.filter((s) => s.on >= today) }, profileId, today);
}
