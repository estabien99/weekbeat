import { OWN_DAY } from '../model/programmes.ts';
import type { PlannedSession, Programme, ProgrammeSession } from '../model/types.ts';
import { dayIndexOf, minuteOfWeek } from './time.ts';
import type { Candidate, PlanInput, PlannedDay } from './types.ts';
import { COUNTING, type ProfileWeek } from './week.ts';

/**
 * A plan the person wrote themselves (#230): its days come in their order, and a new week goes on where the last one
 * stopped, so nobody does day A for ever because two days fit. A missed day comes up again.
 */

/** Which day of the plan is next: the one after the latest that is planned or done, else the first. */
export function nextDay(p: Programme, week: ProfileWeek, input: PlanInput): ProgrammeSession | undefined {
  const here = week.done.filter((d) => d.programmeId === p.id && d.planDay).at(-1)?.planDay;
  const before = () =>
    input.anchors
      .filter((s) => s.programmeId === p.id && s.planDay && COUNTING.has(s.status))
      .filter((s) => minuteOfWeek(s.start, input.weekStart) < 0)
      .sort((a, b) => a.start.localeCompare(b.start))
      .at(-1)?.planDay?.name;
  const last = here ?? before();
  const i = p.typicalSessions.findIndex((s) => s.name === last);
  return p.typicalSessions[(i + 1) % p.typicalSessions.length];
}

/** The day with what its exercises work; exercises that are gone (a removed pack) are left out. */
export function dayOf(s: Pick<ProgrammeSession, 'name' | 'note' | 'exerciseIds'>, input: PlanInput): PlannedDay {
  const known = (s.exerciseIds ?? []).flatMap((id) => input.exercises?.find((e) => e.id === id) ?? []);
  return {
    name: s.name ?? '',
    ...(s.note ? { note: s.note } : {}),
    exerciseIds: known.map((e) => e.id),
    worked: [...new Set(known.flatMap((e) => e.primary))],
  };
}

/** What a planned day leaves on its session. */
export const sessionDay = ({ name, note, exerciseIds }: PlannedDay): Pick<PlannedSession, 'planDay' | 'workout'> => ({
  planDay: { name, ...(note ? { note } : {}) },
  ...(exerciseIds.length > 0 ? { workout: { templateId: OWN_DAY, exerciseIds } } : {}),
});

/**
 * Keeps the days of an own plan in order inside the week: the next one comes after the last, and early enough that the
 * ones after it still find a day. `ranked` are the sessions that are possible at all.
 */
export function inPlanOrder<T extends { c: Candidate }>(ranked: readonly T[], week: ProfileWeek): T[] {
  const isDay = (r: T) => !!r.c.planDay && !!r.c.programme;
  const programme = ranked.find(isDay)?.c.programme;
  if (!programme) return [...ranked];
  const mine = week.done.filter((d) => d.programmeId === programme.id);
  const last = Math.max(-1, ...mine.map((d) => d.start));
  const after = (r: T) => r.c.start > last;
  const days = [...new Set(ranked.filter((r) => isDay(r) && after(r)).map((r) => dayIndexOf(r.c.start)))].sort(
    (a, b) => a - b,
  );
  const following = programme.daysPerWeek - mine.length - 1;
  const latest = days[Math.max(0, days.length - 1 - following)] ?? -1;
  return ranked.filter((r) => !isDay(r) || (after(r) && dayIndexOf(r.c.start) <= latest));
}
