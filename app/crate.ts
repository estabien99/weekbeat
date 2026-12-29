import type { TFunction } from 'i18next';
import {
  GAME_TUNING,
  MAX_COLLECT_GOALS,
  PATHS,
  blockActive,
  suggestPaths,
  type Equipment,
  type IsoDate,
  type Journey,
  type JourneyRun,
  type Lang,
  type Path,
  type Profile,
  type Story,
} from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { BIG_GOAL_HASH } from './bigGoal.ts';
import { NUMBER_HASH, YEAR_HASH } from './collect.ts';
import { SONG_HASH } from './journeySongs.ts';
import { BLOCK_HASH, journeyHash, rhythmHash } from './pathPages.ts';
import { isPlain } from './plain.ts';
import type { PathWorld } from './practiceData.ts';
import { STORIES } from './stories/index.ts';
import { ADVENTURE_HASH } from './storyData.ts';
import { poolJourney, suggestJourneys } from './surpriseJourney.ts';
import { TRACK_HASH } from './trackData.ts';

/** The record crate on "Entdecken": what else there is, sorted by what the person feels like. */
export const MOODS = ['you', 'short', 'outside', 'big', 'together', 'music'] as const;
export type Mood = (typeof MOODS)[number];

export type CrateRecord = { id: string; href: string } & (
  | { kind: 'journey'; journey: Journey }
  | { kind: 'routine'; path: Path }
  | { kind: 'story'; story: Story }
  | { kind: 'big' | 'year' | 'number' | 'block' | 'meet' | 'track' | 'song' }
);

/** Journeys made for a sport outside; their own texts name it. */
const OUTSIDE = new Set(['out-of-the-saddle', 'sure-footed', 'mountain-legs', 'climbing-grip']);
const OUTSIDE_ROUTINES = new Set(['mtb-balance', 'big-tour']);

export interface CrateInput {
  profile: Profile;
  today: IsoDate;
  world: PathWorld;
  runs: readonly Pick<JourneyRun, 'journeyId'>[];
  gear?: readonly Equipment[];
}

/** The records of a mood, best fit first; what is already on the mixer is left out. */
export function crateOf({ profile, today, world, runs, gear = [] }: CrateInput): Record<Mood, CrateRecord[]> {
  const mine = world.enrollments.filter((e) => e.profileId === profile.id);
  const running = new Set(mine.filter((e) => !e.endedOn).map((e) => e.pathId));
  const journeyRecords = suggestJourneys(journeys, runs, gear, profile.hobbies, journeys.length, true).map(
    (journey): CrateRecord => ({
      id: `journey:${journey.id}`,
      href: journeyHash(journey.id),
      kind: 'journey',
      journey,
    }),
  );
  const suggested = suggestPaths({
    profile,
    paths: PATHS,
    logs: world.logs,
    planned: world.planned,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today,
    walkedPathIds: mine.map((e) => e.pathId),
  }).map((s) => s.pathId);
  const place = (p: Path) => (suggested.includes(p.id) ? suggested.indexOf(p.id) : suggested.length);
  const routines = PATHS.filter((p) => !running.has(p.id))
    .sort((a, b) => place(a) - place(b))
    .map((path): CrateRecord & { kind: 'routine' } => ({
      id: `routine:${path.id}`,
      href: rhythmHash(path.id),
      kind: 'routine',
      path,
    }));
  const plain = isPlain(profile);
  const told = profile.adventures?.at(-1)?.storyId;
  const stories = plain
    ? []
    : STORIES.filter((s) => s.id !== told).map((story): CrateRecord => ({
        id: `story:${story.id}`,
        href: ADVENTURE_HASH,
        kind: 'story',
        story,
      }));
  const big: CrateRecord[] =
    profile.bigGoal && profile.bigGoal.date >= today ? [] : [{ id: 'big', href: BIG_GOAL_HASH, kind: 'big' }];
  // Goals that only add up: one of each kind to find here, more on their page.
  const own = (profile.collectGoals ?? []).filter((g) => g.kind === 'number' || String(g.year) >= today.slice(0, 4));
  const room = (profile.collectGoals ?? []).length < MAX_COLLECT_GOALS;
  const year: CrateRecord[] =
    room && !own.some((g) => g.kind === 'year') ? [{ id: 'year', href: YEAR_HASH, kind: 'year' }] : [];
  const number: CrateRecord[] =
    room && !own.some((g) => g.kind === 'number') ? [{ id: 'number', href: NUMBER_HASH, kind: 'number' }] : [];
  const block: CrateRecord[] = world.blocks.some((b) => b.profileId === profile.id && blockActive(b, today))
    ? []
    : [{ id: 'block', href: BLOCK_HASH, kind: 'block' }];
  const meet: CrateRecord = { id: 'meet', href: '#/woche', kind: 'meet' };
  const pool = (r: CrateRecord) => r.kind === 'journey' && poolJourney(r.journey);
  const long = routines.filter((r) => r.path.kind !== 'micro');
  const breaks = routines.filter((r) => r.path.kind === 'micro');
  const first = <T>(list: readonly T[]) => list.slice(0, 1);
  return {
    you: [
      ...first(journeyRecords),
      ...(profile.style === 'adventure' && !told ? first(stories) : first(routines)),
      ...journeyRecords.slice(1, 2),
      ...big,
      ...(told ? [] : first(stories).filter(() => profile.style !== 'adventure')),
      meet,
      ...year,
      ...journeyRecords.slice(2, 4),
      ...number,
      ...first(breaks),
    ].filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i),
    short: [...journeyRecords.filter((r) => !pool(r)), ...breaks, ...number, ...block],
    outside: [
      ...journeyRecords.filter((r) => r.kind === 'journey' && OUTSIDE.has(r.journey.id)),
      ...big,
      ...long.filter((r) => OUTSIDE_ROUTINES.has(r.path.id)),
    ],
    big: [...big, ...year, ...number, ...stories, ...journeyRecords.filter(pool), ...long, ...block],
    together: [meet, ...journeyRecords.filter(pool), ...(world.coop ? long : [])],
    music: plain
      ? []
      : [
          { id: 'track', href: TRACK_HASH, kind: 'track' },
          { id: 'song', href: SONG_HASH, kind: 'song' },
        ],
  };
}

export interface RecordText {
  title: string;
  does: string;
  feeds: string;
  opens: string;
}

/** What a record asks for, what it feeds and what it opens. */
export function recordText(record: CrateRecord, t: TFunction, lang: Lang): RecordText {
  switch (record.kind) {
    case 'journey': {
      const { journey } = record;
      const routine = journey.fork && PATHS.find((p) => p.id === journey.fork!.rhythm.pathId);
      return {
        title: journey.name[lang],
        does: t(poolJourney(journey) ? 'crate.journey.pool' : 'crate.journey.does', { count: journey.steps.length }),
        feeds: t(`journey.area.${journey.area}`),
        opens: routine ? t('crate.journey.fork', { name: routine.name[lang] }) : t('crate.journey.opens'),
      };
    }
    case 'routine': {
      const forks = journeys.filter((j) => j.fork?.rhythm.pathId === record.path.id);
      return {
        title: record.path.name[lang],
        does: record.path.summary[lang],
        feeds: t(record.path.kind === 'micro' ? 'crate.routine.breaks' : 'crate.routine.feeds'),
        opens:
          forks.length > 0
            ? t('crate.routine.fork', { names: forks.map((j) => j.name[lang]).join(', ') })
            : t('crate.routine.opens'),
      };
    }
    case 'story':
      return {
        title: record.story.name[lang],
        does: t('crate.story.does'),
        feeds: t('crate.story.feeds'),
        opens: t('crate.story.opens', { max: GAME_TUNING.storyScenesPerWeek }),
      };
    default:
      return {
        title: t(`crate.${record.kind}.title`),
        does: t(`crate.${record.kind}.does`),
        feeds: t(`crate.${record.kind}.feeds`),
        opens: t(`crate.${record.kind}.opens`),
      };
  }
}
