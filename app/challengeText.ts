import type { TFunction } from 'i18next';
import { isPaused, type Journey, type JourneyChallenges, type Profile } from '../core/index.ts';

/** A big challenge in words, e.g. "100 repetitions in one day". */
export const challengeText = (t: TFunction, unit: Journey['finds']['unit'], target: number) =>
  t(`journey.challenge.${unit}`, { count: target });

/** The challenge to offer today: none on a planned rest day or while the plan rests. */
export const challengeOpen = (profile: Profile, today: string, challenges: JourneyChallenges) =>
  isPaused(profile, today) || profile.restDays?.includes(today) ? undefined : challenges.open;
