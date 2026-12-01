import { pausePeriods } from '../game/state.ts';
import { matchesSuggestion } from '../knowledge.ts';
import { mergedSessions } from '../model/merge.ts';
import type {
  ActivityType,
  IsoDate,
  LoggedActivity,
  Path,
  PathEnrollment,
  PathStep,
  PlannedSession,
  PracticeBlock,
  Profile,
} from '../model/types.ts';
import { toIsoDate } from '../week.ts';

export type StepState = 'done' | 'now' | 'next';

export interface StepProgress {
  step: PathStep;
  state: StepState;
  /** Day the step was met. */
  doneOn?: IsoDate;
  /** `days` goals: weeks met since the step opened, and this week's matching days (current step only). */
  weeksMet?: number;
  thisWeek?: { days: number; target: number };
}

export interface PathProgress {
  path: Path;
  steps: StepProgress[];
  /** Index of the step the person is on; undefined when every step is done. */
  current?: number;
  finished: boolean;
}

export interface PathInput {
  enrollment: PathEnrollment;
  path: Path;
  profile: Profile;
  logs: readonly LoggedActivity[];
  planned?: readonly PlannedSession[];
  catalogue: readonly ActivityType[];
  blocks: readonly PracticeBlock[];
  today: IsoDate;
}

const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return toIsoDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n));
};
const mondayOf = (d: IsoDate): IsoDate => {
  const x = new Date(`${d}T12:00`);
  return addDays(d, -((x.getDay() + 6) % 7));
};

/**
 * A person's progress on a path, derived from their logs and blocks; nothing is stored. Steps are met in order;
 * the next step opens the day after one is met. A week without enough sessions loses nothing, paused days
 * (pause mode, health check) don't count. Same inputs, same progress.
 */
export function pathProgress(input: PathInput): PathProgress {
  const { enrollment, path, profile, today } = input;
  const end = enrollment.endedOn && enrollment.endedOn < today ? enrollment.endedOn : today;
  const pauses = pausePeriods(profile, today);
  const paused = (d: IsoDate) => pauses.some((p) => p.from <= d && d <= p.to);
  const activities = new Map(input.catalogue.map((a) => [a.id, a]));

  // Days with a counted session, per activity, inside the enrollment.
  const sessionDays = mergedSessions(
    input.logs.filter((l) => l.profileId === profile.id),
    input.planned ?? [],
  ).flatMap((s) => {
    const day = s.primary.start.slice(0, 10);
    const activity = activities.get(s.primary.activityTypeId);
    return day >= enrollment.startedOn && day <= end && !paused(day) && activity ? [{ day, activity }] : [];
  });
  const retests = input.blocks
    .filter((b) => b.profileId === profile.id && b.retest)
    .map((b) => b.retest!.on)
    .filter((d) => d <= end)
    .sort();

  const steps: StepProgress[] = [];
  let opens: IsoDate | undefined = enrollment.startedOn;
  for (const step of path.steps) {
    if (opens === undefined) {
      steps.push({ step, state: 'next' });
      continue;
    }
    const from: IsoDate = opens;
    if (step.goal.kind === 'block') {
      const doneOn = retests.find((d) => d >= from);
      steps.push(doneOn ? { step, state: 'done', doneOn } : { step, state: 'now' });
      opens = doneOn ? addDays(doneOn, 1) : undefined;
      continue;
    }
    const goal = step.goal;
    const days = [
      ...new Set(
        sessionDays
          .filter((s) => s.day >= from && matchesSuggestion(s.activity, goal))
          .map((s) => s.day)
          .sort(),
      ),
    ];
    let weeksMet = 0;
    let doneOn: IsoDate | undefined;
    for (let w = mondayOf(from); w <= end && !doneOn; w = addDays(w, 7)) {
      const inWeek = days.filter((d) => d >= w && d < addDays(w, 7));
      if (inWeek.length < goal.days) continue;
      weeksMet += 1;
      if (weeksMet >= goal.weeks) doneOn = inWeek[goal.days - 1];
    }
    if (doneOn) {
      steps.push({ step, state: 'done', doneOn, weeksMet });
      opens = addDays(doneOn, 1);
    } else {
      const week = mondayOf(today);
      const thisWeek = days.filter((d) => d >= week && d < addDays(week, 7)).length;
      steps.push({ step, state: 'now', weeksMet, thisWeek: { days: thisWeek, target: goal.days } });
      opens = undefined;
    }
  }
  const current = steps.findIndex((s) => s.state === 'now');
  return { path, steps, ...(current >= 0 ? { current } : {}), finished: current < 0 };
}
