import { DAY_PARTS, dayPartOf, slotPatternId, TOGETHER_PATTERN, type DayPart } from '../model/patterns.ts';
import type { Id, IsoDate, LoggedActivity, PlannedSession, Profile } from '../model/types.ts';
import { isoWeekday } from '../week.ts';
import { pausePeriods } from './state.ts';
import { PATTERN_TUNING } from './tuning.ts';

/**
 * Patterns (#138): when, how, with what and with whom planned sessions get ticked off. Derived from plans and logs on
 * the device, never stored. Facts to look at, no judgement: a pattern shows only with enough sessions on both sides
 * and a clear gap between them.
 */

export interface Tally {
  /** Sessions ticked off … */
  hit: number;
  /** … of this many planned. */
  of: number;
}

export type PatternKind =
  | { kind: 'slot-good' | 'slot-bad'; /** 0 = Monday … 6 = Sunday. */ day: number; part: DayPart }
  | { kind: 'length'; maxMin: number }
  | { kind: 'activity'; activityTypeId: Id }
  | { kind: 'together' };

export type Pattern = PatternKind & {
  id: string;
  tally: Tally;
  /** The sessions it is compared with. */
  other: Tally;
};

export interface PatternResult {
  /** Clearest first. */
  patterns: Pattern[];
  /** Per weekday and part of the day; undefined where nothing was planned. */
  slots: Map<string, Tally>;
  /** Sessions looked at. */
  sessions: number;
}

export const slotKey = (day: number, part: DayPart) => `${day}:${part}`;

const shiftDays = (iso: IsoDate, days: number): IsoDate => {
  const d = new Date(`${iso}T12:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function patternsOf(input: {
  profile: Profile;
  /** Monday of the running week, which is not looked at. */
  weekStart: IsoDate;
  planned: readonly PlannedSession[];
  logs: readonly LoggedActivity[];
}): PatternResult {
  const { profile, weekStart } = input;
  const { weeks, minSessions, minGap, good, bad, lengths, shown } = PATTERN_TUNING;
  const from = shiftDays(weekStart, -weeks * 7);
  const pauses = pausePeriods(profile, weekStart);
  const logged = new Set(input.logs.flatMap((l) => l.plannedSessionId ?? []));
  const rows = input.planned
    // Moved sessions live on in the one they became; what was only proposed was never planned.
    .filter((s) => s.profileId === profile.id && s.status !== 'moved' && s.status !== 'proposed')
    .map((s) => ({ s, date: s.start.slice(0, 10) }))
    .filter(({ date }) => from <= date && date < weekStart && !pauses.some((p) => p.from <= date && date <= p.to))
    .map(({ s, date }) => ({
      s,
      hit: s.status === 'done' || logged.has(s.id),
      day: isoWeekday(new Date(`${date}T12:00`)) - 1,
      part: dayPartOf(Number(s.start.slice(11, 13))),
    }));
  type Row = (typeof rows)[number];
  const tally = (xs: readonly Row[]): Tally => ({ hit: xs.filter((x) => x.hit).length, of: xs.length });
  const rate = (x: Tally) => x.hit / x.of;

  const found: Pattern[] = [];
  /** Keeps a pattern when both sides have enough sessions and `in` is clearly better (or worse) than the rest. */
  const compare = (id: string, kind: PatternKind, among: readonly Row[], within: (r: Row) => boolean) => {
    const a = tally(among.filter(within));
    const b = tally(among.filter((r) => !within(r)));
    if (Math.min(a.of, b.of) < minSessions) return;
    const gap = kind.kind === 'slot-bad' ? rate(b) - rate(a) : rate(a) - rate(b);
    const clear = kind.kind === 'slot-bad' ? rate(a) <= bad : rate(a) >= good;
    if (clear && gap >= minGap) found.push({ ...kind, id, tally: a, other: b });
  };

  const slots = new Map<string, Tally>();
  for (let day = 0; day < 7; day++)
    for (const part of DAY_PARTS) {
      const within = (r: Row) => r.day === day && r.part === part;
      const t = tally(rows.filter(within));
      if (t.of === 0) continue;
      slots.set(slotKey(day, part), t);
      compare(slotPatternId(true, day, part), { kind: 'slot-good', day, part }, rows, within);
      compare(slotPatternId(false, day, part), { kind: 'slot-bad', day, part }, rows, within);
    }

  // A coach plan sets its own lengths, so only the others can teach something about them.
  const own = rows.filter((r) => !r.s.programmeId);
  const before = found.length;
  for (const maxMin of lengths) {
    if ((profile.preferredSessionMin ?? Infinity) <= maxMin) continue;
    compare(`length:${maxMin}`, { kind: 'length', maxMin }, own, (r) => r.s.durationMin <= maxMin);
  }
  // One length is enough: the clearest.
  const byLength = found.splice(before).sort((a, b) => gapOf(b) - gapOf(a));
  found.push(...byLength.slice(0, 1));

  for (const activityTypeId of new Set(rows.map((r) => r.s.activityTypeId))) {
    // The mix knows only activities the person likes, and "more" only once.
    if (!profile.hobbies.includes(activityTypeId)) continue;
    if (profile.activityMix?.some((m) => m.activityTypeId === activityTypeId)) continue;
    compare(
      `activity:${activityTypeId}`,
      { kind: 'activity', activityTypeId },
      rows,
      (r) => r.s.activityTypeId === activityTypeId,
    );
  }
  compare(TOGETHER_PATTERN, { kind: 'together' }, rows, (r) => (r.s.withProfileIds?.length ?? 0) > 0);

  const answered = new Set((profile.patternAnswers ?? []).map((a) => a.id));
  const patterns = found
    .filter((p) => !answered.has(p.id))
    .sort((a, b) => gapOf(b) - gapOf(a) || a.id.localeCompare(b.id))
    .slice(0, shown);
  return { patterns, slots, sessions: rows.length };
}

const gapOf = (p: Pattern) => Math.abs(p.tally.hit / p.tally.of - p.other.hit / p.other.of);
