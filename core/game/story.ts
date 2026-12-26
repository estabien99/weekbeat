import type { AdventureRun, I18nText, Id, IsoDate, LoggedActivity, Profile } from '../model/types.ts';
import { mergedSessions } from '../model/merge.ts';
import { mondayOf } from '../paths/progress.ts';
import { GAME_TUNING } from './tuning.ts';

/** Stories that move on with every session (#218). A story is data; what is open is derived from the logs. */

/** A line of a scene; with `if`, only for those who picked that choice earlier. */
export interface StoryLine {
  text: I18nText;
  if?: Id;
}

export interface StoryChoice {
  id: Id;
  label: I18nText;
  /** What comes on board with this choice, shown once the scene after it is read. */
  find: I18nText;
}

export interface StoryScene {
  title: I18nText;
  lines: StoryLine[];
  /** The scene ends with a decision; the next one opens only after it. */
  choices?: StoryChoice[];
}

export interface Story {
  id: Id;
  name: I18nText;
  teaser: I18nText;
  /** Heading of what the choices bring along. */
  collects: I18nText;
  /** In order; every episode has scenes of its own. */
  episodes: { title: I18nText; scenes: StoryScene[] }[];
}

export interface StoryState {
  story: Story;
  run: AdventureRun;
  /** The scene the person is at: its place in the whole story, its episode and its place there (from 0). */
  at: number;
  scenes: number;
  episode: number;
  sceneOfEpisode: number;
  scene: StoryScene;
  /** A decision is due before the story goes on. */
  choose: boolean;
  /** The next scene is open and can be read now. */
  next: boolean;
  finished: boolean;
}

const scenesOf = (story: Story): StoryScene[] => story.episodes.flatMap((e) => e.scenes);

/** The plan rests that day (pause or health hold): the story rests with it. */
function rests(profile: Pick<Profile, 'pauses' | 'health'>, on: IsoDate): boolean {
  const h = profile.health;
  if (h?.flagged && on >= h.checkedOn && (!h.clearedOn || on < h.clearedOn)) return true;
  return !!profile.pauses?.some((p) => p.from <= on && on <= p.to);
}

/**
 * How many scenes are open: the first at once, one more for each finished session of any kind since the start, up to
 * `storyScenesPerWeek` a week, so training more never tells the story faster.
 */
export function openScenes(
  profile: Pick<Profile, 'id' | 'pauses' | 'health'>,
  run: AdventureRun,
  logs: readonly LoggedActivity[],
): number {
  const weeks = new Map<IsoDate, number>();
  for (const { primary } of mergedSessions(logs.filter((l) => l.profileId === profile.id))) {
    if (primary.start < run.startedAt || rests(profile, primary.start.slice(0, 10))) continue;
    const week = mondayOf(primary.start.slice(0, 10));
    weeks.set(week, (weeks.get(week) ?? 0) + 1);
  }
  return [...weeks.values()].reduce((n, sessions) => n + Math.min(sessions, GAME_TUNING.storyScenesPerWeek), 1);
}

/** The newest run of a story the app still knows. */
export function storyState(
  profile: Pick<Profile, 'id' | 'pauses' | 'health' | 'adventures'>,
  stories: readonly Story[],
  logs: readonly LoggedActivity[],
): StoryState | undefined {
  const run = profile.adventures?.at(-1);
  const story = run && stories.find((s) => s.id === run.storyId);
  if (!run || !story) return undefined;
  const scenes = scenesOf(story);
  const at = Math.min(run.at, scenes.length - 1);
  const scene = scenes[at]!;
  let episode = 0;
  let sceneOfEpisode = at;
  while (sceneOfEpisode >= story.episodes[episode]!.scenes.length) {
    sceneOfEpisode -= story.episodes[episode]!.scenes.length;
    episode++;
  }
  const choose = !!scene.choices && !scene.choices.some((c) => run.picks.includes(c.id));
  const finished = at === scenes.length - 1;
  return {
    story,
    run,
    at,
    scenes: scenes.length,
    episode,
    sceneOfEpisode,
    scene,
    choose,
    next: !finished && !choose && openScenes(profile, run, logs) > at + 1,
    finished,
  };
}

/** The lines of a scene that fit the choices made so far. */
export const linesOf = (scene: StoryScene, picks: readonly Id[]): I18nText[] =>
  scene.lines.filter((l) => l.if === undefined || picks.includes(l.if)).map((l) => l.text);

/** What has come on board: the picks of the scenes before the current one. */
export const findsOf = (story: Story, run: AdventureRun): StoryChoice[] =>
  scenesOf(story)
    .slice(0, run.at)
    .flatMap((s) => s.choices?.filter((c) => run.picks.includes(c.id)) ?? []);
