import type { TFunction } from 'i18next';
import {
  GAME_TUNING,
  HOME_GEAR,
  MAX_COLLECT_GOALS,
  PAIRS,
  PATHS,
  activeEnrollment,
  blockActive,
  instrumentOf,
  isPaused,
  pairHas,
  pathById,
  rhythmPathOf,
  suggestPaths,
  type ActivityType,
  type Equipment,
  type Instrument,
  type IsoDate,
  type Journey,
  type JourneyRun,
  type Lang,
  type Path,
  type PlannedSession,
  type Profile,
  type Story,
} from '../core/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { BIG_GOAL_HASH } from './bigGoal.ts';
import { NUMBER_HASH, YEAR_HASH } from './collect.ts';
import { SONG_HASH } from './journeySongs.ts';
import { placeOfPath, type Pad } from './mixer.ts';
import { BLOCK_HASH, journeyHash, rhythmHash } from './pathPages.ts';
import { meHash } from './mePages.ts';
import { isPlain } from './plain.ts';
import type { PathWorld } from './practiceData.ts';
import { playsSport } from './sport.ts';
import { STORIES } from './stories/index.ts';
import { ADVENTURE_HASH } from './storyData.ts';
import { askHash } from './askHash.ts';
import { journeysFor, missingGear, poolJourney, seated, suggestJourneys } from './surpriseJourney.ts';
import { TRACK_HASH } from './trackData.ts';

/** The record crate on "Entdecken": what else there is, sorted by what the person feels like. */
export const MOODS = ['you', 'sport', 'short', 'outside', 'big', 'together', 'music'] as const;
export type Mood = (typeof MOODS)[number];

export type CrateRecord = { id: string; href: string } & (
  | { kind: 'journey'; journey: Journey; /** What it uses and is not at home. */ missing?: readonly Equipment[] }
  | { kind: 'routine'; path: Path }
  | { kind: 'story'; story: Story }
  | { kind: 'sport'; activity: ActivityType }
  | { kind: 'meet'; /** The next one somebody could come along to. */ session?: PlannedSession }
  | { kind: 'big' | 'year' | 'number' | 'block' | 'track' | 'song' }
);

/** Journeys made for a sport outside; their own texts name it. */
const OUTSIDE = new Set(['out-of-the-saddle', 'sure-footed', 'mountain-legs', 'climbing-grip']);
const OUTSIDE_ROUTINES = new Set(['mtb-balance', 'big-tour']);
/** Made for a bike: nothing for people without one (#288). */
const BIKE = new Set(['out-of-the-saddle', 'mtb-balance']);

export interface CrateInput {
  profile: Profile;
  today: IsoDate;
  world: PathWorld;
  runs: readonly Pick<JourneyRun, 'journeyId' | 'resting'>[];
  gear?: readonly Equipment[];
  /** The local time: what began earlier today is no session to ask someone to. */
  now?: string;
}

export const journeyRecord = (
  journey: Journey,
  gear: readonly Equipment[] = HOME_GEAR,
): CrateRecord & { kind: 'journey' } => {
  const missing = missingGear(journey, gear);
  return {
    id: `journey:${journey.id}`,
    href: journeyHash(journey.id),
    kind: 'journey',
    journey,
    ...(missing.length > 0 ? { missing } : {}),
  };
};

export const routineRecord = (path: Path): CrateRecord & { kind: 'routine' } => ({
  id: `routine:${path.id}`,
  href: rhythmHash(path.id),
  kind: 'routine',
  path,
});

/** What the person tried so far (#288), newest first: sports, skills and routines. No dates and no numbers. */
export function triedOf({
  profile,
  world,
  runs,
}: Pick<CrateInput, 'profile' | 'world'> & {
  runs: readonly Pick<JourneyRun, 'journeyId' | 'startedOn'>[];
}): CrateRecord[] {
  const own = <T extends { profileId: string }>(rows: readonly T[]) => rows.filter((r) => r.profileId === profile.id);
  const found: [string, CrateRecord][] = [
    ...own(world.logs)
      .filter((l) => !l.micro)
      .flatMap((l): [string, CrateRecord][] => {
        const activity = activityCatalogue.find((a) => a.id === l.activityTypeId);
        return activity ? [[l.start, sportRecord(activity)]] : [];
      }),
    ...runs.flatMap((r): [string, CrateRecord][] => {
      const journey = journeys.find((j) => j.id === r.journeyId);
      return journey ? [[r.startedOn, journeyRecord(journey)]] : [];
    }),
    ...own(world.enrollments).flatMap((e): [string, CrateRecord][] => {
      const path = pathById(e.pathId);
      return path ? [[e.startedOn, routineRecord(path)]] : [];
    }),
  ];
  const first = found.sort(([a], [b]) => a.localeCompare(b)).map(([, r]) => r);
  return [...new Map(first.map((r) => [r.id, r])).values()].reverse();
}

/** The next session somebody could be asked to: from tomorrow on, else today's. */
function nextToShare(planned: readonly PlannedSession[], profile: Profile, today: IsoDate, now: string) {
  const open = planned
    .filter((s) => s.profileId === profile.id && s.status === 'accepted' && !s.meet && s.start > now)
    .sort((a, b) => a.start.localeCompare(b.start));
  return open.find((s) => s.start.slice(0, 10) > today) ?? open[0];
}

/** Its id differs from the pad's (`sport:…`): the page finds what to focus by it. */
export const sportRecord = (activity: ActivityType): CrateRecord & { kind: 'sport' } => ({
  id: `record:${activity.id}`,
  href: meHash('mix'),
  kind: 'sport',
  activity,
});

/**
 * The sports the person has not picked: what rests first, then one of each kind in turn, new kinds before those they
 * know. Who does a wheelchair sport sees those first.
 */
export function sportRecords(profile: Profile): (CrateRecord & { kind: 'sport' })[] {
  const own = activityCatalogue.filter((a) => profile.hobbies.includes(a.id));
  const known = new Set(own.map((a) => a.category));
  const sits = own.some((a) => seated(a.id));
  const turns = new Map<string, number>();
  const ranked = activityCatalogue
    .filter((a) => !playsSport(profile, a.id))
    .map((activity) => {
      const turn = turns.get(activity.category) ?? 0;
      turns.set(activity.category, turn + 1);
      const rests = own.includes(activity);
      return {
        activity,
        rank: [rests ? 0 : 1, sits && !seated(activity.id) ? 1 : 0, turn, Number(known.has(activity.category))],
      };
    });
  const by = (a: number[], b: number[]) => a.map((x, i) => x - b[i]!).find((d) => d !== 0) ?? 0;
  return ranked.sort((a, b) => by(a.rank, b.rank)).map((r) => sportRecord(r.activity));
}

/** The goals there is room for: one big goal, and one of each kind that only adds up. More are on their pages. */
export function goalOffers(profile: Profile, today: IsoDate): CrateRecord[] {
  const all = profile.collectGoals ?? [];
  const own = all.filter((g) => g.kind !== 'year' || String(g.year) >= today.slice(0, 4));
  const room = (kind: 'year' | 'number') => all.length < MAX_COLLECT_GOALS && !own.some((g) => g.kind === kind);
  return [
    ...(profile.bigGoal && profile.bigGoal.date >= today
      ? []
      : [{ id: 'big', href: BIG_GOAL_HASH, kind: 'big' as const }]),
    ...(room('year') ? [{ id: 'year', href: YEAR_HASH, kind: 'year' as const }] : []),
    ...(room('number') ? [{ id: 'number', href: NUMBER_HASH, kind: 'number' as const }] : []),
  ];
}

/** The records of a mood, best fit first; what is already on the mixer is left out. */
export function crateOf({
  profile,
  today,
  world,
  runs,
  gear = [],
  now = today,
}: CrateInput): Record<Mood, CrateRecord[]> {
  const mine = world.enrollments.filter((e) => e.profileId === profile.id);
  const running = new Set(mine.filter((e) => !e.endedOn).map((e) => e.pathId));
  // What rests was unplugged and may come back.
  const plugged = runs.filter((r) => !r.resting);
  const isBike = (id: string) => activityCatalogue.find((a) => a.id === id)?.category === 'cycling';
  const rides =
    profile.hobbies.some(isBike) || world.logs.some((l) => l.profileId === profile.id && isBike(l.activityTypeId));
  const forBike = (id: string) => BIKE.has(id) && !rides;
  // What goes with a sport stays in front also when something for it is missing at home, the rest of those go last.
  const goes = new Set(journeysFor(profile.hobbies));
  const everything = [...HOME_GEAR, 'jumpRope' as const];
  const skills = suggestJourneys(journeys, plugged, everything, profile.hobbies, journeys.length, true)
    .filter((j) => !forBike(j.id))
    .map((j) => journeyRecord(j, gear));
  const last = (r: (typeof skills)[number]) => !!r.missing && !goes.has(r.journey.id);
  const journeyRecords: CrateRecord[] = [...skills.filter((r) => !last(r)), ...skills.filter(last)];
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
  const routines = PATHS.filter((p) => !running.has(p.id) && !forBike(p.id))
    .sort((a, b) => place(a) - place(b))
    .map(routineRecord);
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
  const goals = goalOffers(profile, today);
  const [big, year, number] = (['big', 'year', 'number'] as const).map((k) => goals.filter((g) => g.kind === k)) as [
    CrateRecord[],
    CrateRecord[],
    CrateRecord[],
  ];
  const block: CrateRecord[] = world.blocks.some((b) => b.profileId === profile.id && blockActive(b, today))
    ? []
    : [{ id: 'block', href: BLOCK_HASH, kind: 'block' }];
  const session = nextToShare(world.planned, profile, today, now);
  const meet: CrateRecord = {
    id: 'meet',
    href: session ? askHash(session) : '#/woche',
    kind: 'meet',
    ...(session ? { session } : {}),
  };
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
    sport: sportRecords(profile),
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

/** One skill to try right away: what fits best of those that need nothing that is missing at home. */
export const skillAtHand = ({ you, short }: Record<Mood, CrateRecord[]>): CrateRecord | undefined =>
  [...you, ...short].find((r) => r.kind === 'journey' && !r.missing);

/** The instruments a record makes play. A skill brings the routine of its kind along where none is running. */
const placesOf = (r: CrateRecord, alone: (journey: Journey) => boolean): Instrument[] => {
  if (r.kind === 'routine') return [placeOfPath(r.path)];
  if (r.kind === 'sport') return [instrumentOf(r.activity)];
  if (r.kind !== 'journey') return [];
  const brings = alone(r.journey) && pathById(rhythmPathOf(r.journey));
  return [poolJourney(r.journey) ? 'synth' : 'percussion', ...(brings ? [placeOfPath(brings)] : [])];
};

/** Where on the stage a record would play. */
export function stagePlaces(record: CrateRecord, { profile, world, runs }: CrateInput): Instrument[] {
  const walking = activeEnrollment(world.enrollments, profile.id, (id) => pathById(id)?.kind);
  return placesOf(record, (j) => !walking && !runs.some((r) => r.journeyId === j.id));
}

/** The records that make one instrument play: what rests first, then routines, skills and sports. */
export function crateFor(place: Instrument, input: CrateInput): CrateRecord[] {
  const { short, big, sport } = crateOf(input);
  const rests = (r: CrateRecord) =>
    (r.kind === 'journey' && input.runs.some((x) => x.resting && x.journeyId === r.journey.id)) ||
    (r.kind === 'sport' && input.profile.hobbies.includes(r.activity.id));
  const rank = (r: CrateRecord) => (rests(r) ? 0 : r.kind === 'routine' ? 1 : r.kind === 'journey' ? 2 : 3);
  return [...new Map([...short, ...big, ...sport].map((r) => [r.id, r])).values()]
    .filter((r) => stagePlaces(r, input).includes(place))
    .sort((a, b) => rank(a) - rank(b));
}

/** "Surprise me": something that goes onto the stage, never the one just shown; no sport Weekbeat cannot suggest. */
export function surpriseRecord(
  records: readonly CrateRecord[],
  shown?: string,
  random: () => number = Math.random,
): CrateRecord | undefined {
  const open = [...new Map(records.map((r) => [r.id, r])).values()].filter(
    (r) =>
      r.id !== shown &&
      (r.kind === 'routine' ||
        (r.kind === 'journey' && !poolJourney(r.journey) && !r.missing) ||
        (r.kind === 'sport' && r.activity.suggest !== 'never')),
  );
  return open[Math.floor(random() * open.length)];
}

/** An activity the person likes that goes with a skill: the two open an extra together (a game idea, see PAIRS). */
export function goesWith(record: CrateRecord, profile: Profile): ActivityType | undefined {
  if (record.kind !== 'journey' || isPlain(profile)) return undefined;
  const pairs = PAIRS.filter((p) => p.journeyIds.includes(record.journey.id));
  return activityCatalogue.find((a) => profile.hobbies.includes(a.id) && pairs.some((p) => pairHas(p, a)));
}

/** The small line below a title: what it goes with, what is missing, or what kind of thing it is. */
export function recordHint(
  r: CrateRecord,
  profile: Profile,
  t: TFunction,
  lang: Lang,
): { text: string; star?: true } | undefined {
  if (r.kind === 'journey' && r.missing) return { text: t('crate.needs', { gear: gearText(r.missing, t, lang) }) };
  const sport = goesWith(r, profile);
  if (sport) return { text: t('crate.goesWith', { name: sport.name[lang] }), star: true };
  if (r.kind === 'journey') return { text: t('crate.skill') };
  if (r.kind === 'sport')
    return { text: t(profile.hobbies.includes(r.activity.id) ? 'crate.sport.rests' : 'crate.sport.tag') };
  return r.kind === 'routine' ? { text: t('mixer.routine') } : undefined;
}

export const gearText = (gear: readonly Equipment[], t: TFunction, lang: Lang): string =>
  new Intl.ListFormat(lang).format(gear.map((g) => t(`equipment.${g}`)));

/** At most this many at once: an idea, not a list to work off. */
const MATES = 2;

/**
 * What goes with a sport or with the skill the person learns and is not plugged in yet (a game idea, see PAIRS).
 * Nothing where they have such a pair already, and none in the plain mode.
 */
export function matesOf(
  pad: Pad,
  pads: readonly Pad[],
  input: CrateInput,
  learning?: Pick<Journey, 'id'>,
): CrateRecord[] {
  if (isPlain(input.profile) || isPaused(input.profile, input.today)) return [];
  const { short, sport } = crateOf(input);
  if (pad.kind === 'skill') {
    const pairs = PAIRS.filter((p) => learning && p.journeyIds.includes(learning.id));
    const plays = activityCatalogue.filter((a) =>
      pads.some((p) => p.kind === 'sport' && p.activityIds?.includes(a.id)),
    );
    if (plays.some((a) => pairs.some((p) => pairHas(p, a)))) return [];
    return sport
      .filter((r) => r.kind === 'sport' && r.activity.suggest !== 'never' && pairs.some((p) => pairHas(p, r.activity)))
      .slice(0, MATES);
  }
  if (pad.kind !== 'sport') return [];
  const pairs = PAIRS.filter((p) => activityCatalogue.some((a) => pad.activityIds?.includes(a.id) && pairHas(p, a)));
  const has = (id: string) => pairs.some((p) => p.journeyIds.includes(id));
  if (learning && has(learning.id)) return [];
  return short.filter((r) => r.kind === 'journey' && has(r.journey.id)).slice(0, MATES);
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
    case 'sport':
      return {
        title: record.activity.name[lang],
        does: t('crate.sport.does', { kind: t(`activityCategories.${record.activity.category}`) }),
        feeds: t('crate.sport.feeds', { place: t(`stage.places.${instrumentOf(record.activity)}`) }),
        opens: t('crate.sport.opens'),
      };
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
