import { dayOf } from './ownPlan.ts';
import { WORKOUT_TEMPLATES, gearOf } from '../workouts/index.ts';
import { isPaused } from '../model/health.ts';
import { occupied } from './week.ts';
import type { ActivityType, I18nText, Id, IsoDateTime, PlannedSession } from '../model/types.ts';
import { type Option, candidatesFor, optionsFor } from './candidates.ts';
import type { Candidate, Rejection } from './types.ts';
import { type Ranked, contexts, normalize, rank, sharedFor, toSession } from './plan.ts';
import { DAY_MIN, WEEK_MIN, dateOfDay, dayIndexOf, isoAt, minuteOfWeek, overlaps } from './time.ts';
import { DEFAULT_WEIGHTS, type PlanInput } from './types.ts';
import { avoidOutdoorDates } from './weather.ts';
import { buildWeek } from './week.ts';
import { WEEKDAYS, explain } from './why.ts';

/**
 * Step 5, replan: a session was missed, or its slot stopped working (calendar change). The planner never
 * changes the plan itself; it returns offers and the person picks one: a new slot this week, a short home
 * session, or simply letting it go.
 */

/** Length of the short home fallback (concept doc → "Replan": "20-minute home session"). */
export const FALLBACK_MIN = 20;

/** When nothing else fits, ten minutes today or tomorrow are still offered (owner decision 26.12.2026, #230). */
export const LAST_RESORT_MIN = 10;
/** It starts on the quarter hour and not after nine in the evening or before eight in the morning. */
const AT_HOME: Id = 'bodyweight-moderate';
/** Starts at the front door with nothing but shoes or the wheelchair, so a short one is worth it (a product choice, #288). */
const FROM_THE_DOOR: ReadonlySet<Id> = new Set([
  'brisk-walking',
  'jogging',
  'nordic-walking',
  'race-walking',
  'wheeling',
]);
const LAST_RESORT = { from: 8 * 60, to: 21 * 60, step: 15 };

export interface ReplanRequest {
  /** The affected session; must be in `input.anchors`. */
  sessionId: Id;
  /** Earliest start for any offer, usually "now" as the app sees it (the planner never reads the clock). */
  notBefore: IsoDateTime;
  /** How many new slots to offer (display choice, on separate days). */
  maxSlots?: number;
}

export type ReplanOffer =
  | { kind: 'new-slot'; replaces: Id; session: PlannedSession; score: number }
  | { kind: 'fallback'; replaces: Id; session: PlannedSession }
  | { kind: 'skip'; replaces: Id; text: I18nText };

/** At a home place, or nowhere in particular for an activity that works indoors and outdoors. */
const atHome = (c: Candidate) => !c.workBreak && (c.place ? c.place.kind === 'home' : c.activity.setting === 'both');

const fromTheDoor = (c: Candidate) => !c.workBreak && !c.place && FROM_THE_DOOR.has(c.activity.id);

/** Where a short session happens. */
const whereText = (activityId: Id): I18nText =>
  FROM_THE_DOOR.has(activityId)
    ? { de: 'vor der Haustür', en: 'from your front door' }
    : { de: 'zu Hause', en: 'at home' };

/** A planned session as an option again: the same activity, length, exercises and programme, for another time. */
export function optionOf(affected: PlannedSession, activity: ActivityType, input: PlanInput): Option {
  const programme = input.programmes.find((p) => p.id === affected.programmeId);
  const typical = programme?.typicalSessions.find((t) =>
    affected.planDay ? t.name === affected.planDay.name : t.activityTypeId === activity.id,
  );
  // A built-in workout moves with its exercises.
  const template = WORKOUT_TEMPLATES.find((t) => t.id === affected.workout?.templateId);
  const primary = new Map((input.exercises ?? []).map((e) => [e.id, e.primary]));
  const workout =
    affected.workout && template
      ? {
          ...affected.workout,
          template,
          worked: [...new Set(affected.workout.exerciseIds.flatMap((id) => primary.get(id) ?? []))],
        }
      : undefined;
  return {
    activity,
    durationMin: affected.durationMin,
    distanceKm: affected.distanceKm,
    effort: affected.effort,
    equipment: typical?.equipment ?? [],
    ...(typical?.placeIds ? { placeIds: typical.placeIds } : {}),
    origin: programme ? 'programme' : workout ? 'workout' : 'hobby',
    programme,
    // The day keeps the exercises it was planned with.
    ...(affected.planDay
      ? { planDay: dayOf({ ...affected.planDay, exerciseIds: affected.workout?.exerciseIds }, input) }
      : {}),
    ...(workout ? { workout } : {}),
    // With gear and no place it was planned at home, so it moves there.
    ...(workout && !affected.placeId && gearOf(workout.exerciseIds, input.exercises ?? []).length > 0
      ? { atHome: true as const }
      : {}),
  };
}

export function replan(raw: PlanInput, req: ReplanRequest): ReplanOffer[] {
  const input0 = normalize(raw);
  const affected = input0.anchors.find((s) => s.id === req.sessionId);
  if (!affected) throw new Error(`Session ${req.sessionId} is not in the plan`);
  const skip: ReplanOffer = {
    kind: 'skip',
    replaces: affected.id,
    text: { de: 'Diesmal auslassen – kein Problem.', en: 'Let it go this time – no problem.' },
  };
  // Plan as if the affected session were not there: its time is free and it no longer counts.
  const input: PlanInput = { ...input0, anchors: input0.anchors.filter((s) => s.id !== affected.id) };
  const profile = input.profiles.find((p) => p.id === affected.profileId);
  const activity = input.catalogue.find((a) => a.id === affected.activityTypeId);
  if (!profile || !activity) return [skip];

  const week = buildWeek(profile, input);
  const { cctx, sctx } = contexts(week, input);
  const weights = input.weights ?? DEFAULT_WEIGHTS;
  const notBefore = minuteOfWeek(req.notBefore, input.weekStart);
  const shared = sharedFor(profile, input, []);
  const same = optionOf(affected, activity, input);
  const later = (r: Ranked) => r.c.start >= notBefore;

  // New slots: the same session at the same place later this week, best first, at most one per day.
  // A new slot is a different time than the affected one (its own slot is free once it is taken out).
  const originalStart = minuteOfWeek(affected.start, input.weekStart);
  const samePlace = candidatesFor(week, [same], input.places, shared, input).filter(
    (c) => c.place?.id === affected.placeId && c.start !== originalStart,
  );
  const slots: Ranked[] = [];
  for (const r of rank(samePlace, cctx, sctx, weights).filter(later)) {
    if (slots.some((s) => dayIndexOf(s.c.start) === dayIndexOf(r.c.start))) continue;
    slots.push(r);
    if (slots.length === (req.maxSlots ?? 3)) break;
  }

  const storms = avoidOutdoorDates(input.rules, input.weather);
  const stormyDay = (date: string) => storms.has(date);

  // Fallback: a short session at home without equipment, the same activity if it works there or right outside, else one
  // of the person's own options at home (programme, hobby, sourced complement).
  const homeOptions = [same, ...optionsFor(week, input).options]
    // Sessions tied to places (e.g. weights only at the gym) do not work at home.
    .filter((o) => o.equipment.length === 0 && !o.placeIds)
    .map((o) => ({
      ...o,
      durationMin: FALLBACK_MIN,
      distanceKm: undefined,
      effort: undefined,
      equipment: [],
      ...(o.planDay ? { planDay: undefined, programme: undefined } : {}),
    }));
  // When a storm is why it can't be, the short one is indoors.
  const fallback = rank(
    candidatesFor(week, homeOptions, input.places, [], input).filter(
      (c) => atHome(c) || (c.activity.id === activity.id && fromTheDoor(c) && !stormyDay(affected.start.slice(0, 10))),
    ),
    cctx,
    sctx,
    weights,
  )
    .filter(later)
    // Stable sort: the same activity first, otherwise rank order.
    .sort((a, b) => Number(b.c.activity.id === activity.id) - Number(a.c.activity.id === activity.id))[0];

  // The first free ten minutes from now on, today or tomorrow; the person's usual times don't matter for so little.
  const lastResortStart = (): number | undefined => {
    // Moving something in a coming week says nothing about today, which this week's plan does not know (#236).
    if (notBefore < 0) return undefined;
    const today = dayIndexOf(notBefore);
    for (const day of [today, today + 1]) {
      const date = dateOfDay(input.weekStart, day);
      if (isPaused(profile, date) || profile.restDays?.includes(date)) continue;
      const first = Math.max(
        Math.ceil(notBefore / LAST_RESORT.step) * LAST_RESORT.step,
        day * DAY_MIN + LAST_RESORT.from,
      );
      for (let start = first; start <= day * DAY_MIN + LAST_RESORT.to && start < WEEK_MIN; start += LAST_RESORT.step) {
        const slot = { start, end: start + LAST_RESORT_MIN };
        if (![...week.busy, ...week.done.map(occupied)].some((b) => overlaps(slot, b))) return start;
      }
    }
    return undefined;
  };

  const offers: ReplanOffer[] = slots.map((r) => ({
    kind: 'new-slot',
    replaces: affected.id,
    score: r.score,
    session: {
      ...toSession(r.c, input.weekStart, `replan:${affected.id}:${r.c.start}`, explain(r.c, r.terms, sctx)),
      ...(affected.coachId ? { coachId: affected.coachId } : {}),
    },
  }));
  if (fallback) {
    const day = WEEKDAYS[dayIndexOf(fallback.c.start)]!;
    const name = fallback.c.workout?.template.name ?? fallback.c.activity.name;
    const where = whereText(fallback.c.activity.id);
    offers.push({
      kind: 'fallback',
      replaces: affected.id,
      session: toSession(fallback.c, input.weekStart, `fallback:${affected.id}:${fallback.c.start}`, {
        de: `Kurze Alternative: ${name.de}, ${FALLBACK_MIN} Min. ${where.de} am ${day.de}.`,
        en: `Short alternative: ${name.en}, ${FALLBACK_MIN} min ${where.en} on ${day.en}.`,
      }),
    });
  }
  if (offers.length === 0) {
    const start = lastResortStart();
    const stormy = start !== undefined && stormyDay(dateOfDay(input.weekStart, dayIndexOf(start)));
    const outside = homeOptions.filter((o) => FROM_THE_DOOR.has(o.activity.id) && !stormy);
    // The planned sport first, then what else is theirs: at home, or right outside.
    const option =
      outside.find((o) => o.activity.id === activity.id) ??
      homeOptions.find((o) => o.activity.setting === 'both') ??
      outside[0];
    const what = option?.activity ?? input.catalogue.find((a) => a.id === AT_HOME);
    if (what && start !== undefined) {
      const name = option?.workout?.template.name ?? what.name;
      const where = whereText(what.id);
      const at = isoAt(input.weekStart, start);
      offers.push({
        kind: 'fallback',
        replaces: affected.id,
        session: {
          id: `fallback:${affected.id}:${at}`,
          profileId: profile.id,
          activityTypeId: what.id,
          start: at,
          durationMin: LAST_RESORT_MIN,
          why: {
            de: `Nur ${LAST_RESORT_MIN} Minuten: ${name.de}, ${where.de}. Auch das zählt.`,
            en: `Just ${LAST_RESORT_MIN} minutes: ${name.en}, ${where.en}. That counts too.`,
          },
          status: 'proposed',
          ...(option?.workout
            ? { workout: { templateId: option.workout.templateId, exerciseIds: option.workout.exerciseIds } }
            : {}),
        },
      });
    }
  }
  offers.push(skip);
  return offers;
}

/** The person picks the day, so a second session that day is theirs to decide. */
const DAY_WAIVED: ReadonlySet<Rejection> = new Set(['day-taken', 'programme-day']);
/** A day is tried in the evening first, then from the morning on (display choice, like the first start in the week). */
const EVENING = 18 * 60;
const DAY_PARTS = [
  { from: 8 * 60, to: EVENING },
  { from: EVENING, to: 23 * 60 },
];

/** The weekday a session was planned for, also when it is in another week. */
const plannedFor = (start: number): I18nText => WEEKDAYS[((dayIndexOf(start) % 7) + 7) % 7]!;

/**
 * The same session on the days `replan` has no slot for (#286): the usual times only steer what is proposed
 * automatically, so a session can move to any day left in the week. One offer per day, in the order of the week.
 * The session may belong to a later week than `input`: then these are the days of this week it can come forward to.
 * Pause, planned rest days, recovery, calendar entries, opening hours, weather and daylight still count.
 */
export function otherDays(raw: PlanInput, req: ReplanRequest): Extract<ReplanOffer, { kind: 'new-slot' }>[] {
  const input0 = normalize(raw);
  const affected = input0.anchors.find((s) => s.id === req.sessionId);
  const own = input0.profiles.find((p) => p.id === affected?.profileId);
  const activity = input0.catalogue.find((a) => a.id === affected?.activityTypeId);
  if (!affected || !own || !activity) return [];
  const dayAt = (iso: IsoDateTime) => dayIndexOf(minuteOfWeek(iso, input0.weekStart));
  // Days with usual time left keep what the usual times give, also beyond the first few offers.
  const usual = replan(raw, { ...req, maxSlots: 7 }).filter((o) => o.kind === 'new-slot');
  const shown = new Set(usual.slice(0, req.maxSlots ?? 3).map((o) => dayAt(o.session.start)));
  const rest = usual.filter((o) => !shown.has(dayAt(o.session.start)));
  const covered = new Set(usual.map((o) => dayAt(o.session.start)));

  const notBefore = Math.ceil(minuteOfWeek(req.notBefore, input0.weekStart) / 15) * 15;
  const input: PlanInput = { ...input0, anchors: input0.anchors.filter((s) => s.id !== affected.id) };
  const week = {
    ...buildWeek(own, input),
    // Today starts now, not in the morning.
    windows: [0, 1, 2, 3, 4, 5, 6]
      .flatMap((d) =>
        DAY_PARTS.map((p) => ({ start: Math.max(d * DAY_MIN + p.from, notBefore), end: d * DAY_MIN + p.to })),
      )
      .filter((w) => w.start < w.end),
  };
  const { cctx, sctx } = contexts(week, input);
  const originalStart = minuteOfWeek(affected.start, input.weekStart);
  const candidates = candidatesFor(week, [optionOf(affected, activity, input)], input.places, [], input).filter(
    (c) => c.place?.id === affected.placeId && c.start !== originalStart && !covered.has(dayIndexOf(c.start)),
  );
  const early = (r: Ranked) => Number(r.c.start % DAY_MIN < EVENING);
  const was = plannedFor(originalStart);
  const why: I18nText = { de: `Verschoben, geplant war ${was.de}.`, en: `Moved, planned for ${was.en}.` };
  const byDay = new Map<number, Ranked>();
  for (const r of rank(candidates, cctx, sctx, input.weights ?? DEFAULT_WEIGHTS, DAY_WAIVED).sort(
    (a, b) => early(a) - early(b) || a.c.start - b.c.start,
  ))
    if (!byDay.has(dayIndexOf(r.c.start))) byDay.set(dayIndexOf(r.c.start), r);
  const free = [...byDay.values()].map((r) => ({
    kind: 'new-slot' as const,
    replaces: affected.id,
    score: r.score,
    session: {
      ...toSession(r.c, input.weekStart, `replan:${affected.id}:${r.c.start}`, why),
      ...(affected.coachId ? { coachId: affected.coachId } : {}),
    },
  }));
  return [...rest, ...free].sort((a, b) => a.session.start.localeCompare(b.session.start));
}

/** A session that starts right now may run past midnight. */
const PAST_MIDNIGHT = 4 * 60;

/**
 * A session planned for a later day, also in a later week, done right now: the person is at it already or wants to
 * start (#286). `input` is the week of `notBefore`. Nothing when it is due today or in the past anyway.
 */
export function rightNow(raw: PlanInput, req: ReplanRequest): Extract<ReplanOffer, { kind: 'new-slot' }> | undefined {
  const input0 = normalize(raw);
  const affected = input0.anchors.find((s) => s.id === req.sessionId);
  const own = input0.profiles.find((p) => p.id === affected?.profileId);
  const activity = input0.catalogue.find((a) => a.id === affected?.activityTypeId);
  const now = minuteOfWeek(req.notBefore, input0.weekStart);
  const today = dayIndexOf(now);
  if (!affected || !own || !activity || today < 0 || today > 6) return undefined;
  const planned = minuteOfWeek(affected.start, input0.weekStart);
  if (dayIndexOf(planned) <= today) return undefined;
  const input: PlanInput = { ...input0, anchors: input0.anchors.filter((s) => s.id !== affected.id) };
  const week = {
    ...buildWeek(own, input),
    // Whatever the calendar says: the person's time is now.
    busy: [],
    windows: [{ start: now, end: (today + 1) * DAY_MIN + PAST_MIDNIGHT }],
  };
  const { cctx, sctx } = contexts(week, input);
  const candidates = candidatesFor(week, [optionOf(affected, activity, input)], input.places, [], input).filter(
    // From now on, after the way there; not later in the day, that is what the other days' times are for.
    (c) => c.place?.id === affected.placeId && c.start === now + (c.place?.travelMin ?? 0),
  );
  const waived = new Set<Rejection>([...DAY_WAIVED, 'rest-day', 'declined']);
  const [r] = rank(candidates, cctx, sctx, input.weights ?? DEFAULT_WEIGHTS, waived);
  if (!r || dayIndexOf(r.c.start) !== today) return undefined;
  const was = plannedFor(planned);
  return {
    kind: 'new-slot',
    replaces: affected.id,
    score: r.score,
    session: {
      // The person set this time, so it shows as one.
      ...toSession(r.c, input.weekStart, `now:${affected.id}:${isoAt(input.weekStart, r.c.start)}`, {
        de: `Vorgezogen, geplant war ${was.de}.`,
        en: `Brought forward, planned for ${was.en}.`,
      }),
      ...(affected.coachId ? { coachId: affected.coachId } : {}),
    },
  };
}
