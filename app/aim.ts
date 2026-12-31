import type { TFunction } from 'i18next';
import { shortName } from './shortName.ts';
import {
  addHobby,
  collectProgress,
  dayWith,
  journeyProgress,
  plugInJourney,
  rhythmPathOf,
  saveCollectGoal,
  setAim,
  weeksTo,
  type Aim,
  type AimKind,
  type CollectGoal,
  type Id,
  type IsoDate,
  type Lang,
  type LoggedActivity,
  type PastAim,
  type Profile,
  type YearUnit,
} from '../core/index.ts';
import type { WeekbeatDB } from '../core/model/db.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { goalActivities, goalName } from './bigGoal.ts';
import type { JourneyData } from './journeyData.ts';
import { collectInput, collectName, typedAmount } from './collect.ts';

/** The page of the goal in front (#288), and the questions of the setup once more. */
export const AIM_HASH = '#/mein-ziel';
export const QUESTIONS_HASH = '#/fragen';

/** What a number can count: an exercise, or one of these. */
export const NUMBER_UNITS: readonly YearUnit[] = ['sessions', 'days', 'km'];
/** Marks an exercise in the choice of what a number counts. */
export const EXERCISE = 'exercise:';

/** The answers to "Was willst du?" as the form holds them. */
export interface AimDraft {
  kind: AimKind;
  activityTypeId?: Id;
  journeyId?: Id;
  /** One of `NUMBER_UNITS`, or `EXERCISE` and its id. */
  counts?: string;
  target?: string;
  /** `day`: the day itself; otherwise "until …". */
  until?: IsoDate;
  name?: string;
  with?: string;
  lookAgainOn?: IsoDate;
}

/**
 * The goal that leads: the one the person put in front. While there is none, or they don't know yet, a big goal from its
 * own page leads; it gets an id only when something is done with it. A day says what its distance says (#321).
 */
export function leadingAim(profile: Profile): Aim | undefined {
  const { aim, bigGoal: big } = profile;
  if (aim && aim.kind !== 'open') return aim.kind === 'day' && big ? dayWith(aim, big) : aim;
  return big ? dayWith({ id: 'big', kind: 'day', since: big.since, bigGoal: big }, big) : aim;
}

/** A big goal that steers the weeks next to another goal in front. */
export const besides = (profile: Profile): Aim | undefined =>
  profile.aim && profile.aim.kind !== 'day' && profile.aim.kind !== 'open'
    ? leadingAim({ ...profile, aim: undefined })
    : undefined;

const sportName = (id: Id | undefined, lang: Lang) => activityCatalogue.find((a) => a.id === id)?.name[lang];

/** "Seerunde", "Besser werden: Tennis", "Handstand lernen": the goal in a few words. */
export function aimTitle(aim: Aim & Pick<PastAim, 'collectGoal'>, profile: Profile, t: TFunction, lang: Lang): string {
  if (aim.name) return aim.name;
  const big = aim.bigGoal ?? (profile.aim?.id === aim.id && aim.kind === 'day' ? profile.bigGoal : undefined);
  if (big) return goalName(big, lang);
  const number = aim.collectGoal ?? profile.collectGoals?.find((g) => g.id === aim.collectId);
  if (number) return collectName(t, lang, number);
  const what =
    aim.kind === 'skill'
      ? journeys.find((j) => j.id === aim.journeyId)?.name[lang]
      : sportName(aim.activityTypeId, lang);
  return what ? t(`aim.title.${aim.kind}`, { what: shortName(what) }) : t(`aim.kinds.${aim.kind}.name`);
}

/** How long it still is, until when and with whom. */
export function aimWhen(aim: Aim, t: TFunction, today: IsoDate, date: (iso: IsoDate) => string): string[] {
  const { until } = aim;
  return [
    ...(until && until >= today
      ? [
          aim.kind !== 'day'
            ? t('aim.until', { date: date(until) })
            : until === today
              ? t('bigGoal.line.today')
              : weeksTo({ date: until }, today) > 0
                ? t('bigGoal.line.weeks', { count: weeksTo({ date: until }, today) })
                : t('bigGoal.line.thisWeek'),
        ]
      : []),
    ...(aim.with ? [t('aim.with', { who: aim.with })] : []),
  ];
}

export interface AimFacts extends JourneyData {
  logs: readonly LoggedActivity[];
}

/** Whether the skill can be done: all its steps, or those before it splits into directions. */
function isLearned(aim: Aim, facts: AimFacts): boolean {
  const journey = aim.kind === 'skill' ? journeys.find((j) => j.id === aim.journeyId) : undefined;
  const run = journey && facts.runs.find((r) => r.journeyId === journey.id);
  if (!journey || !run) return false;
  const { finished, atFork } = journeyProgress({ ...facts, journey, run, exercises: exerciseLibrary });
  return finished || !!atFork;
}

/** Why to look at the goal again: its day is over, its number is reached or its skill learned, or the agreed day has come. Else nothing. */
export function aimDue(
  aim: Aim,
  profile: Profile,
  today: IsoDate,
  facts: AimFacts,
): 'over' | 'reached' | 'look' | undefined {
  const number = aim.collectId && profile.collectGoals?.find((g) => g.id === aim.collectId);
  if (number && collectProgress(number, collectInput(profile, today, { ...facts, blocks: [] })).reached)
    return 'reached';
  if (isLearned(aim, facts)) return 'reached';
  if (aim.until && aim.until < today) return 'over';
  return aim.lookAgainOn && aim.lookAgainOn <= today ? 'look' : undefined;
}

/** Whether a day of this sport can get a distance, which then steers the long sessions. */
export const mayHaveDistance = (aim: Aim): boolean =>
  aim.kind === 'day' && goalActivities().some((a) => a.id === aim.activityTypeId);

/** The form filled in with a goal. */
export function draftOf(aim: Aim, profile: Profile): AimDraft {
  const number = profile.collectGoals?.find((g) => g.id === aim.collectId);
  const { kind, activityTypeId, journeyId, until, name, lookAgainOn, with: who } = aim;
  return {
    kind,
    ...(activityTypeId ? { activityTypeId } : {}),
    ...(journeyId ? { journeyId } : {}),
    ...(number
      ? { counts: number.kind === 'number' ? EXERCISE + number.exerciseId : number.unit, target: String(number.target) }
      : {}),
    ...(until ? { until } : {}),
    ...(name ? { name } : {}),
    ...(lookAgainOn ? { lookAgainOn } : {}),
    ...(who ? { with: who } : {}),
  };
}

/** What a draft still needs before it is a goal. */
export function missingIn(d: AimDraft): 'activity' | 'journey' | 'collectTarget' | 'aimDay' | undefined {
  if (d.kind === 'sport' && !d.activityTypeId) return 'activity';
  if (d.kind === 'skill' && !d.journeyId) return 'journey';
  if (d.kind === 'number' && !(typedAmount(d.target ?? '') >= 1)) return 'collectTarget';
  return d.kind === 'day' && !d.until ? 'aimDay' : undefined;
}

/** A number the person typed counts from today; one that is unchanged keeps what it has. */
async function numberFor(
  db: WeekbeatDB,
  profile: Profile,
  d: AimDraft,
  today: IsoDate,
  old: CollectGoal | undefined,
): Promise<Id> {
  const target = typedAmount(d.target ?? '');
  const counts = d.counts ?? NUMBER_UNITS[0]!;
  const same = old && draftOf({ id: '', kind: 'number', since: today, collectId: old.id }, profile).counts === counts;
  const id = same ? old.id : crypto.randomUUID();
  const goal: CollectGoal = same
    ? { ...old, target }
    : counts.startsWith(EXERCISE)
      ? { id, kind: 'number', exerciseId: counts.slice(EXERCISE.length), target, since: today }
      : { id, kind: 'total', unit: counts as YearUnit, target, since: today };
  await saveCollectGoal(db, profile.id, goal, today);
  return id;
}

/**
 * Puts what the form says in front: a new goal, or changes to `old`. A sport joins what the person likes, a skill starts
 * its steps, a number starts to count. No session moves, and the weekly goal stays.
 */
export async function saveAim(
  db: WeekbeatDB,
  profileId: Id,
  d: AimDraft,
  today: IsoDate,
  { old, before }: { old?: Aim; before?: 'waits' | 'over' } = {},
): Promise<void> {
  await db.transaction('rw', db.profiles, db.journeyRuns, db.pathEnrollments, async () => {
    const profile = (await db.profiles.get(profileId))!;
    const adopted = old?.id === 'big' ? { ...old, id: crypto.randomUUID() } : old;
    // A big goal from before takes its place first, so it can change, wait or end like any other.
    const front = leadingAim(profile);
    if (front?.id === 'big')
      await setAim(db, profileId, { ...front, id: old ? adopted!.id : crypto.randomUUID() }, today);
    const kind = d.kind;
    const about = kind === 'sport' || kind === 'day' ? d.activityTypeId : undefined;
    if (about) await addHobby(db, profileId, about);
    const journey = kind === 'skill' ? journeys.find((j) => j.id === d.journeyId) : undefined;
    if (journey && old?.journeyId !== journey.id)
      await plugInJourney(db, profileId, journey.id, today, rhythmPathOf(journey));
    const collectId =
      kind === 'number'
        ? await numberFor(
            db,
            profile,
            d,
            today,
            profile.collectGoals?.find((g) => g.id === old?.collectId),
          )
        : undefined;
    // The distance belongs to one sport and one day; only with both unchanged it stays as it is.
    const big = profile.bigGoal;
    const keeps =
      adopted && kind === 'day' && big && big.activityTypeId === about && d.until !== undefined
        ? { bigGoal: { ...big, date: d.until, name: d.name?.trim() || undefined } }
        : { bigGoal: undefined };
    await setAim(
      db,
      profileId,
      {
        id: adopted?.id ?? crypto.randomUUID(),
        kind,
        since: adopted?.since ?? today,
        ...(d.name ? { name: d.name } : {}),
        ...(d.until ? { until: d.until } : {}),
        ...(d.with ? { with: d.with } : {}),
        ...(d.lookAgainOn ? { lookAgainOn: d.lookAgainOn } : {}),
        ...(about ? { activityTypeId: about } : {}),
        ...(journey ? { journeyId: journey.id } : {}),
        ...(collectId ? { collectId } : {}),
        ...(kind === 'day' ? keeps : {}),
      },
      today,
      before,
    );
  });
}
