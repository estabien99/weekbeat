import type { TFunction } from 'i18next';
import { shortName } from './shortName.ts';
import {
  MAX_MARK,
  addHobby,
  collectProgress,
  addDays,
  dayWith,
  endOfNumber,
  isMastered,
  isPaused,
  journeyProgress,
  markStep,
  plugInJourney,
  rhythmPathOf,
  saveCollectGoal,
  setAim,
  setMark,
  weeksTo,
  type Aim,
  type AimKind,
  type CollectGoal,
  type Id,
  type IsoDate,
  type JourneyRun,
  type Lang,
  type LoggedActivity,
  type PastAim,
  type Profile,
  type TimeWindow,
  type YearUnit,
} from '../core/index.ts';
import type { WeekbeatDB } from '../core/model/db.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { goalActivities, goalName } from './bigGoal.ts';
import type { JourneyData } from './journeyData.ts';
import { ACTIVITY, CATEGORY } from './band.ts';
import { collectInput, collectName, typedAmount, yearFilter } from './collect.ts';
import { poolJourney } from './surpriseJourney.ts';

/** The page of the goal in front (#288), and the questions of the setup once more. */
export const AIM_HASH = '#/mein-ziel';
export const QUESTIONS_HASH = '#/fragen';

/** What a number can count: an exercise, or one of these. */
export const NUMBER_UNITS: readonly YearUnit[] = ['sessions', 'days', 'km'];
/** Marks an exercise in the choice of what a number counts. */
export const EXERCISE = 'exercise:';

export const NUMBER_SPANS = ['year', 'day', 'open'] as const;
export type NumberSpan = (typeof NUMBER_SPANS)[number];
/** From this month on a new goal for a year is about the next one. */
const NEXT_YEAR_FROM = 12;
/** The year a new number is for. */
export const numberYear = (today: IsoDate): number =>
  Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= NEXT_YEAR_FROM ? 1 : 0);

/** The answers to "Was willst du?" as the form holds them. */
export interface AimDraft {
  kind: AimKind;
  activityTypeId?: Id;
  journeyId?: Id;
  /** One of `NUMBER_UNITS`, or `EXERCISE` and its id. */
  counts?: string;
  target?: string;
  /** What of it: "" for everything, or a kind or an activity as in `yearFilter`. */
  about?: string;
  /** How long a number has: its `year`, until `until`, or as long as it takes. */
  span?: NumberSpan;
  year?: number;
  /** `day`: the day itself; otherwise "until …". */
  until?: IsoDate;
  name?: string;
  with?: string;
  lookAgainOn?: IsoDate;
  /** `skill`: how much in one go they want, as typed; empty for none (#372). */
  mark?: string;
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
  /** Free times, where the long outing has to fit in. */
  windows?: readonly TimeWindow[];
}

/** Whether the skill can be done, and as much of it as the person set out to do (#372). */
function isLearned(aim: Aim, facts: AimFacts): boolean {
  const journey = aim.kind === 'skill' ? journeys.find((j) => j.id === aim.journeyId) : undefined;
  const run = journey && facts.runs.find((r) => r.journeyId === journey.id);
  if (!journey || !run) return false;
  return isMastered(journeyProgress({ ...facts, journey, run, exercises: exerciseLibrary }));
}

/** Every four weeks a goal is looked at once, and the question goes away by itself after a week (product choices, #372). */
export const LOOK_EVERY_DAYS = 28;
const LOOK_STAYS_DAYS = 7;

/** Whether to ask if the goal still fits: from the day they set for it, then every four weeks after the last look. */
function looksAgain({ kind, since, lookAgainOn, lookedOn }: Aim, today: IsoDate): boolean {
  if (lookAgainOn && lookAgainOn > today) return false;
  const daysSince = (d: IsoDate) => Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000);
  if (lookAgainOn && daysSince(lookAgainOn) < LOOK_STAYS_DAYS) return true;
  // "Just my week" asks for nothing, so there is nothing to look at.
  if (kind === 'open' || kind === 'week') return false;
  const days = daysSince([since, lookAgainOn ?? '', lookedOn ?? ''].sort().at(-1)!);
  return days >= LOOK_EVERY_DAYS && days % LOOK_EVERY_DAYS < LOOK_STAYS_DAYS;
}

/** Sessions of the last four weeks, for the look at the goal. */
export const sessionsLately = (logs: readonly LoggedActivity[], today: IsoDate): number =>
  logs.filter((l) => {
    const on = l.start.slice(0, 10);
    return !l.mergedIntoId && !l.micro && on > addDays(today, -LOOK_EVERY_DAYS) && on <= today;
  }).length;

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
  return !isPaused(profile, today) && looksAgain(aim, today) ? 'look' : undefined;
}

/** Whether a day of this sport can get a distance, which then steers the long sessions. */
export const mayHaveDistance = (aim: Aim): boolean =>
  aim.kind === 'day' && goalActivities().some((a) => a.id === aim.activityTypeId);

/** What a skill learned in the pool brings into the week. */
export const POOL_SPORT: Id = 'swimming-laps';

/** The sport a draft is about: it joins what the person likes, or it could never be planned. Crawl needs swimming. */
export function sportOf(d: AimDraft | undefined): Id | undefined {
  if (d?.kind === 'sport' || d?.kind === 'day') return d.activityTypeId;
  if (d?.kind === 'number' && !d.counts?.startsWith(EXERCISE) && d.about?.startsWith(ACTIVITY))
    return d.about.slice(ACTIVITY.length);
  const journey = d?.kind === 'skill' ? journeys.find((j) => j.id === d.journeyId) : undefined;
  return journey && poolJourney(journey) ? POOL_SPORT : undefined;
}

/** What a number counts, how much and how long, as the form holds it. */
function numberDraft(goal: CollectGoal, until: IsoDate | undefined): Partial<AimDraft> {
  const target = String(goal.target);
  const span = goal.kind === 'year' ? 'year' : until ? 'day' : 'open';
  if (goal.kind === 'number') return { counts: EXERCISE + goal.exerciseId, target, span };
  const [activity, category] = [goal.activityTypeIds?.[0], goal.categories?.[0]];
  const about = activity ? ACTIVITY + activity : category ? CATEGORY + category : '';
  return { counts: goal.unit, target, about, span, ...(goal.kind === 'year' ? { year: goal.year } : {}) };
}

/** The form filled in with a goal; `runs` know how much of a skill the person wants. */
export function draftOf(aim: Aim, profile: Profile, runs: readonly JourneyRun[] = []): AimDraft {
  const number = profile.collectGoals?.find((g) => g.id === aim.collectId);
  const { kind, activityTypeId, journeyId, until, name, lookAgainOn, with: who } = aim;
  const mark = runs.find((r) => r.journeyId === journeyId)?.mark;
  return {
    kind,
    ...(activityTypeId ? { activityTypeId } : {}),
    ...(journeyId ? { journeyId } : {}),
    ...(kind === 'skill' && mark ? { mark: String(mark) } : {}),
    ...(number ? numberDraft(number, until) : {}),
    ...(until ? { until } : {}),
    ...(name ? { name } : {}),
    ...(lookAgainOn ? { lookAgainOn } : {}),
    ...(who ? { with: who } : {}),
  };
}

/** What a draft still needs before it is a goal. */
export function missingIn(d: AimDraft): 'activity' | 'journey' | 'mark' | 'collectTarget' | 'aimDay' | undefined {
  if (d.kind === 'sport' && !d.activityTypeId) return 'activity';
  if (d.kind === 'skill' && !d.journeyId) return 'journey';
  if (d.kind === 'skill' && d.mark?.trim() && !(typedAmount(d.mark) >= 1 && typedAmount(d.mark) <= MAX_MARK))
    return 'mark';
  if (d.kind === 'number' && !(typedAmount(d.target ?? '') >= 1)) return 'collectTarget';
  return (d.kind === 'day' || (d.kind === 'number' && d.span === 'day')) && !d.until ? 'aimDay' : undefined;
}

/** What a draft counts, as a goal that adds up; `target` is 0 until there is a whole amount. */
export function numberOf(d: AimDraft, today: IsoDate, { id, since }: { id: Id; since: IsoDate }): CollectGoal {
  const typed = typedAmount(d.target ?? '');
  const target = typed >= 1 ? typed : 0;
  const counts = d.counts ?? NUMBER_UNITS[0]!;
  if (counts.startsWith(EXERCISE))
    return { id, kind: 'number', exerciseId: counts.slice(EXERCISE.length), target, since };
  const what = { id, unit: counts as YearUnit, target, ...yearFilter(d.about ?? '') };
  return d.span === 'year'
    ? { ...what, kind: 'year', year: d.year ?? numberYear(today) }
    : { ...what, kind: 'total', since };
}

/**
 * Saves what the goal counts. A new number counts from today, or its whole year. One that is changed goes on, whatever
 * its new amount, sport or end, so what the person did stays; only another unit starts anew.
 */
async function numberFor(
  db: WeekbeatDB,
  profile: Profile,
  d: AimDraft,
  today: IsoDate,
  old: { goal: CollectGoal; since: IsoDate } | undefined,
): Promise<CollectGoal> {
  const counts = d.counts ?? NUMBER_UNITS[0]!;
  const same = old && numberDraft(old.goal, undefined).counts === counts ? old : undefined;
  const goal = numberOf(d, today, {
    id: same?.goal.id ?? crypto.randomUUID(),
    since: !same ? today : same.goal.kind === 'year' ? same.since : same.goal.since,
  });
  await saveCollectGoal(db, profile.id, goal, today);
  return goal;
}

/** Whether the set list still belongs to the goal after a change. */
const keepsSongs = (old: Aim | undefined, d: AimDraft): boolean =>
  !!old?.songs &&
  old.kind === d.kind &&
  (d.kind !== 'skill' || old.journeyId === d.journeyId) &&
  ((d.kind !== 'sport' && d.kind !== 'day') || old.activityTypeId === d.activityTypeId);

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
    const about = kind === 'number' ? undefined : sportOf(d);
    const sport = sportOf(d);
    if (sport) await addHobby(db, profileId, sport);
    const journey = kind === 'skill' ? journeys.find((j) => j.id === d.journeyId) : undefined;
    if (journey && old?.journeyId !== journey.id)
      await plugInJourney(db, profileId, journey.id, today, rhythmPathOf(journey, profile.hobbies));
    if (journey && markStep(journey))
      await setMark(db, profileId, journey.id, d.mark?.trim() ? typedAmount(d.mark) : undefined);
    const counted = profile.collectGoals?.find((g) => g.id === old?.collectId);
    const number =
      kind === 'number'
        ? await numberFor(db, profile, d, today, counted && { goal: counted, since: adopted!.since })
        : undefined;
    // A number for a year ends with it; one without an end has none.
    const until = !number ? d.until : d.span === 'open' ? undefined : endOfNumber(number, d.until);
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
        ...(until ? { until } : {}),
        ...(d.with ? { with: d.with } : {}),
        ...(d.lookAgainOn ? { lookAgainOn: d.lookAgainOn } : {}),
        ...(adopted?.lookedOn ? { lookedOn: adopted.lookedOn } : {}),
        // Another day has not happened yet.
        ...(adopted?.went && adopted.until === until ? { went: adopted.went } : {}),
        ...(about ? { activityTypeId: about } : {}),
        ...(journey ? { journeyId: journey.id } : {}),
        ...(number ? { collectId: number.id } : {}),
        // Another kind of goal, sport or skill needs other songs; a new amount keeps those that are done (#347).
        ...(keepsSongs(adopted, d) ? { songs: adopted!.songs! } : {}),
        ...(kind === 'day' ? keeps : {}),
      },
      today,
      before,
    );
  });
}
