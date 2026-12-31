import {
  focusRun,
  servesPart,
  type AimPart,
  type JourneyRun,
  type Lang,
  type PlannedSession,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { leadingAim } from './aim.ts';
import { bringsOf, helpsGoal, type Effect, type WeekBar } from './brings.ts';
import { crateOf, type CrateInput, type CrateRecord } from './crate.ts';
import { byWhy, sessionsOf } from './crateWhy.ts';
import { isPlain } from './plain.ts';
import { ROLES } from './stage.ts';

/** A shelf is for flicking through, not a catalogue: every sport is in the list by name. */
const MOST = 10;

/** Plans over a few weeks have a shelf of their own (#351); on the stage they play among the big sessions. */
export const SHELVES = ['plan', ...ROLES] as const;
export type Shelf = (typeof SHELVES)[number];

/** The kind of thing a record is (#342): the place on the stage it plays at, and the shelf it stands on. */
export function roleOf(record: CrateRecord, profile: Pick<Profile, 'hobbies'>): Shelf {
  if (record.kind === 'routine')
    return record.path.kind === 'plan' ? 'plan' : record.path.kind === 'micro' ? 'small' : 'big';
  if (record.kind === 'journey' || record.kind === 'number' || record.kind === 'block') return 'goal';
  if (record.kind !== 'sport') return 'challenge';
  const { category } = record.activity;
  return activityCatalogue.some((a) => a.category === category && profile.hobbies.includes(a.id)) ? 'big' : 'new';
}

const unique = (records: readonly CrateRecord[]) => [...new Map(records.map((r) => [r.id, r])).values()];

/** What could still join, best reasons first; what plays already stands on the stage. */
export function shelvesOf(input: CrateInput): Record<Shelf, CrateRecord[]> {
  const { profile } = input;
  const { you, sport, short, big, together } = crateOf(input);
  const all = unique([...short, ...big, ...together, ...you]);
  const of = (role: Shelf) => all.filter((r) => roleOf(r, profile) === role);
  // Those Weekbeat may suggest first; the others are for people who look for them.
  const sports = sport.filter((r) => r.kind === 'sport' && r.activity.suggest !== 'never');
  const own = sports.filter((r) => roleOf(r, profile) === 'big');
  const other = sports.filter((r) => roleOf(r, profile) === 'new');
  const shelves = {
    plan: byWhy(of('plan'), input),
    big: byWhy([...of('big'), ...own], input),
    small: byWhy(of('small'), input),
    goal: byWhy(of('goal'), input),
    challenge: of('challenge'),
    new: byWhy(other, input),
  };
  // The plain mode has two shelves, and the sports stand on the first.
  if (isPlain(profile))
    return {
      ...shelves,
      big: byWhy([...shelves.big, ...shelves.new], input).slice(0, MOST),
      small: [],
      challenge: [],
      new: [],
    };
  return { ...shelves, big: shelves.big.slice(0, MOST), new: shelves.new.slice(0, MOST) };
}

/** What a record brings, in the same words as the rows of the week: what all of its sessions have in common. */
export function effectsOf(record: CrateRecord, profile: Pick<Profile, 'hobbies'>): Effect[] {
  if (record.kind === 'journey') return ['skill'];
  if (record.kind === 'sport') return bringsOf(profile, record.activity.id);
  // The routine is about nothing else, also where a single way to do it has no number of its own.
  if (record.kind === 'routine') {
    const goals = record.path.steps.map((s) => s.goal);
    if (goals.every((g) => 'categories' in g && g.categories?.join() === 'mobility')) return ['mobility'];
  }
  const [first, ...rest] = sessionsOf(record).map((a) => bringsOf(profile, a.id));
  return (first ?? []).filter((e) => e !== 'fun' && rest.every((r) => r.includes(e)));
}

/** Whether it helps the goal in front, by the same rule as the star in the week. */
export function helpsAim(record: CrateRecord, profile: Profile, bars: readonly WeekBar[]): boolean {
  const aim = leadingAim(profile);
  if (record.kind === 'journey') return aim?.kind === 'skill' && aim.journeyId === record.journey.id;
  const sessions = record.kind === 'sport' ? [record.activity] : sessionsOf(record);
  return sessions.length > 0 && sessions.every((a) => helpsGoal(profile, bars, a.id));
}

/** Whether a record is one of those a bar of the week is about. */
export function onBar(record: CrateRecord, profile: Profile, bar: WeekBar): boolean {
  if (bar.id !== 'sport')
    return (
      effectsOf(record, profile).includes(bar.id) &&
      !(record.kind === 'sport' && record.activity.category === bar.besides)
    );
  const part = { id: 'sport', target: 1, activityTypeId: bar.activityTypeId! } satisfies AimPart;
  return sessionsOf(record).some((a) => servesPart(part, a, knowledgeRules));
}

const nameOf = (id: string, lang: Lang) => exerciseLibrary.find((e) => e.id === id)?.name[lang];

/** The step a record opens next; only what has steps of its own names one. */
export function nextStepOf(
  record: CrateRecord,
  data: {
    runs: readonly JourneyRun[];
    sets: readonly PracticeSet[];
    blocks?: readonly PracticeBlock[];
    sessions?: readonly PlannedSession[];
  },
  lang: Lang,
): string | undefined {
  if (record.kind === 'routine') return record.path.steps[0]?.title[lang];
  if (record.kind !== 'journey') return undefined;
  const { journey } = record;
  // A skill that rests goes on where it was.
  const runs = data.runs
    .filter((r) => r.journeyId === journey.id)
    .map((r): JourneyRun => {
      const awake = { ...r };
      delete awake.resting;
      return awake;
    });
  const known = focusRun({ ...data, journeys, runs, exercises: exerciseLibrary });
  const progress = known?.progress;
  const step = progress ? progress.steps[progress.current ?? -1]?.step : journey.steps[0];
  return step && nameOf(step.exerciseId, lang);
}
