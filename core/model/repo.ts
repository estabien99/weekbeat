import type { WeekbeatDB } from './db.ts';
import type {
  FixedDate,
  ActivityMix,
  Availability,
  Aim,
  BigGoal,
  CollectGoal,
  Equipment,
  GameMode,
  Genre,
  Humour,
  Household,
  Id,
  IsoDate,
  Lang,
  Level,
  Profile,
  TimeWindow,
  PlanStyle,
  WeeklyGoal,
} from './types.ts';
import { goalsChanged, isMix, sessionsAsked, validDistance } from './goals.ts';
import { hobbiesChanged } from './hobbies.ts';
import { MAX_WEEKS, dayWith, weeksTo } from './bigGoal.ts';
import { GENRES, HOME_GEAR, HUMOURS } from './types.ts';
import { toIsoDate } from '../week.ts';

/**
 * Household, profile and availability operations. All writes go through here so that
 * invariants (household membership, valid windows) hold no matter which UI calls them.
 */

export interface NewProfile {
  name: string;
  lang: Lang;
  level: Level;
  goal: WeeklyGoal;
  /** Usual session length in minutes; optional (the planner asks for it when it needs one). */
  sessionMin?: number;
}

export class ValidationError extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateWindow(w: TimeWindow): void {
  if (!Number.isInteger(w.day) || w.day < 1 || w.day > 7) throw new ValidationError('day', 'Day must be 1–7');
  if (!TIME.test(w.from) || !TIME.test(w.to)) throw new ValidationError('time', 'Times must be HH:mm');
  if (w.from >= w.to) throw new ValidationError('time', 'A window must end after it starts');
}

/** Sorted by day and start; overlapping or touching windows on the same day are merged. */
function merged(windows: readonly TimeWindow[]): TimeWindow[] {
  const sorted = [...windows].sort((a, b) => a.day - b.day || a.from.localeCompare(b.from));
  const out: TimeWindow[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && last.day === w.day && w.from <= last.to) {
      if (w.to > last.to) last.to = w.to;
    } else {
      out.push({ ...w });
    }
  }
  return out;
}

/** `w` without the time of `breaks` on its day. */
function without(w: TimeWindow, breaks: readonly TimeWindow[]): TimeWindow[] {
  let rest = [w];
  for (const b of breaks) {
    if (b.day !== w.day) continue;
    rest = rest.flatMap((r) => {
      if (b.to <= r.from || r.to <= b.from) return [r];
      return [...(r.from < b.from ? [{ ...r, to: b.from }] : []), ...(b.to < r.to ? [{ ...r, from: b.to }] : [])];
    });
  }
  return rest;
}

/**
 * Sorted by day and start, with overlapping or touching windows of the same kind merged. Where a work break lies
 * inside other free time, that time is the break.
 */
export function normalizeWindows(windows: TimeWindow[]): TimeWindow[] {
  windows.forEach(validateWindow);
  const breaks = merged(windows.filter((w) => w.workBreak));
  const free = merged(windows.filter((w) => !w.workBreak)).flatMap((w) => without(w, breaks));
  return [...free, ...breaks].sort((a, b) => a.day - b.day || a.from.localeCompare(b.from));
}

/** Answers of the optional planning interview. */
export interface Preferences {
  /** Activity ids from the catalogue. */
  hobbies: Id[];
  sessionMin?: number;
  autoPlan: boolean;
}

function validateSessionMin(n: number | undefined): void {
  if (n !== undefined && (!Number.isInteger(n) || n < 1)) {
    throw new ValidationError('sessionMin', 'Session length must be a positive whole number of minutes');
  }
}

function validateProfile(p: NewProfile): void {
  if (!p.name.trim()) throw new ValidationError('name', 'Name is required');
  if (!Number.isInteger(p.goal.target) || p.goal.target < 1) {
    throw new ValidationError('goal', 'Weekly goal must be a positive whole number');
  }
  validateSessionMin(p.sessionMin);
}

const newId = (): Id => crypto.randomUUID();

/** The app supports one household per device in v0.x. */
export async function getHousehold(db: WeekbeatDB): Promise<Household | undefined> {
  return db.households.toCollection().first();
}

export async function createHousehold(
  db: WeekbeatDB,
  name: string,
  first: NewProfile,
): Promise<{ household: Household; profile: Profile }> {
  if (!name.trim()) throw new ValidationError('household', 'Household name is required');
  validateProfile(first);
  return db.transaction('rw', db.households, db.profiles, db.availability, async () => {
    if (await getHousehold(db)) throw new ValidationError('household', 'A household already exists');
    const householdId = newId();
    const profile = buildProfile(householdId, first);
    const household: Household = {
      id: householdId,
      name: name.trim(),
      memberIds: [profile.id],
      sharedGoals: [],
      gameMode: 'solo',
    };
    await db.households.add(household);
    await db.profiles.add(profile);
    await db.availability.add({ id: newId(), profileId: profile.id, windows: [], busy: [] });
    return { household, profile };
  });
}

function buildProfile(householdId: Id, p: NewProfile): Profile {
  return {
    id: newId(),
    householdId,
    name: p.name.trim(),
    lang: p.lang,
    level: p.level,
    goals: [p.goal],
    hobbies: [],
    limitations: [],
    game: { enabled: true },
    ...(p.sessionMin !== undefined ? { preferredSessionMin: p.sessionMin } : {}),
  };
}

export async function addProfile(db: WeekbeatDB, p: NewProfile): Promise<Profile> {
  validateProfile(p);
  return db.transaction('rw', db.households, db.profiles, db.availability, async () => {
    const household = await getHousehold(db);
    if (!household) throw new ValidationError('household', 'Create the household first');
    const profile = buildProfile(household.id, p);
    await db.profiles.add(profile);
    await db.households.update(household.id, { memberIds: [...household.memberIds, profile.id] });
    await db.availability.add({ id: newId(), profileId: profile.id, windows: [], busy: [] });
    return profile;
  });
}

export async function updateProfile(db: WeekbeatDB, id: Id, p: NewProfile, today: IsoDate): Promise<void> {
  validateProfile(p);
  const existing = await db.profiles.get(id);
  if (!existing) throw new ValidationError('profile', 'Unknown profile');
  // This form only knows a goal for the whole week; one about certain activities (`setGoals`) stays as it is.
  const [first, ...others] = existing.goals;
  const goals =
    first && isMix([first]) ? existing.goals : [{ ...p.goal, ...(first?.lead ? { lead: first.lead } : {}) }, ...others];
  // An empty length field clears the setting (Dexie removes properties updated to undefined).
  await db.profiles.update(id, {
    name: p.name.trim(),
    lang: p.lang,
    level: p.level,
    goals,
    goalHistory: goalsChanged(existing, goals, today),
    preferredSessionMin: p.sessionMin,
  });
}

/** Several goals side by side (#210), replacing all earlier ones; past weeks keep theirs. At most one leads. */
export async function setGoals(db: WeekbeatDB, id: Id, goals: readonly WeeklyGoal[], today: IsoDate): Promise<void> {
  if (goals.length === 0) throw new ValidationError('goal', 'At least one goal is needed');
  for (const g of goals)
    if (!Number.isInteger(g.target) || g.target < 1)
      throw new ValidationError('goal', 'Goal must be a positive number');
  for (const { usual } of goals)
    if (usual && !(validDistance(usual.distanceKm) && Number.isInteger(usual.durationMin) && usual.durationMin >= 1))
      throw new ValidationError('usual', 'The usual round needs kilometres and minutes');
  if (goals.filter((g) => g.lead).length > 1) throw new ValidationError('goal', 'Only one goal can lead');
  await db.transaction('rw', db.profiles, async () => {
    const existing = await db.profiles.get(id);
    if (!existing) throw new ValidationError('profile', 'Unknown profile');
    await db.profiles.update(id, {
      goals: [...goals],
      goalHistory: goalsChanged(existing, goals, today),
      ...(isMix(existing.goals) !== isMix(goals) ? { parkedGoals: existing.goals } : {}),
    });
  });
}

/** Goals that add up a person may have at once: enough to choose from, few enough for the mixer. */
export const MAX_COLLECT_GOALS = 4;
/** The largest amount one may ask for; a typing error, not a plan, beyond that. */
export const MAX_COLLECT_TARGET = 100_000;

/** Saves a goal for a year or a number (#230), a new one or a changed one; nothing planned or done changes. */
export async function saveCollectGoal(db: WeekbeatDB, id: Id, goal: CollectGoal, today: IsoDate): Promise<void> {
  if (!Number.isInteger(goal.target) || goal.target < 1 || goal.target > MAX_COLLECT_TARGET)
    throw new ValidationError('collectTarget', 'The goal must be a whole number from 1');
  await db.transaction('rw', db.profiles, async () => {
    const profile = await db.profiles.get(id);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    const goals = profile.collectGoals ?? [];
    const old = goals.some((g) => g.id === goal.id);
    if (goal.kind === 'year') {
      const now = Number(today.slice(0, 4));
      if (!old && goal.year !== now && goal.year !== now + 1)
        throw new ValidationError('collectYear', 'The year must be this one or the next');
      if (goal.unit === 'days' && goal.target > 366) throw new ValidationError('collectDays', 'A year has 365 days');
    } else if (goal.kind === 'number' && !goal.exerciseId.trim())
      throw new ValidationError('exercise', 'Choose an exercise');
    if (!old && goals.length >= MAX_COLLECT_GOALS)
      throw new ValidationError('collectMany', `At most ${MAX_COLLECT_GOALS} goals at once`);
    await db.profiles.update(id, {
      collectGoals: old ? goals.map((g) => (g.id === goal.id ? goal : g)) : [...goals, goal],
    });
  });
}

/** The goals that ended together with their number, and where each one stood. */
export interface EndedWith {
  front?: Id;
  waiting: { id: Id; at: number }[];
}

/**
 * Ends such a goal; sessions and sets stay. A goal in front or waiting that counts by it is over as well (#322), and
 * none moves up. Goals that are over keep the number, so they can still say what they were.
 */
export async function endCollectGoal(db: WeekbeatDB, id: Id, goalId: Id, today: IsoDate): Promise<EndedWith> {
  return db.transaction('rw', db.profiles, async () => {
    const profile = await db.profiles.get(id);
    const goal = profile?.collectGoals?.find((g) => g.id === goalId);
    if (!profile || !goal) return { waiting: [] };
    const { aim, waitingAims = [], pastAims = [] } = profile;
    const counts = (a: Aim | undefined): a is Aim => a?.collectId === goalId;
    const waiting = waitingAims.flatMap((a, at) => (counts(a) ? [{ id: a.id, at }] : []));
    const left = profile.collectGoals!.filter((g) => g.id !== goalId);
    const still = waitingAims.filter((a) => !counts(a));
    const past = [
      ...pastAims.map((a) => (counts(a) ? { ...a, collectGoal: goal } : a)),
      ...[aim, ...waitingAims].filter(counts).map((a) => ({ ...a, endedOn: today, collectGoal: goal })),
    ];
    // Dexie removes properties updated to undefined.
    await db.profiles.update(id, {
      collectGoals: left.length ? left : undefined,
      aim: counts(aim) ? undefined : aim,
      waitingAims: still.length ? still : undefined,
      pastAims: past.length ? past : undefined,
    });
    return { ...(counts(aim) ? { front: aim.id } : {}), waiting };
  });
}

/** Takes `endCollectGoal` back: the number counts again, and its goals stand where they stood. */
export async function reopenCollectGoal(
  db: WeekbeatDB,
  id: Id,
  goal: CollectGoal,
  { front, waiting }: EndedWith,
  today: IsoDate,
): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    await saveCollectGoal(db, id, goal, today);
    const { aim, waitingAims = [], pastAims = [] } = (await db.profiles.get(id))!;
    const back = new Map<Id, Aim>();
    const past = pastAims.flatMap((a) => {
      if (a.collectId !== goal.id) return [a];
      // The number is back, so nothing has to remember it.
      const { endedOn, ...own } = a;
      delete own.collectGoal;
      if (a.id !== front && !waiting.some((w) => w.id === a.id)) return [{ ...own, endedOn }];
      back.set(a.id, own);
      return [];
    });
    const first = front === undefined ? undefined : back.get(front);
    const list = [...waitingAims];
    for (const { id: aimId, at } of waiting) if (back.has(aimId)) list.splice(at, 0, back.get(aimId)!);
    // Another goal went in front meanwhile: it stays there.
    if (first && aim) list.unshift(first);
    await db.profiles.update(id, {
      aim: aim ?? first,
      waitingAims: list.length ? list : undefined,
      pastAims: past.length ? past : undefined,
    });
  });
}

/** A big goal that lies ahead and can be reached from somewhere; throws with the field that is wrong. */
export function checkBigGoal(goal: Omit<BigGoal, 'since'>, today: IsoDate): void {
  if (!goal.activityTypeId.trim()) throw new ValidationError('activity', 'Choose an activity');
  const km = (n: number) => Number.isFinite(n) && validDistance(n);
  if (!km(goal.distanceKm)) throw new ValidationError('distanceKm', 'Distance must be above 0 km');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(goal.date) || goal.date <= today || weeksTo(goal, today) > MAX_WEEKS)
    throw new ValidationError('bigGoalDate', 'The day must lie ahead, within two years');
  if (!km(goal.from.distanceKm) || !Number.isInteger(goal.from.durationMin) || goal.from.durationMin < 1)
    throw new ValidationError('bigGoalFrom', 'The longest outing needs kilometres and whole minutes');
}

/** What a new, changed or ended distance means for the day in front. */
function dayAlong(
  { pastAims = [] }: Profile,
  front: Aim,
  old: BigGoal | undefined,
  big: BigGoal | undefined,
  today: IsoDate,
): Partial<Profile> {
  const day = old ? dayWith(front, old) : front;
  // Without its distance the day stays.
  if (!big) return { aim: day };
  if (!day.until || day.until >= today) return { aim: dayWith({ ...day, name: undefined }, big) };
  return {
    aim: dayWith({ id: newId(), kind: 'day', since: today }, big),
    pastAims: [...pastAims, { ...day, ...(old ? { bigGoal: old } : {}), endedOn: today }],
  };
}

/**
 * Sets the person's big goal (#230), or ends it; what was planned and done stays as it is. `since` keeps the day of a
 * longest outing that was not entered anew, so that changing the name does not make an old number recent (#258).
 * A day in front goes along with it (#321). Once that day has passed, the next big goal is a new one, and the old one is
 * over.
 */
export async function setBigGoal(
  db: WeekbeatDB,
  id: Id,
  goal: (Omit<BigGoal, 'since'> & { since?: IsoDate }) | undefined,
  today: IsoDate,
): Promise<void> {
  if (goal) checkBigGoal(goal, today);
  const name = goal?.name?.trim();
  await db.transaction('rw', db.profiles, async () => {
    const profile = await db.profiles.get(id);
    if (!profile) throw new ValidationError('profile', 'Unknown profile');
    const big = goal && {
      ...(name ? { name } : {}),
      activityTypeId: goal.activityTypeId,
      distanceKm: goal.distanceKm,
      date: goal.date,
      from: goal.from,
      since: goal.since ?? today,
    };
    const { aim, bigGoal: old } = profile;
    // Dexie removes properties updated to undefined.
    await db.profiles.update(id, {
      bigGoal: big,
      ...(aim?.kind === 'day' ? dayAlong(profile, aim, old, big, today) : {}),
    });
  });
}

/**
 * How much of Weekbeat the person wants to see (#210). "Personal" brings back the goals of the band, the other two the
 * one goal for the whole week; what does not count right now stays parked. Without a band yet the goal stays as it is.
 */
export async function setStyle(db: WeekbeatDB, id: Id, style: PlanStyle, today: IsoDate): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const existing = await db.profiles.get(id);
    if (!existing) throw new ValidationError('profile', 'Unknown profile');
    const band = style === 'personal';
    const parked =
      existing.parkedGoals?.length && isMix(existing.parkedGoals) === band ? existing.parkedGoals : undefined;
    const whole: WeeklyGoal[] = [{ kind: 'sessions', target: Math.min(7, sessionsAsked(existing.goals)) }];
    const goals = isMix(existing.goals) === band ? undefined : (parked ?? (band ? undefined : whole));
    await db.profiles.update(id, {
      style,
      ...(goals ? { goals, parkedGoals: existing.goals, goalHistory: goalsChanged(existing, goals, today) } : {}),
    });
  });
}

/** Household game mode: off, solo or cooperative (competitive comes later). */
export async function setGameMode(db: WeekbeatDB, mode: Exclude<GameMode, 'competitive'>): Promise<void> {
  const household = await getHousehold(db);
  if (!household) throw new ValidationError('household', 'Create the household first');
  await db.households.update(household.id, { gameMode: mode });
}

/** What the household has at home for workouts; an empty list means none. */
export async function setGear(db: WeekbeatDB, gear: readonly Equipment[]): Promise<void> {
  const household = await getHousehold(db);
  if (!household) throw new ValidationError('household', 'Create the household first');
  const known = HOME_GEAR.filter((g) => gear.includes(g));
  if (known.length !== new Set(gear).size) throw new ValidationError('gear', 'Unknown gear');
  await db.households.update(household.id, { gear: known.length > 0 ? known : undefined });
}

/** A person's own game switch; the game state is derived, so switching back on shows everything again. */
export async function setGameEnabled(db: WeekbeatDB, id: Id, enabled: boolean): Promise<void> {
  const existing = await db.profiles.get(id);
  if (!existing) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, { game: { ...existing.game, enabled } });
}

export async function getAvailability(db: WeekbeatDB, profileId: Id): Promise<Availability | undefined> {
  return db.availability.where('profileId').equals(profileId).first();
}

export async function setWindows(db: WeekbeatDB, profileId: Id, windows: TimeWindow[]): Promise<TimeWindow[]> {
  const normalized = normalizeWindows(windows);
  await db.transaction('rw', db.availability, async () => {
    const existing = await getAvailability(db, profileId);
    if (existing) await db.availability.update(existing.id, { windows: normalized });
    else await db.availability.add({ id: newId(), profileId, windows: normalized, busy: [] });
  });
  return normalized;
}

/** Saves the interview answers; an empty length clears it (Dexie removes properties updated to undefined). */
export async function savePreferences(
  db: WeekbeatDB,
  id: Id,
  prefs: Preferences,
  today: IsoDate = toIsoDate(new Date()),
): Promise<void> {
  validateSessionMin(prefs.sessionMin);
  if (prefs.hobbies.some((h) => typeof h !== 'string' || h.trim() === '')) {
    throw new ValidationError('hobbies', 'Hobbies must be activity ids');
  }
  const existing = await db.profiles.get(id);
  if (!existing) throw new ValidationError('profile', 'Unknown profile');
  const mix = existing.activityMix?.filter((m) => prefs.hobbies.includes(m.activityTypeId));
  const hobbies = [...new Set(prefs.hobbies)].sort();
  await db.profiles.update(id, {
    hobbies,
    hobbyHistory: hobbiesChanged(existing, hobbies, today),
    // What is no longer liked has no amount either.
    activityMix: mix?.length ? mix : undefined,
    preferredSessionMin: prefs.sessionMin,
    autoPlan: prefs.autoPlan,
  });
}

/** Dates of the same day and time every week; replaces all earlier ones. Sessions already planned stay. */
export async function setFixedDates(db: WeekbeatDB, id: Id, dates: readonly FixedDate[]): Promise<void> {
  for (const d of dates) {
    if (!d.activityTypeId) throw new ValidationError('activity', 'Choose an activity');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) throw new ValidationError('time', 'Start must be HH:mm');
    if (!Number.isInteger(d.durationMin) || d.durationMin < 1)
      throw new ValidationError('durationMin', 'Session length must be a positive whole number of minutes');
  }
  // A name is optional: without one the date is just a date.
  const rows = dates.map(({ with: who, ...d }) => (who?.trim() ? { ...d, with: who.trimStart() } : d));
  const n = await db.profiles.update(id, { fixedDates: rows.length > 0 ? rows : undefined });
  if (n === 0 && !(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
}

/** How much of each activity the person wants right now, and whether they ride after dark (#134). */
export async function saveActivityMix(
  db: WeekbeatDB,
  id: Id,
  mix: { activityMix: readonly ActivityMix[]; ridesInDark: boolean },
): Promise<void> {
  if (!(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, {
    activityMix: mix.activityMix.length > 0 ? [...mix.activityMix] : undefined,
    ridesInDark: mix.ridesInDark ? true : undefined,
  });
}

/** Adds an activity to what the person likes (e.g. bouldering once there is a place for it). */
export async function addHobby(
  db: WeekbeatDB,
  id: Id,
  activityTypeId: Id,
  today: IsoDate = toIsoDate(new Date()),
): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const existing = await db.profiles.get(id);
    if (!existing) throw new ValidationError('profile', 'Unknown profile');
    const hobbies = [...new Set([...existing.hobbies, activityTypeId])].sort();
    await db.profiles.update(id, { hobbies, hobbyHistory: hobbiesChanged(existing, hobbies, today) });
  });
}

/** How much the app jokes with the person (#138). */
export async function setHumour(db: WeekbeatDB, id: Id, humour: Humour): Promise<void> {
  if (!HUMOURS.includes(humour)) throw new ValidationError('humour', 'Unknown humour');
  if (!(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, { humour });
}

/** Whether the person wants an audience (#395); what it has seen stays, so it is the same one when it comes back. */
export async function setAudience(db: WeekbeatDB, id: Id, on: boolean): Promise<void> {
  if (!(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, { audience: on ? undefined : false });
}

/** The genre of the person's journey song; it changes only how the song sounds. */
export async function setGenre(db: WeekbeatDB, id: Id, genre: Genre): Promise<void> {
  if (!GENRES.includes(genre)) throw new ValidationError('genre', 'Unknown genre');
  if (!(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, { genre });
}
