import { isAppointment } from '../model/sessions.ts';
import { otherWeekOf } from '../model/otherWeek.ts';
import { kmAt } from '../model/goals.ts';
import type { I18nText, Id, IsoDate, IsoDateTime, PlannedSession, Weekday } from '../model/types.ts';
import { type Option, candidatesFor, freeStretches, optionsFor } from './candidates.ts';
import { type Ranked, contexts, normalize, rank, toSession } from './plan.ts';
import { optionOf } from './replan.ts';
import { unmetGoals } from './score.ts';
import { DAY_MIN, dayIndexOf, isoAt, minuteOfWeek, overlaps } from './time.ts';
import { DEFAULT_WEIGHTS, type PlanInput, type Rejection } from './types.ts';
import { buildWeek, occupied } from './week.ts';
import { WEEKDAYS } from './why.ts';

/**
 * "Ich habe jetzt Zeit" (#230): the person has some minutes right now and picks from a short list. Nothing here is
 * planned by itself. What the week holds already comes first, brought forward, so a free hour does not make the week
 * fuller; the rest are the person's own activities, cut to the time there is.
 *
 * With `plan` it is the same for a day the person plans (#286): the usual times only steer the automatic planning, so
 * they don't count here either.
 */

/** Shorter than this is no session. */
const NOW_MIN = 10;
/** A list to pick from, not to study. */
const MAX_OFFERS = 4;
/** Starts on the next five minutes. */
const STEP = 5;
/** A planned session may come forward shorter, down to this share of it; with less it stays where it is. */
const ENOUGH_OF_IT = 0.5;
/** What works in every living room, when there is hardly anything of their own to offer. */
const AT_HOME: Id = 'bodyweight-moderate';

/** Length of a session without a known one (a product choice, not a training rule). */
const ASKED_MIN = 30;

/** The person decides these by asking: a second session, a day they wanted off, something they let go earlier. */
const WAIVED: ReadonlySet<Rejection> = new Set(['day-taken', 'rest-day', 'declined', 'programme-day']);

export interface NowOffer {
  session: PlannedSession;
  /** The planned session that is brought forward; without it this one comes on top. */
  moves?: { id: Id; start: IsoDateTime; durationMin: number };
  /** One way, in minutes. */
  travelMin: number;
}

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.floor(min % 60)).padStart(2, '0')}`;

export function timeNow(
  raw: PlanInput,
  req: {
    profileId: Id;
    /** When the free time starts. */
    now: IsoDateTime;
    minutes: number;
    /** A time still to come, on any day of the week: that day's own sessions stay as they are. */
    plan?: true;
    /** Only this activity: the person has picked it (#288). */
    activityTypeId?: Id;
  },
): { offers: NowOffer[]; goalMet: boolean } {
  const input0 = normalize(raw);
  const found = input0.profiles.find((p) => p.id === req.profileId);
  if (!found) return { offers: [], goalMet: false };
  const only = req.activityTypeId;
  // Picked just now, so it need not be on their list yet.
  const own = only ? { ...found, hobbies: [...new Set([...found.hobbies, only])] } : found;
  const from = Math.ceil(minuteOfWeek(req.now, input0.weekStart) / STEP) * STEP;
  const day = dayIndexOf(minuteOfWeek(req.now, input0.weekStart));
  const weekday = (day + 1) as Weekday;

  // What was done that day already is left out (#288): not the same thing twice.
  const onDay = (start: IsoDateTime) => dayIndexOf(minuteOfWeek(start, input0.weekStart)) === day;
  const done = new Set<Id>(
    [...input0.anchors.filter((s) => s.status === 'done'), ...input0.logs.filter((l) => !l.mergedIntoId && !l.micro)]
      .filter((x) => x.profileId === own.id && onDay(x.start))
      .map((x) => x.activityTypeId),
  );

  // Sessions still to come can be brought forward; a class or a date with somebody stays where it is.
  const coming = input0.anchors.filter(
    (s) =>
      s.profileId === own.id &&
      s.status === 'accepted' &&
      !isAppointment(s) &&
      !s.withProfileIds?.length &&
      dayIndexOf(minuteOfWeek(s.start, input0.weekStart)) >= (req.plan ? day + 1 : day) &&
      dayIndexOf(minuteOfWeek(s.start, input0.weekStart)) < 7,
  );
  // What has its time today ends the free minutes; for a time to come so does the next calendar entry.
  const entries = req.plan ? input0.availability.filter((a) => a.profileId === own.id).flatMap((a) => a.busy) : [];
  const next = [
    ...input0.anchors.filter((s) => s.profileId === own.id && s.status === 'accepted' && !coming.includes(s)),
    ...entries,
  ]
    .map((s) => minuteOfWeek(s.start, input0.weekStart))
    .filter((m) => m > from);
  const until = Math.min(from + req.minutes, (day + 1) * DAY_MIN - 1, ...next);

  // The person's time is now, whatever the usual times or the calendar say; being away still counts.
  const other = otherWeekOf(own, input0.weekStart);
  const away = other?.days.some((d) => d.day === weekday && d.away);
  const window = { day: weekday, from: hhmm(from - day * DAY_MIN), to: hhmm(until - day * DAY_MIN) };
  const today = { day: weekday, ...(away ? { away: true as const } : {}), windows: until > from ? [window] : [] };
  const profile = {
    ...own,
    otherWeeks: [
      ...(own.otherWeeks ?? []).filter((w) => w.week !== input0.weekStart),
      { ...other, week: input0.weekStart, days: [today] },
    ],
  };
  const input: PlanInput = {
    ...input0,
    notBefore: undefined,
    profiles: input0.profiles.map((p) => (p.id === own.id ? profile : p)),
    availability: [],
    anchors: input0.anchors.filter((s) => !coming.includes(s)),
  };
  const week = buildWeek(profile, input);
  const { cctx, sctx } = contexts(week, input);
  const weights = input.weights ?? DEFAULT_WEIGHTS;

  const best = (options: readonly Option[], least: (o: Option) => number): Ranked[] => {
    const fitting = [undefined, ...input.places].flatMap((place) => {
      const room = until - from - 2 * (place?.travelMin ?? 0);
      const sized = options.flatMap((o) => {
        if (o.durationMin <= room) return [o];
        // A programme's or plan's day is what it is, a long session too; the rest also works shorter.
        if (o.origin === 'programme' || o.planDay || (o.effort && o.effort !== 'easy') || room < least(o)) return [];
        return [{ ...o, durationMin: room, ...kmAt(o, room) }];
      });
      return candidatesFor(week, sized, place ? [place] : [], [], input).filter((c) => c.place?.id === place?.id);
    });
    return rank(fitting, cctx, sctx, weights, WAIVED);
  };

  const moved = coming.flatMap((s) => {
    const activity = input.catalogue.find((a) => a.id === s.activityTypeId);
    if (!activity) return [];
    const [r] = best([optionOf(s, activity, input)], (o) => Math.max(NOW_MIN, o.durationMin * ENOUGH_OF_IT)).filter(
      (x) => x.c.place?.id === s.placeId,
    );
    return r ? [{ r, s }] : [];
  });
  moved.sort((a, b) => b.r.score - a.r.score || a.s.start.localeCompare(b.s.start));

  const offers: NowOffer[] = [];
  const taken = new Set<string>();
  const add = ({ c }: Ranked, s?: PlannedSession) => {
    const key = c.activity.id + (c.planDay ? `|${c.planDay.name}` : '');
    if (taken.has(key) || done.has(c.activity.id) || offers.length === MAX_OFFERS) return;
    taken.add(key);
    const start = isoAt(input.weekStart, c.start);
    const was = s && WEEKDAYS[dayIndexOf(minuteOfWeek(s.start, input.weekStart))]!;
    const why: I18nText = was
      ? { de: `Vorgezogen, geplant war ${was.de}.`, en: `Brought forward, planned for ${was.en}.` }
      : req.plan
        ? { de: 'Für diesen Tag ausgesucht.', en: 'Picked for this day.' }
        : { de: 'Du hattest gerade Zeit.', en: 'You had time just then.' };
    offers.push({
      session: toSession(c, input.weekStart, `now:${own.id}:${start}:${c.activity.id}`, why),
      ...(s ? { moves: { id: s.id, start: s.start, durationMin: s.durationMin } } : {}),
      travelMin: c.place?.travelMin ?? 0,
    });
  };
  // Half the list at most, so there is a choice besides what is planned anyway.
  if (!only)
    for (const { r, s } of moved.filter((m) => !done.has(m.s.activityTypeId)).slice(0, MAX_OFFERS / 2)) add(r, s);
  const { options } = optionsFor(week, input, ASKED_MIN);
  const wanted = only ? options.filter((o) => o.activity.id === only) : options;
  for (const r of best(wanted, () => NOW_MIN)) add(r);
  if (offers.length < 2 && !only) {
    const activity = input.catalogue.find((a) => a.id === AT_HOME);
    if (activity)
      for (const r of best([{ activity, durationMin: ASKED_MIN, equipment: [], origin: 'hobby' }], () => NOW_MIN))
        add(r);
  }
  // Whether the goal is reached without anything still planned; when planning, what is planned counts too.
  const counted = req.plan ? buildWeek(own, input0) : week;
  return { offers, goalMet: own.goals.length > 0 && unmetGoals(counted).length === 0 };
}

/** Where a day without usual times starts looking for room: the evening, else from the morning on. */
const EVENING = { from: 18 * 60, to: 21 * 60 };
const MORNING = 8 * 60;
const QUARTER = 15;
/** Room a start needs, so that it does not land in a gap between two entries. */
const ROOM = 30;

/** The time (HH:mm) offered first when the person plans something on `date`; it can be changed. */
export function startOn(raw: PlanInput, req: { profileId: Id; date: IsoDate; now: IsoDateTime }): string {
  const input = normalize(raw);
  const own = input.profiles.find((p) => p.id === req.profileId);
  if (!own) return hhmm(EVENING.from);
  const week = buildWeek(own, input);
  const base = minuteOfWeek(req.date, input.weekStart);
  const now = minuteOfWeek(req.now, input.weekStart);
  const up = (m: number) => Math.ceil(m / QUARTER) * QUARTER;
  const usual = freeStretches(week)
    .filter((f) => !f.workBreak && dayIndexOf(f.start) === dayIndexOf(base))
    .map((f) => ({ ...f, start: f.start >= now ? f.start : up(now) }))
    .find((f) => f.end - f.start >= ROOM);
  if (usual) return hhmm(usual.start - base);
  const blocked = [...week.busy, ...week.done.map(occupied)];
  const first = (from: number, to: number) => {
    for (let start = Math.max(base + from, up(now)); start <= base + to; start += QUARTER)
      if (!blocked.some((b) => overlaps({ start, end: start + ROOM }, b))) return start;
    return undefined;
  };
  const start = first(EVENING.from, EVENING.to) ?? first(MORNING, DAY_MIN - ROOM);
  return hhmm(start === undefined ? EVENING.from : start - base);
}
