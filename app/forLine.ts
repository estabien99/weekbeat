import type { TFunction } from 'i18next';
import type { Id, Instrument, Lang, Profile } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { leadingAim } from './aim.ts';
import { helpsGoal, serves, type WeekBar } from './brings.ts';
import { INSTRUMENT_OF, type PlaceId } from './concert.ts';
import { shortName } from './shortName.ts';

/** Something in the week: a session, a practice day or something short. */
export interface Plays {
  activityTypeId?: Id;
  /** Practises the skill being learned. */
  skill?: boolean;
  small?: boolean;
}

const hasGoal = (profile: Profile) => {
  const aim = leadingAim(profile);
  return !!aim && aim.kind !== 'open';
};

/** What a session is for, by the same places as the stage (#384). */
export function partOf(profile: Profile, bars: readonly WeekBar[], x: Plays): { place: PlaceId; bar?: WeekBar } {
  if (x.skill) return { place: 'skill' };
  if (!x.activityTypeId || x.small) return { place: 'short' };
  const bar = bars.find((b) => serves(b, x.activityTypeId!));
  if (bar) return { place: bar.id as PlaceId, bar };
  return { place: !hasGoal(profile) || helpsGoal(profile, bars, x.activityTypeId) ? 'sport' : 'guest' };
}

export const instrumentOf = (profile: Profile, bars: readonly WeekBar[], x: Plays): Instrument =>
  INSTRUMENT_OF[partOf(profile, bars, x).place];

/**
 * One line that says what it is for, in the same words on every page: "Für dein Ziel: Kraft", "Einfach für dich".
 * Without a goal there is nothing to say.
 */
export function forLine(
  profile: Profile,
  bars: readonly WeekBar[],
  x: Plays,
  t: TFunction,
  lang: Lang,
): { text: string; goal: boolean } | undefined {
  if (!hasGoal(profile)) return undefined;
  const { place, bar } = partOf(profile, bars, x);
  if (bar) {
    const sport = activityCatalogue.find((a) => a.id === bar.activityTypeId);
    const name = sport ? shortName(sport.name[lang]) : t(`stage.place.${place}`);
    return { text: t('crate.for.goal', { name }), goal: true };
  }
  if (place === 'sport' || (place === 'skill' && leadingAim(profile)?.kind === 'skill'))
    return { text: t('stage.forGoal'), goal: true };
  return { text: t(`crate.for.${place}`), goal: false };
}
