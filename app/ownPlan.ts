import {
  OWN_DAY,
  OWN_PLAN,
  type Id,
  type PlannedSession,
  type Programme,
  type Weekday,
  type WorkoutTemplate,
} from '../core/index.ts';

/** The page of the person's own training plan (#230). */
export const OWN_PLAN_HASH = '#/plan';

/** A day of the plan as the form holds it (the length as typed). */
export interface DayDraft {
  key: string;
  name: string;
  activityTypeId: Id;
  min: string;
  exerciseIds: Id[];
  note: string;
}

export interface PlanDraft {
  name: string;
  perWeek: string;
  weekdays: Weekday[];
  days: DayDraft[];
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** A new day: the first letter that is free, otherwise like the day before it. */
export function newDay(days: readonly DayDraft[], label: (letter: string) => string, min?: number): DayDraft {
  const taken = new Set(days.map((d) => d.name.trim().toLowerCase()));
  const letter = [...LETTERS].find((l) => !taken.has(label(l).toLowerCase())) ?? String(days.length + 1);
  const last = days.at(-1);
  return {
    key: crypto.randomUUID(),
    name: label(letter),
    activityTypeId: last?.activityTypeId ?? 'bodyweight-vigorous',
    min: last?.min ?? String(min ?? 45),
    exerciseIds: [],
    note: '',
  };
}

export const draftOf = (p: Programme): PlanDraft => ({
  name: p.name,
  perWeek: String(p.daysPerWeek),
  weekdays: p.weekdays ?? [],
  days: p.typicalSessions.map((s) => ({
    key: crypto.randomUUID(),
    name: s.name ?? '',
    activityTypeId: s.activityTypeId,
    min: String(s.durationMin),
    exerciseIds: s.exerciseIds ?? [],
    note: s.note ?? '',
  })),
});

export const programmeFrom = (d: PlanDraft, profileId: Id, fallbackName: string): Omit<Programme, 'id'> => ({
  profileId,
  connectorId: OWN_PLAN,
  name: d.name.trim() || fallbackName,
  daysPerWeek: d.perWeek.trim() === '' ? Number.NaN : Number(d.perWeek),
  weekdays: d.weekdays,
  typicalSessions: d.days.map((s) => ({
    name: s.name.trim(),
    activityTypeId: s.activityTypeId,
    durationMin: s.min.trim() === '' ? Number.NaN : Number(s.min),
    equipment: [],
    ...(s.exerciseIds.length > 0 ? { exerciseIds: s.exerciseIds } : {}),
    ...(s.note.trim() ? { note: s.note.trim() } : {}),
  })),
});

/** A day of the plan seen as a workout, so the run-through can show it; it has no slots to swap within. */
export function dayTemplate(
  s: Pick<PlannedSession, 'workout' | 'planDay' | 'activityTypeId'>,
): WorkoutTemplate | undefined {
  if (s.workout?.templateId !== OWN_DAY || !s.planDay) return undefined;
  const { name, note = '' } = s.planDay;
  return {
    id: OWN_DAY,
    name: { de: name, en: name },
    summary: { de: note, en: note },
    slots: [],
    categories: [],
    equipment: [],
    activityTypeId: s.activityTypeId,
  };
}
