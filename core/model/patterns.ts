import type { WeekbeatDB } from './db.ts';
import { ValidationError } from './repo.ts';
import type { Id, Profile } from './types.ts';

/**
 * The person's answers to patterns (#138). A pattern is derived from plans and logs (`core/game/patterns.ts`); stored
 * is only what the person said to it, under the pattern's id. Times are slots: a weekday and a part of the day.
 */

export const DAY_PARTS = ['morning', 'midday', 'afternoon', 'evening'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

/** Part of the day a session starts in; the hours are only a way to group, no training advice. */
export function dayPartOf(hour: number): DayPart {
  return hour < 11 ? 'morning' : hour < 14 ? 'midday' : hour < 17 ? 'afternoon' : 'evening';
}

/** `day`: 0 = Monday … 6 = Sunday. */
export const slotPatternId = (good: boolean, day: number, part: DayPart) =>
  `${good ? 'slot-good' : 'slot-bad'}:${day}:${part}`;
export const TOGETHER_PATTERN = 'together';

/** Ids of the patterns the person wants the planner to follow. */
export const followedPatterns = (profile: Profile): ReadonlySet<string> =>
  new Set((profile.patternAnswers ?? []).filter((a) => a.answer === 'use').map((a) => a.id));

/** The setting a pattern's change writes, when it is one the person already has. */
export interface PatternChange {
  sessionMin?: number;
  moreOf?: Id;
}

/** Saves the person's answer; following a pattern may also change their usual length or their mix. */
export async function answerPattern(
  db: WeekbeatDB,
  profileId: Id,
  id: string,
  answer: 'use' | 'no',
  change: PatternChange = {},
): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(profileId);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    const { sessionMin, moreOf } = answer === 'use' ? change : {};
    await db.profiles.update(profileId, {
      patternAnswers: [...(p.patternAnswers ?? []).filter((a) => a.id !== id), { id, answer }],
      ...(sessionMin === undefined ? {} : { preferredSessionMin: sessionMin }),
      ...(moreOf === undefined
        ? {}
        : {
            activityMix: [
              ...(p.activityMix ?? []).filter((m) => m.activityTypeId !== moreOf),
              { activityTypeId: moreOf, amount: 'more' as const },
            ],
          }),
    });
  });
}

/** Takes an answer back; the pattern may show again. */
export async function forgetPattern(db: WeekbeatDB, profileId: Id, id: string): Promise<void> {
  await db.transaction('rw', db.profiles, async () => {
    const p = await db.profiles.get(profileId);
    if (!p) throw new ValidationError('profile', 'Unknown profile');
    const rest = (p.patternAnswers ?? []).filter((a) => a.id !== id);
    await db.profiles.update(profileId, { patternAnswers: rest.length > 0 ? rest : undefined });
  });
}
