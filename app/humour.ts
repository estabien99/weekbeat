import type { TFunction } from 'i18next';
import type { Profile } from '../core/index.ts';
import { isPlain } from './plain.ts';

/** Where a joke may stand; its lines are in `jokes.<place>` of the texts. */
export type JokePlace =
  | 'slot-good'
  | 'slot-bad'
  | 'length'
  | 'activity'
  | 'together'
  | 'keep'
  | 'new'
  | 'quieter'
  | 'louder'
  | 'pause'
  | 'rest'
  | 'sunday'
  | 'tour';

/** Off (in the plain mode, without a choice), light (otherwise without a choice) or cheeky (#138). Jokes never carry a fact: everything reads the same without them. */
export const humourOf = (profile: Pick<Profile, 'humour' | 'game'>) =>
  profile.humour ?? (isPlain(profile) ? 'off' : 'light');

/** A joke in the person's tone, or nothing. The same `seed` (e.g. the week) always gives the same line. */
export function joke(
  t: TFunction,
  profile: Pick<Profile, 'humour' | 'game'>,
  place: JokePlace,
  seed = 0,
  values: Record<string, unknown> = {},
): string | undefined {
  const humour = humourOf(profile);
  if (humour === 'off') return undefined;
  const lines = t(`jokes.${place}.${humour}`, { returnObjects: true, ...values }) as unknown as string[];
  return lines[seed % lines.length];
}
