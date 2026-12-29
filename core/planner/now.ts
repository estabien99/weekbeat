import { isAppointment } from '../model/sessions.ts';
import { otherWeekOf } from '../model/otherWeek.ts';
import { kmAt } from '../model/goals.ts';
import type { I18nText, Id, IsoDateTime, PlannedSession, Weekday } from '../model/types.ts';
import { type Option, candidatesFor, optionsFor } from './candidates.ts';
import { type Ranked, contexts, normalize, rank, toSession } from './plan.ts';
import { optionOf } from './replan.ts';
import { unmetGoals } from './score.ts';
import { DAY_MIN, dayIndexOf, isoAt, minuteOfWeek } from './time.ts';
import { DEFAULT_WEIGHTS, type PlanInput, type Rejection } from './types.ts';
import { buildWeek } from './week.ts';
import { WEEKDAYS } from './why.ts';

/**
 * "Ich habe jetzt Zeit" (#230): the person has some minutes right now and picks from a short list. Nothing here is
 * planned by itself. What the week holds already comes first, brought forward, so a free hour does not make the week
 * fuller; the rest are the person's own activities, cut to the time there is.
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
  req: { profileId: Id; now: IsoDateTime; minutes: number },
): { offers: NowOffer[]; goalMet: boolean } {
  const input0 = normalize(raw);
  const own = input0.profiles.find((p) => p.id === req.profileId);
  if (!own) return { offers: [], goalMet: false };
  const from = Math.ceil(minuteOfWeek(req.now, input0.weekStart) / STEP) * STEP;
  const day = dayIndexOf(minuteOfWeek(req.now, input0.weekStart));
  const weekday = (day + 1) as Weekday;

  // Sessions still to come can be brought forward; a class or a date with somebody stays where it is.
  const coming = input0.anchors.filter(
    (s) =>
      s.profileId === own.id &&
      s.status === 'accepted' &&
      !isAppointment(s) &&
      !s.withProfileIds?.length &&
      dayIndexOf(minuteOfWeek(s.start, input0.weekStart)) >= day &&
      dayIndexOf(minuteOfWeek(s.start, input0.weekStart)) < 7,
  );
  // What has its time today ends the free minutes.
  const next = input0.anchors
    .filter((s) => s.profileId === own.id && s.status === 'accepted' && !coming.includes(s))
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
    if (taken.has(key) || offers.length === MAX_OFFERS) return;
    taken.add(key);
    const start = isoAt(input.weekStart, c.start);
    const was = s && WEEKDAYS[dayIndexOf(minuteOfWeek(s.start, input.weekStart))]!;
    const why: I18nText = was
      ? { de: `Vorgezogen, geplant war ${was.de}.`, en: `Brought forward, planned for ${was.en}.` }
      : { de: 'Du hattest gerade Zeit.', en: 'You had time just then.' };
    offers.push({
      session: toSession(c, input.weekStart, `now:${own.id}:${start}:${c.activity.id}`, why),
      ...(s ? { moves: { id: s.id, start: s.start, durationMin: s.durationMin } } : {}),
      travelMin: c.place?.travelMin ?? 0,
    });
  };
  // Half the list at most, so there is a choice besides what is planned anyway.
  for (const { r, s } of moved.slice(0, MAX_OFFERS / 2)) add(r, s);
  const { options } = optionsFor(week, input);
  for (const r of best(options, () => NOW_MIN)) add(r);
  if (offers.length < 2) {
    const activity = input.catalogue.find((a) => a.id === AT_HOME);
    if (activity)
      for (const r of best([{ activity, durationMin: 30, equipment: [], origin: 'hobby' }], () => NOW_MIN)) add(r);
  }
  // Whether the goal is reached without anything still planned.
  return { offers, goalMet: own.goals.length > 0 && unmetGoals(week).length === 0 };
}
