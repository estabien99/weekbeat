import { isPaused } from '../model/health.ts';
import type { I18nText, Id, IsoDate, IsoDateTime, PlannedSession } from '../model/types.ts';
import { startOn, timeNow } from './now.ts';
import { normalize } from './plan.ts';
import { DAY_MIN, dateOfDay, dayIndexOf, minuteOfWeek } from './time.ts';
import type { PlanInput } from './types.ts';
import { buildWeek } from './week.ts';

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

/** Starts to try on a day (HH:mm), the likeliest first; on weekends also by daylight. */
export function startsOn(raw: PlanInput, req: { profileId: Id; date: IsoDate; now: IsoDateTime }): string[] {
  const first = startOn(raw, req);
  const weekend = [0, 6].includes(new Date(`${req.date}T00:00:00Z`).getUTCDay());
  const later = weekend && first !== LATE_MORNING && `${req.date}T${LATE_MORNING}` >= req.now.slice(0, 16);
  return later ? [first, LATE_MORNING] : [first];
}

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
  const today = Math.max(0, dayIndexOf(minuteOfWeek(req.now, input.weekStart)));
  const taken = new Set(week.done.map((d) => dayIndexOf(d.start)));
  const free = Array.from({ length: Math.max(0, 7 - today) }, (_, i) => today + i).filter((day) => {
    const date = dateOfDay(input.weekStart, day);
    return !taken.has(day) && !own.restDays?.includes(date) && !isPaused(own, date);
  });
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
      const startMin = minuteOfWeek(start, input.weekStart);
      const usual = week.windows.some((w) => w.start <= startMin && startMin < w.end);
      if (day < SATURDAY && time < EVENING && !usual) continue;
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
