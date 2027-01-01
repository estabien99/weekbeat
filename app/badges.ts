import type { TFunction } from 'i18next';
import {
  ALL_PATHS,
  GAME_TUNING,
  challengeBadges,
  pairBadges,
  pathBadges,
  pathById,
  starBadges,
  type Badge,
  type GameState,
  type IsoDate,
  type Lang,
  type PathAwardInput,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { challengeText } from './challengeText.ts';
import { db } from './db.ts';
import { pairName } from './pairs.ts';
import { challengeWeeks } from './weekChallengeData.ts';

/** What the badges come from; the household too, for what people do together. */
export async function loadBadgeData(profile: Pick<Profile, 'id' | 'householdId'>) {
  const [household, people, logs, planned, enrollments, blocks, sets, runs] = await Promise.all([
    db.households.get(profile.householdId),
    db.profiles.where('householdId').equals(profile.householdId).toArray(),
    db.loggedActivities.toArray(),
    db.plannedSessions.toArray(),
    db.pathEnrollments.toArray(),
    db.practiceBlocks.toArray(),
    db.practiceSets.toArray(),
    db.journeyRuns.where('profileId').equals(profile.id).toArray(),
  ]);
  return { gameMode: household?.gameMode, people, logs, planned, enrollments, blocks, sets, runs };
}
export type BadgeData = Awaited<ReturnType<typeof loadBadgeData>>;

/** Every badge a person has, oldest first, the same under "Ich" and on "Heute" (#395). */
export function badgesFrom(
  profile: Profile,
  data: BadgeData,
  state: GameState,
  today: IsoDate,
): { awards: PathAwardInput; badges: Badge[] } {
  // Paths (#107 G): badges for finished paths and tried variants, and the current step as the week's quest.
  const awards: PathAwardInput = {
    profile,
    profiles: data.people,
    enrollments: data.enrollments,
    paths: ALL_PATHS,
    logs: data.logs,
    planned: data.planned,
    catalogue: activityCatalogue,
    blocks: data.blocks,
    sets: data.sets,
    rules: knowledgeRules,
    exercises: exerciseLibrary,
    today,
  };
  const journeyInput = { ...awards, journeys, runs: data.runs, sessions: data.planned };
  const badges = [
    ...state.badges,
    ...pathBadges(awards),
    ...challengeBadges({ ...journeyInput, restDays: profile.restDays }),
    ...pairBadges(journeyInput),
    ...starBadges(
      profile.id,
      challengeWeeks(profile, today, { logs: data.logs, planned: data.planned, sets: data.sets }),
    ),
  ].sort((a, b) => a.earnedAt.localeCompare(b.earnedAt));
  return { awards, badges };
}

export function badgeLabel(b: Badge, t: TFunction, lang: Lang): string {
  const [base = '', arg, target, branchId] = b.key.split(':');
  const journey = base === 'challenge' && journeys.find((j) => j.id === arg);
  if (journey) {
    const what = challengeText(t, journey.finds.unit, Number(target));
    const name = (journey.fork?.branches.find((x) => x.id === branchId) ?? journey).name[lang];
    return t('game.badges.challenge', { name, what });
  }
  if (base === 'first-category') return t('game.badges.first-category', { category: t(`activityCategories.${arg}`) });
  if (base === 'pair') return t('game.badges.pair', { name: pairName(t, arg ?? '') });
  if (base === 'path-finished')
    return t(pathById(arg ?? '')?.kind === 'plan' ? 'plans.overTitle' : 'game.badges.path-finished', {
      name: pathById(arg ?? '')?.name[lang] ?? arg,
    });
  if (base === 'variants-tried') {
    return t('game.badges.variants-tried', { name: exerciseLibrary.find((e) => e.id === arg)?.name[lang] ?? arg });
  }
  if (base === 'variety-week') return t('game.badges.variety-week', { count: GAME_TUNING.badgeVarietyWeek });
  return t(`game.badges.${base}`, { count: Number(arg) });
}
