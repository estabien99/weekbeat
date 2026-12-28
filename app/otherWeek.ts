import {
  comesAlong,
  isoWeekday,
  otherWeekOf,
  setSessionStatus,
  startsInTime,
  toIsoDate,
  windowsOfWeek,
  type FixedDate,
  type Id,
  type IsoDateTime,
  type OtherDay,
  type OtherWeek,
  type PlannedSession,
  type Profile,
  type TimeWindow,
  type Weekday,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import {
  DAYS,
  PART_IDS,
  partHours,
  partOf,
  partsOfWindow,
  pieceOf,
  slotOf,
  type Part,
  type Slot,
} from './setupPlan.ts';

/** What the form of "This week is different" (#230) shows and changes. */
export interface OtherWeekDraft {
  slots: Slot[];
  away: Weekday[];
  lighter: boolean | 'some';
}

const slotsOf = (windows: readonly TimeWindow[]): Slot[] => [
  ...new Set(windows.flatMap((w) => partsOfWindow(w).map((p) => slotOf(w.day, p)))),
];

/** Usual times as slots; a fixed date has its slot too, so taking the slot away lets it fall out this week. */
export const usualSlots = (usual: readonly TimeWindow[], fixed: readonly FixedDate[] = []): Slot[] => [
  ...new Set([...slotsOf(usual), ...fixed.map((f) => slotOf(f.day, partOf(f.time)))]),
];

export function draftOf(profile: Profile, usual: readonly TimeWindow[], week: string): OtherWeekDraft {
  const other = otherWeekOf(profile, week);
  const changed = new Set(other?.days.map((d) => d.day));
  const fixed = (profile.fixedDates ?? []).filter((f) => !changed.has(f.day));
  return {
    slots: usualSlots(windowsOfWeek(profile, usual, week), fixed),
    away: (other?.days ?? []).filter((d) => d.away).map((d) => d.day),
    lighter: other?.lighter ?? false,
  };
}

/** The time a slot stands for this week: as usual where the day has it, else the usual hours of that part of the day. */
function windowOf(day: Weekday, part: Part, usual: readonly TimeWindow[], fixed: readonly FixedDate[]): TimeWindow {
  const own = usual.find((w) => w.day === day && partsOfWindow(w).includes(part));
  const w: TimeWindow = own ? pieceOf(own, part) : { day, ...partHours(day, part) };
  // A fixed date outside the usual hours keeps its time.
  const starts = fixed.filter((f) => f.day === day && partOf(f.time) === part).map((f) => f.time);
  const from = [w.from, ...starts].sort()[0]!;
  const late = starts.filter((s) => s >= w.to).map((s) => `${s.slice(0, 3)}59`);
  return { ...w, from, to: [w.to, ...late].sort().at(-1)! };
}

/**
 * The change to save: only days that differ from the usual week. Days that are over (`from` is the first open one) keep
 * what was said about them.
 */
export function changeOf(
  draft: OtherWeekDraft,
  profile: Profile,
  usual: readonly TimeWindow[],
  week: string,
  from: Weekday,
): Omit<OtherWeek, 'week'> {
  const fixed = profile.fixedDates ?? [];
  const usually = usualSlots(usual, fixed);
  const partsOn = (slots: readonly Slot[], day: Weekday) => PART_IDS.filter((p) => slots.includes(slotOf(day, p)));
  const over = (otherWeekOf(profile, week)?.days ?? []).filter((d) => d.day < from);
  const days = DAYS.filter((d) => d >= from).flatMap((day): OtherDay[] => {
    const parts = partsOn(draft.slots, day);
    const away = draft.away.includes(day);
    if (!away && parts.join() === partsOn(usually, day).join()) return [];
    return [{ day, ...(away ? { away } : {}), windows: parts.map((p) => windowOf(day, p, usual, fixed)) }];
  });
  return { days: [...over, ...days], ...(draft.lighter ? { lighter: draft.lighter } : {}) };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const localIso = (d: Date): IsoDateTime => `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Sessions still to come in the week that the person accepted. */
export const stillToCome = (sessions: readonly PlannedSession[], nowIso: IsoDateTime): PlannedSession[] =>
  sessions.filter((s) => s.status === 'accepted' && s.start > nowIso).sort((a, b) => a.start.localeCompare(b.start));

/** Whether an accepted session no longer goes with the week: no time then, or away from its place or gear. */
export function misfits(s: PlannedSession, days: readonly OtherDay[]): boolean {
  const day = days.find((d) => d.day === isoWeekday(new Date(`${s.start.slice(0, 10)}T12:00`)));
  if (!day) return false;
  const activity = activityCatalogue.find((a) => a.id === s.activityTypeId);
  return (
    !startsInTime(day, s.start.slice(11, 16)) || (!!day.away && (!!s.placeId || !activity || !comesAlong(activity)))
  );
}

/** Takes sessions out of the week; nobody has to catch up on them. */
export async function takeOut(ids: readonly Id[]): Promise<void> {
  await db.transaction('rw', db.plannedSessions, db.loggedActivities, async () => {
    for (const id of ids) await setSessionStatus(db, id, 'skipped');
  });
}
