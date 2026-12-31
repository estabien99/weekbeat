import type { WeekbeatDB } from './db.ts';
import { dayWith } from './bigGoal.ts';
import { ValidationError, checkBigGoal } from './repo.ts';
import type { Aim, AimKind, BigGoal, Id, IsoDate, PastAim, Profile, RegularActivity } from './types.ts';

/**
 * The goal in front (#288, owner decision 29.12.2026): one goal leads, the others wait and keep their place. Setting,
 * swapping or ending one never touches sessions, logs or the weekly goal, so nothing grows by itself and past weeks stay
 * as they were. Only a big day moves something: the one in front stands in `Profile.bigGoal` and steers the weeks, a
 * waiting one keeps its distance with it.
 */

/** Waiting goals a person can keep: enough to remember them, few enough to read (a product choice). */
export const MAX_WAITING_AIMS = 6;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What a kind can't be without. */
const NEEDS: Partial<Record<AimKind, 'activityTypeId' | 'journeyId' | 'collectId'>> = {
  sport: 'activityTypeId',
  skill: 'journeyId',
  number: 'collectId',
};
const FIELD = { activityTypeId: 'activity', journeyId: 'journey', collectId: 'collectTarget' } as const;

function checked(aim: Aim, profile: Profile, today: IsoDate): Aim {
  const need = NEEDS[aim.kind];
  if (need && !aim[need]) throw new ValidationError(FIELD[need], 'This goal says what it is about');
  if (aim.collectId && !profile.collectGoals?.some((g) => g.id === aim.collectId))
    throw new ValidationError('collectTarget', 'Unknown number');
  // A day that was fine when it was set may have passed since.
  const same = [profile.aim, ...(profile.waitingAims ?? [])].find((a) => a?.id === aim.id);
  for (const key of ['until', 'lookAgainOn'] as const) {
    const day = aim[key];
    if (
      day !== undefined &&
      (!DATE.test(day) || (day <= today && day !== same?.[key] && day !== profile.bigGoal?.date))
    )
      throw new ValidationError('aimDay', 'The day must lie ahead');
  }
  if (aim.bigGoal && aim.bigGoal.date > today) checkBigGoal(aim.bigGoal, today);
  const { name, with: who, ...rest } = aim;
  return {
    ...rest,
    ...(name?.trim() ? { name: name.trim() } : {}),
    ...(who?.trim() ? { with: who.trim() } : {}),
  };
}

/** Out of the front: a big day takes its distance along. */
function stepBack({ aim, bigGoal }: Profile): Aim | undefined {
  return aim?.kind === 'day' && bigGoal ? { ...dayWith(aim, bigGoal), bigGoal } : aim;
}

/**
 * A big goal from before there were goals in front (or from its own page): it waits rather than getting lost, unless it
 * is the very one that moves to the front.
 */
const loose = ({ aim, bigGoal }: Profile, today: IsoDate, front?: BigGoal): Aim[] =>
  bigGoal &&
  aim?.kind !== 'day' &&
  bigGoal.date >= today &&
  !(front && front.date === bigGoal.date && front.activityTypeId === bigGoal.activityTypeId)
    ? [{ id: crypto.randomUUID(), kind: 'day', since: bigGoal.since, bigGoal }]
    : [];

const orNone = <T>(rows: T[]): T[] | undefined => (rows.length > 0 ? rows : undefined);

async function change(db: WeekbeatDB, id: Id, to: (p: Profile) => Partial<Profile>): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const profile = await db.profiles.get(id);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    // Dexie removes properties updated to undefined.
    await db.profiles.update(id, to(profile));
  });
}

/**
 * Puts a goal in front: a new one, one that waited, or the one in front with changes. The one before it waits, or is
 * over with `before: 'over'`. A new `day` brings its distance as `bigGoal`, or has none; when the one in front changes
 * without naming `bigGoal`, it keeps its distance.
 */
export function setAim(
  db: WeekbeatDB,
  id: Id,
  aim: Aim,
  today: IsoDate,
  before: 'waits' | 'over' = 'waits',
): Promise<void> {
  return change(db, id, (profile) => {
    const { bigGoal, ...rest } = checked(aim, profile, today);
    const next = rest.kind === 'day' && bigGoal ? dayWith(rest, bigGoal) : rest;
    const same = profile.aim?.id === aim.id;
    const old = same ? undefined : stepBack(profile);
    const waiting = (profile.waitingAims ?? []).filter((a) => a.id !== aim.id);
    // "I don't know yet" is no goal to come back to.
    const goal = old?.kind === 'open' ? undefined : old;
    if (goal && before === 'waits') waiting.unshift(goal);
    if (next.kind === 'day') waiting.push(...loose(profile, today, bigGoal));
    if (waiting.length > MAX_WAITING_AIMS)
      throw new ValidationError('aimMany', `At most ${MAX_WAITING_AIMS} goals can wait`);
    const kept = same && profile.aim?.kind === 'day' && !('bigGoal' in aim);
    const day =
      next.kind === 'day'
        ? kept
          ? {}
          : { bigGoal }
        : // One without a goal in front stays where it is.
          profile.aim?.kind === 'day'
          ? { bigGoal: undefined }
          : {};
    return {
      aim: next,
      waitingAims: orNone(waiting),
      ...(goal && before === 'over' ? { pastAims: [...(profile.pastAims ?? []), { ...goal, endedOn: today }] } : {}),
      ...day,
    };
  });
}

/** Ends a goal, in front or waiting. The next one is the person's choice: none moves up by itself. */
export function endAim(db: WeekbeatDB, id: Id, aimId: Id, today: IsoDate): Promise<void> {
  return change(db, id, (profile) => {
    const front = profile.aim?.id === aimId;
    const aim = front ? stepBack(profile) : profile.waitingAims?.find((a) => a.id === aimId);
    if (!aim) return {};
    const past: PastAim[] = [...(profile.pastAims ?? []), { ...aim, endedOn: today }];
    return front
      ? { aim: undefined, pastAims: past, ...(aim.kind === 'day' ? { bigGoal: undefined } : {}) }
      : { waitingAims: orNone(profile.waitingAims!.filter((a) => a.id !== aimId)), pastAims: past };
  });
}

/** What the person does anyway; replaces all earlier entries. */
export async function setRegulars(db: WeekbeatDB, id: Id, regulars: readonly RegularActivity[]): Promise<void> {
  for (const r of regulars) {
    if (!r.activityTypeId) throw new ValidationError('activity', 'Choose an activity');
    if (r.days.length === 0) throw new ValidationError('day', 'Choose at least one day');
    if (!Number.isInteger(r.durationMin) || r.durationMin < 1)
      throw new ValidationError('durationMin', 'Session length must be a positive whole number of minutes');
  }
  await change(db, id, () => ({
    regulars: orNone(regulars.map((r) => ({ ...r, days: [...new Set(r.days)].sort((a, b) => a - b) }))),
  }));
}
