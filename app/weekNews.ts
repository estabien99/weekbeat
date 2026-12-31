import {
  gameState,
  isoWeek,
  isPaused,
  toIsoDate,
  trackAlbums,
  type GameMode,
  type PracticeSet,
  type Song,
  type StoryState,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { crateOf, type CrateInput, type CrateRecord } from './crate.ts';
import { byWhy } from './crateWhy.ts';
import { modeOf } from './mode.ts';
import { padHash } from './pathPages.ts';
import { isPlain } from './plain.ts';
import { mondayIso } from './trackData.ts';

/** What is new on "Heute" this week (#288): one thing at a time. */
export type WeekNews =
  | { kind: 'level'; key: string; level: number }
  | { kind: 'record'; key: string; song: Song }
  | { kind: 'story'; key: string }
  | { kind: 'try'; key: string; record: CrateRecord };

export interface NewsInput extends CrateInput {
  sets: readonly PracticeSet[];
  gameMode?: GameMode;
  story?: StoryState | null;
  /** Keys of what the person opened or put away. */
  seen: ReadonlySet<string>;
}

/** Last week's record is news for this many days. */
const RECORD_DAYS = 3;
/** Ideas of one kind that take turns, so that week after week it is another one. */
const TURNS = 4;
/** What there is to try, one kind a week. */
const KINDS = ['journey', 'meet', 'sport', 'routine'] as const;

const noon = (iso: string) => new Date(`${iso}T12:00`);

/** A level that this week brought; nothing for the first week, which starts at one. */
function newLevel({ profile, gameMode, world, today }: NewsInput, weekStart: string): number | undefined {
  const state = (day: string) =>
    gameState({
      profile,
      gameMode,
      logs: world.logs.filter((l) => l.start.slice(0, 10) <= day),
      planned: world.planned,
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today: day,
    });
  const now = state(today);
  if (!now || now.level === 1) return undefined;
  const sunday = noon(weekStart);
  sunday.setDate(sunday.getDate() - 1);
  const before = state(toIsoDate(sunday))?.level ?? 1;
  return now.level > before ? now.level : undefined;
}

/** One thing to try, the same all week: the kinds take turns, and what is already going on is left out. */
export function toTry(input: CrateInput, week: number): CrateRecord | undefined {
  // By hand Weekbeat suggests only when asked (#358).
  if (modeOf(input.profile) === 'hand') return undefined;
  const { you, sport, short, big } = crateOf(input);
  const { profile, world, runs, today } = input;
  const learning = runs.some((r) => !r.resting);
  const walking = world.enrollments.some((e) => e.profileId === profile.id && !e.endedOn);
  const skills = [...new Map([...you, ...short].map((r) => [r.id, r])).values()].filter(
    (r) => r.kind === 'journey' && !r.missing,
  );
  const of: Record<(typeof KINDS)[number], CrateRecord[]> = {
    journey: learning ? [] : byWhy(skills, input),
    meet: you.filter((r) => r.kind === 'meet' && r.session && r.session.start.slice(0, 10) > today),
    // Who likes it simple has their sport.
    sport:
      modeOf(profile) === 'simple'
        ? []
        : byWhy(
            sport.filter((r) => r.kind === 'sport' && r.activity.suggest !== 'never'),
            input,
          ),
    routine: walking
      ? []
      : byWhy(
          [...short, ...big].filter((r) => r.kind === 'routine'),
          input,
        ),
  };
  const turn = KINDS.map((_, i) => KINDS[(week + i) % KINDS.length]!);
  const kind = turn.find((k) => of[k].length > 0);
  if (!kind) return undefined;
  const list = of[kind].slice(0, TURNS);
  return list[Math.floor(week / KINDS.length) % list.length];
}

/** Not asked while the plan rests: the page leaves the card out. */
export function weekNews(input: NewsInput): WeekNews | undefined {
  const { profile, today, world, sets, seen, story } = input;
  if (isPaused(profile, today)) return undefined;
  const weekStart = mondayIso(noon(today));
  const { week } = isoWeek(noon(today));
  const fresh = (n: WeekNews | undefined) => (n && !seen.has(n.key) ? n : undefined);
  const key = (what: string) => `${profile.id} ${weekStart} ${what}`;
  const own = world.logs.filter((l) => l.profileId === profile.id);
  const news: (() => WeekNews | undefined)[] = [];
  if (!isPlain(profile)) {
    news.push(
      () => {
        const level = newLevel(input, weekStart);
        return level ? { kind: 'level', key: key(`level ${level}`), level } : undefined;
      },
      () => {
        const days = Math.round((noon(today).getTime() - noon(weekStart).getTime()) / 86_400_000);
        if (days >= RECORD_DAYS) return undefined;
        const song = trackAlbums({
          profileId: profile.id,
          weekStart,
          logs: own,
          planned: world.planned,
          sets,
          catalogue: activityCatalogue,
        })[0]?.songs[0];
        const last = noon(weekStart);
        last.setDate(last.getDate() - 7);
        return song?.track.weekStart === mondayIso(last) ? { kind: 'record', key: key('record'), song } : undefined;
      },
      () =>
        story && !story.run.resting && (story.next || story.choose) ? { kind: 'story', key: key('story') } : undefined,
    );
  }
  news.push(() => {
    // The first days have enough that is new.
    const put = key('try');
    const record = own.some((l) => l.start < weekStart) ? toTry(input, week) : undefined;
    return record && { kind: 'try', key: put, record };
  });
  for (const n of news) {
    const found = fresh(n());
    if (found) return found;
  }
  return undefined;
}

const KEY = 'weekbeat.news';
const KEPT = 20;

export function readSeen(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberSeen(key: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...readSeen(), key].slice(-KEPT)));
  } catch {
    // Without storage it is there again next time.
  }
}

const RECORD = 'platte ';
/** "Entdecken" with this record pulled out of the crate. */
export const recordHash = (r: CrateRecord): string => padHash(RECORD + r.id);
export const recordIdOf = (pad: string | undefined): string | undefined =>
  pad?.startsWith(RECORD) ? pad.slice(RECORD.length) : undefined;
