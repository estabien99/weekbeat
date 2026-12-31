import { awayDays, windowsOfWeek } from '../model/otherWeek.ts';
import { lighterWeek } from '../model/remix.ts';
import type {
  ActivityType,
  Effort,
  Id,
  IsoDate,
  Membership,
  MuscleGroup,
  Place,
  PlannedSession,
  Profile,
} from '../model/types.ts';
import { distanceOf } from '../model/merge.ts';
import { forNumberIn } from './pace.ts';
import { DAY_MIN, type Interval, dayIndexOf, hhmmToMin, minuteOfWeek } from './time.ts';
import { isStretching } from '../workouts/index.ts';
import { travelTo } from './workBreak.ts';
import type { Candidate, PlanInput } from './types.ts';

/** A session that already happened or is fixed this week (anchor, log, or a pick of this run). */
export interface Done {
  /** Undefined when the id is not in the catalogue: it still blocks time and counts as a session. */
  activity?: ActivityType;
  start: number;
  durationMin: number;
  /** Kilometres, when known (#210). */
  distanceKm?: number;
  /** On the way to a big goal (#230). */
  effort?: Effort;
  travelMin: number;
  programmeId?: Id;
  /** The day of an own plan it is. */
  planDay?: string;
  /** Where it happens or happened: visits count toward check-in limits. */
  placeId?: Id;
  /** Muscle groups it works: a built-in workout's exercises, else the activity's own (sourced) groups. */
  worked?: MuscleGroup[];
  /** Exercises of a built-in workout picked in this run. */
  exerciseIds?: Id[];
  /** Picked in this run, and not part of a programme: its length must not change the length of the next pick. */
  picked?: true;
}

/** Free time; `workBreak` when it is a break at work. */
export interface Stretch extends Interval {
  workBreak?: true;
}

/** One person's week as the planner sees it, in week minutes. */
export interface ProfileWeek {
  profile: Profile;
  windows: Stretch[];
  /** Days (0 = Monday) away from home and the usual places. */
  away: ReadonlySet<number>;
  /** Half the goals this week, so half the minutes too. */
  quiet: boolean;
  busy: Interval[];
  /** This week. */
  done: Done[];
  /** Logs before this week (recovery gaps, deload). */
  past: Done[];
  /** Sessions and logs on the day before and the day after this week: they keep hard days apart, nothing else. */
  nextDoor: Done[];
  /** How often each activity had its turn in the last `TURN_WEEKS` weeks: done, or planned and not done. */
  turns: Map<Id, number>;
  /** Sessions the number in front needs this week (#347). */
  forNumber: number;
  membershipIds: Set<Id>;
  /** The person's own memberships (check-in limits). */
  memberships: Membership[];
  places: Map<Id, Place>;
  /** Sessions the person let go, missed or moved this week: never proposed again at the same time. */
  declined: { activityId: Id; start: number }[];
}

/** Weeks the person's activities take turns over (a product choice, not a training rule). */
export const TURN_WEEKS = 4;

/** Session statuses that block time and count toward goals. */
export const COUNTING: ReadonlySet<string> = new Set(['proposed', 'accepted', 'done']);

export function endOf(d: Pick<Done, 'start' | 'durationMin'>): number {
  return d.start + d.durationMin;
}

/** Time a session takes out of the day, travel there and back included. */
export function occupied(d: Pick<Done, 'start' | 'durationMin' | 'travelMin'>): Interval {
  return { start: d.start - d.travelMin, end: d.start + d.durationMin + d.travelMin };
}

export function buildWeek(profile: Profile, input: PlanInput): ProfileWeek {
  const { weekStart } = input;
  const byId = new Map(input.catalogue.map((a) => [a.id, a]));
  const places = new Map(input.places.map((p) => [p.id, p]));
  const avail = input.availability.filter((a) => a.profileId === profile.id);

  const usual = avail.flatMap((a) => a.windows);
  const windows = windowsOfWeek(profile, usual, weekStart)
    .map((w) => ({
      start: (w.day - 1) * DAY_MIN + hhmmToMin(w.from),
      end: (w.day - 1) * DAY_MIN + hhmmToMin(w.to),
      ...(w.workBreak ? { workBreak: w.workBreak } : {}),
    }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const busy = avail
    .flatMap((a) => a.busy)
    .map((b) => ({ start: minuteOfWeek(b.start, weekStart), end: minuteOfWeek(b.end, weekStart) }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  // The app passes every saved session; only this week's count toward this week (and block its time).
  const thisWeek = (iso: string) => {
    const m = minuteOfWeek(iso, weekStart);
    return m >= 0 && m < 7 * DAY_MIN;
  };
  const counting = input.anchors.filter((s) => s.profileId === profile.id && COUNTING.has(s.status));
  const anchors = counting.filter((s) => thisWeek(s.start));
  const anchorIds = new Set(anchors.map((s) => s.id));
  const exercises = new Map((input.exercises ?? []).map((e) => [e.id, e]));
  const workedBy = (s: Pick<PlannedSession, 'activityTypeId' | 'workout'>): MuscleGroup[] =>
    s.workout && !isStretching(s.workout)
      ? [...new Set(s.workout.exerciseIds.flatMap((id) => exercises.get(id)?.primary ?? []))]
      : ((byId.get(s.activityTypeId)?.muscleGroups ?? []) as MuscleGroup[]);
  const inBreak = (m: number) => windows.some((w) => w.workBreak && w.start <= m && m < w.end);
  // The kilometres of a session: from any of its logs, whatever source knew them.
  const groupKm = (primaryId: Id) =>
    distanceOf(input.logs.filter((l) => l.id === primaryId || l.mergedIntoId === primaryId));
  const loggedKm = (plannedId: Id) => {
    const log = input.logs.find((l) => l.plannedSessionId === plannedId);
    return log && groupKm(log.mergedIntoId ?? log.id);
  };
  const fromAnchor = (s: PlannedSession): Done => ({
    activity: byId.get(s.activityTypeId),
    worked: workedBy(s),
    start: minuteOfWeek(s.start, weekStart),
    durationMin: s.durationMin,
    distanceKm: loggedKm(s.id) ?? (s.status === 'done' ? undefined : s.distanceKm),
    effort: s.effort,
    travelMin: travelTo(s.placeId ? places.get(s.placeId) : undefined, inBreak(minuteOfWeek(s.start, weekStart))),
    programmeId: s.programmeId,
    planDay: s.planDay?.name,
    placeId: s.placeId,
  });
  // A log of a planned anchor is the same session; merged logs count through the session they were merged into.
  const logs: Done[] = input.logs
    .filter((l) => l.profileId === profile.id && !l.mergedIntoId)
    .filter((l) => !(l.plannedSessionId && anchorIds.has(l.plannedSessionId)))
    .map((l) => ({
      activity: byId.get(l.activityTypeId),
      worked: workedBy(l),
      start: minuteOfWeek(l.start, weekStart),
      durationMin: l.durationMin,
      distanceKm: groupKm(l.id),
      travelMin: 0,
      placeId: l.placeId,
    }));
  const inWeek = (d: Done) => d.start >= 0 && d.start < 7 * DAY_MIN;
  const done = [...anchors.map(fromAnchor), ...logs.filter(inWeek)].sort((a, b) => a.start - b.start);
  const past = logs.filter((d) => d.start < 0).sort((a, b) => a.start - b.start);
  // A log does not say how hard a ride was, its planned session does: so both are in here (#284).
  const nextDoor = [
    ...counting.filter((s) => !thisWeek(s.start)).map(fromAnchor),
    ...logs.filter((d) => !inWeek(d)),
  ].filter((d) => [-1, 7].includes(dayIndexOf(d.start)));

  const recently = (start: number) => start < 0 && start >= -TURN_WEEKS * 7 * DAY_MIN;
  const turns = new Map<Id, number>();
  const hadTurn = (id: Id | undefined) => id && turns.set(id, (turns.get(id) ?? 0) + 1);
  for (const d of past) if (recently(d.start)) hadTurn(d.activity?.id);
  for (const s of input.anchors)
    if (
      s.profileId === profile.id &&
      (s.status === 'accepted' || s.status === 'missed' || s.status === 'skipped') &&
      recently(minuteOfWeek(s.start, weekStart))
    )
      hadTurn(s.activityTypeId);

  // Coverage is explicit: a linked membership (e.g. Plus 1) covers only the places that list it.
  const memberships = input.memberships.filter((m) => m.ownerProfileId === profile.id);
  const membershipIds = new Set(memberships.map((m) => m.id));
  const declined = input.anchors
    .filter((s) => s.profileId === profile.id && !COUNTING.has(s.status))
    .map((s) => ({ activityId: s.activityTypeId, start: minuteOfWeek(s.start, weekStart) }));
  const away = new Set([...awayDays(profile, weekStart)].map((d) => d - 1));
  const quiet = !!lighterWeek(profile, weekStart);
  return {
    profile,
    windows,
    away,
    quiet,
    busy,
    done,
    past,
    nextDoor,
    turns,
    forNumber: forNumberIn(profile, weekStart, input),
    membershipIds,
    memberships,
    places,
    declined,
  };
}

export function addPick(week: ProfileWeek, c: Candidate): Done {
  const done: Done = {
    activity: c.activity,
    worked: c.planDay?.worked.length
      ? c.planDay.worked
      : c.workout
        ? c.workout.worked
        : ((c.activity.muscleGroups ?? []) as MuscleGroup[]),
    start: c.start,
    durationMin: c.durationMin,
    distanceKm: c.distanceKm,
    effort: c.effort,
    travelMin: travelTo(c.place, c.workBreak),
    programmeId: c.programme?.id,
    planDay: c.planDay?.name,
    placeId: c.place?.id,
    ...(c.workout ? { exerciseIds: c.workout.exerciseIds } : {}),
    ...(c.programme ? {} : { picked: true as const }),
  };
  week.done.push(done);
  week.done.sort((a, b) => a.start - b.start);
  return done;
}

/** Last day (0 = Monday, may be negative or ≥ 7) the person is paused, or undefined. */
export function pausedThroughDay(profile: Profile, weekStart: IsoDate): number | undefined {
  if (!profile.pausedUntil) return undefined;
  return Math.floor(minuteOfWeek(profile.pausedUntil, weekStart) / DAY_MIN);
}
