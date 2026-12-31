import { isPaused } from '../model/health.ts';
import type { I18nText, Id, IsoDate, IsoDateTime, PlannedSession, Profile } from '../model/types.ts';
import { servesPart, type AimPart } from './aimParts.ts';
import { startOn, timeNow } from './now.ts';
import { normalize, planWeek } from './plan.ts';
import { DAY_MIN, dateOfDay, dayIndexOf, minuteOfWeek } from './time.ts';
import type { PlanInput } from './types.ts';
import { buildWeek, type ProfileWeek } from './week.ts';

/** Ideas at a time (a product choice): a pick, not a second plan. */
const MAX_IDEAS = 2;
/** Longer than any usual session, so the person's own length decides. */
const ROOM_MIN = 180;
/** Tried on Saturdays and Sundays when the first start does not work, e.g. a ride after dark. */
const LATE_MORNING = '11:00';

const NOT_YET: I18nText = {
  de: 'Steht auf deiner Liste und ist diese Woche noch nicht dabei.',
  en: 'It is on your list and not in this week yet.',
};
const BONUS: I18nText = { de: 'Eine Zugabe für einen freien Tag.', en: 'A bonus for a free day.' };

/** With the evening taken, an idea on a weekday morning would mostly land in working hours (a product choice). */
const EVENING = '17:00';
const SATURDAY = 5;
/** Asked late in the evening, today is over: tomorrow comes first (a product choice). */
const LATE = '20:30';

/** Starts to try on a day (HH:mm), the likeliest first; on weekends also by daylight. */
export function startsOn(raw: PlanInput, req: { profileId: Id; date: IsoDate; now: IsoDateTime }): string[] {
  const first = startOn(raw, req);
  const weekend = [0, 6].includes(new Date(`${req.date}T00:00:00Z`).getUTCDay());
  const later = weekend && first !== LATE_MORNING && `${req.date}T${LATE_MORNING}` >= req.now.slice(0, 16);
  return later ? [first, LATE_MORNING] : [first];
}

/** Days from now on without a session, a rest day or a pause. */
const freeDays = (week: ProfileWeek, own: Profile, input: PlanInput, now: IsoDateTime): number[] => {
  const today = Math.max(0, dayIndexOf(minuteOfWeek(now, input.weekStart)));
  const taken = new Set(week.done.map((d) => dayIndexOf(d.start)));
  return Array.from({ length: Math.max(0, 7 - today) }, (_, i) => today + i).filter((day) => {
    const date = dateOfDay(input.weekStart, day);
    return !taken.has(day) && !own.restDays?.includes(date) && !isPaused(own, date);
  });
};

/** On a weekday before the evening and outside the usual times. */
const inWorkingHours = (week: ProfileWeek, input: PlanInput, day: number, start: IsoDateTime): boolean => {
  const at = minuteOfWeek(start, input.weekStart);
  return day < SATURDAY && start.slice(11) < EVENING && !week.windows.some((w) => w.start <= at && at < w.end);
};

/**
 * The person asks for more although the plan has nothing (#332): ideas for days without a session, from their own list,
 * first what is not in this week yet. The usual times and the weekly goal only steer the automatic planning; rest days,
 * recovery, a pause and the weekly maximum still hold. Only on request, and nothing is planned by itself.
 */
export function extraIdeas(raw: PlanInput, req: { profileId: Id; now: IsoDateTime }): PlannedSession[] {
  const input = normalize(raw);
  const own = input.profiles.find((p) => p.id === req.profileId);
  if (!own) return [];
  const week = buildWeek(own, input);
  const free = freeDays(week, own, input, req.now);
  const max = own.game.weeklyMaxSessions;
  const room = Math.min(MAX_IDEAS, max === undefined ? MAX_IDEAS : max - week.done.length);

  const there = new Set(week.done.map((d) => d.activity?.id));
  const missing = own.hobbies
    .filter((id) => !there.has(id) && input.catalogue.some((a) => a.id === id && a.suggest !== 'never'))
    .sort((a, b) => (week.turns.get(a) ?? 0) - (week.turns.get(b) ?? 0) || a.localeCompare(b));

  const ideas: PlannedSession[] = [];
  const idea = (day: number, only?: Id): PlannedSession | undefined => {
    const date = dateOfDay(input.weekStart, day);
    // An idea counts as planned for the next one, so two hard days don't end up side by side.
    const at = { ...raw, anchors: [...raw.anchors, ...ideas.map((s) => ({ ...s, status: 'accepted' as const }))] };
    for (const time of startsOn(at, { profileId: own.id, date, now: req.now })) {
      const start = `${date}T${time}`;
      if (inWorkingHours(week, input, day, start)) continue;
      const { offers } = timeNow(at, {
        profileId: own.id,
        now: start,
        minutes: ROOM_MIN,
        plan: true,
        ...(only ? { activityTypeId: only } : {}),
      });
      const found = offers.find((o) => !o.moves && !ideas.some((s) => s.activityTypeId === o.session.activityTypeId));
      if (found) return { ...found.session, why: only ? NOT_YET : BONUS };
    }
    return undefined;
  };
  const dayOf = (s: PlannedSession) => Math.floor(minuteOfWeek(s.start, input.weekStart) / DAY_MIN);
  for (const only of [...missing, undefined, undefined]) {
    for (const day of free) {
      if (ideas.length >= room) break;
      if (ideas.some((s) => dayOf(s) === day)) continue;
      const found = idea(day, only);
      if (!found) continue;
      ideas.push(found);
      break;
    }
  }
  return ideas.sort((a, b) => a.start.localeCompare(b.start));
}

const FOR_GOAL: Record<AimPart['id'], I18nText> = {
  endurance: { de: 'Bringt Ausdauer für dein Ziel.', en: 'Brings endurance for your goal.' },
  strength: { de: 'Bringt Kraft für dein Ziel.', en: 'Brings strength for your goal.' },
  sport: { de: 'Der Sport, in dem du besser werden willst.', en: 'The sport you want to get better at.' },
};
/** Enough to look through with "Anderes" (a product choice). */
const MAX_GAP_IDEAS = 6;

/**
 * What would bring a part of the goal that the week still misses (#339): first what the plan itself proposes for it, then
 * the free days, each with what suits best there. The person takes one or none; nothing is planned by itself.
 */
export function gapIdeas(raw: PlanInput, req: { profileId: Id; now: IsoDateTime; part: AimPart }): PlannedSession[] {
  const input = normalize(raw);
  const own = input.profiles.find((p) => p.id === req.profileId);
  if (!own) return [];
  const week = buildWeek(own, input);
  const max = own.game.weeklyMaxSessions;
  if (max !== undefined && week.done.length >= max) return [];
  const serves = (s: PlannedSession) => {
    const activity = input.catalogue.find((a) => a.id === s.activityTypeId);
    return !!activity && servesPart(req.part, activity, input.rules);
  };
  const planned = planWeek({ ...raw, notBefore: raw.notBefore ?? req.now })
    .proposals.map((p) => p.session)
    .filter((s) => s.profileId === own.id && serves(s));
  const liked = own.hobbies.filter((id) => {
    const activity = input.catalogue.find((a) => a.id === id);
    return !!activity && activity.suggest !== 'never' && servesPart(req.part, activity, input.rules);
  });
  const ideas = new Map(planned.map((s) => [`${s.start.slice(0, 10)} ${s.activityTypeId}`, s]));
  for (const day of freeDays(week, own, input, req.now)) {
    if (ideas.size >= MAX_GAP_IDEAS) break;
    const date = dateOfDay(input.weekStart, day);
    for (const time of startsOn(raw, { profileId: own.id, date, now: req.now })) {
      const now = `${date}T${time}`;
      if (inWorkingHours(week, input, day, now) || time > LATE) continue;
      const at = { profileId: own.id, now, minutes: ROOM_MIN, plan: true as const };
      const offers = [undefined, ...liked].flatMap(
        (only) => timeNow(raw, { ...at, ...(only ? { activityTypeId: only } : {}) }).offers,
      );
      const found = offers.filter((o) => !o.moves && serves(o.session)).map((o) => o.session);
      for (const s of found) {
        const key = `${date} ${s.activityTypeId}`;
        if (!ideas.has(key)) ideas.set(key, { ...s, why: FOR_GOAL[req.part.id] });
      }
      if (found.length > 0) break;
    }
  }
  return [...ideas.values()].slice(0, MAX_GAP_IDEAS);
}
