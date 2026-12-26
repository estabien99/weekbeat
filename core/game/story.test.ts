import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  declineStories,
  nextScene,
  pickInStory,
  restAdventure,
  resumeAdventure,
  startAdventure,
} from '../model/adventure.ts';
import { WeekbeatDB, exportAll, importAll } from '../model/db.ts';
import { createHousehold } from '../model/repo.ts';
import type { AdventureRun, LoggedActivity } from '../model/types.ts';
import { findsOf, linesOf, openScenes, storyState, type Story } from './story.ts';

const text = (s: string) => ({ de: s, en: s });
const story: Story = {
  id: 's',
  name: text('S'),
  teaser: text('T'),
  collects: text('C'),
  episodes: [
    {
      title: text('1'),
      scenes: [
        {
          title: text('a'),
          lines: [{ text: text('a') }],
          choices: [
            { id: 'left', label: text('l'), find: text('L') },
            { id: 'right', label: text('r'), find: text('R') },
          ],
        },
      ],
    },
    {
      title: text('2'),
      scenes: [
        {
          title: text('b'),
          lines: [{ text: text('b') }, { if: 'left', text: text('bl') }, { if: 'right', text: text('br') }],
        },
        { title: text('c'), lines: [{ text: text('c') }] },
      ],
    },
  ],
};
const run = (over: Partial<AdventureRun> = {}): AdventureRun => ({
  storyId: 's',
  startedAt: '2026-11-23T12:00',
  at: 0,
  picks: [],
  ...over,
});
const log = (id: string, start: string, over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id,
  profileId: 'p',
  activityTypeId: 'yoga',
  start,
  durationMin: 30,
  source: 'manual',
  ...over,
});
const p = { id: 'p' };

describe('what is open (#218)', () => {
  it('opens the first scene at once and one with each session since the start', () => {
    expect(openScenes(p, run(), [])).toBe(1);
    const logs = [
      log('before', '2026-11-23T08:00'),
      log('l1', '2026-11-23T18:00'),
      log('merged', '2026-11-23T18:05', { mergedIntoId: 'l1' }),
      log('micro', '2026-11-24T10:00', { micro: true }),
      log('other', '2026-11-24T18:00', { profileId: 'q' }),
    ];
    expect(openScenes(p, run(), logs)).toBe(2);
  });

  it('opens three a week at most, so more training tells nothing faster', () => {
    const week = ['23T18', '24T18', '25T18', '26T18', '27T18'].map((d) => log(d, `2026-11-${d}:00`));
    expect(openScenes(p, run(), week)).toBe(4);
    expect(openScenes(p, run(), [...week, log('next', '2026-11-30T18:00')])).toBe(5);
  });

  it('rests with the plan: nothing opens in a pause or while the health check holds', () => {
    const logs = [log('l1', '2026-11-24T18:00'), log('l2', '2026-11-27T18:00')];
    expect(openScenes({ ...p, pauses: [{ from: '2026-11-24', to: '2026-11-25' }] }, run(), logs)).toBe(2);
    const health = { checkedOn: '2026-11-24', flagged: true };
    expect(openScenes({ ...p, health }, run(), logs)).toBe(1);
    expect(openScenes({ ...p, health: { ...health, clearedOn: '2026-11-26' } }, run(), logs)).toBe(2);
  });
});

describe('where the story is', () => {
  const logs = [log('l1', '2026-11-23T18:00')];
  const at = (r: AdventureRun, l = logs) => storyState({ ...p, adventures: [r] }, [story], l);

  it('waits for the decision, then goes on as far as it is open', () => {
    expect(at(run())).toMatchObject({ choose: true, next: false, episode: 0, sceneOfEpisode: 0 });
    expect(at(run({ picks: ['left'] }))).toMatchObject({ choose: false, next: true });
    expect(at(run({ picks: ['left'] }), [])).toMatchObject({ next: false });
    expect(at(run({ at: 1, picks: ['left'] }))).toMatchObject({ next: false, episode: 1, finished: false });
    expect(at(run({ at: 2, picks: ['left'] }))).toMatchObject({ finished: true, sceneOfEpisode: 1, next: false });
  });

  it('remembers the way taken and what came on board', () => {
    const scene = story.episodes[1]!.scenes[0]!;
    expect(linesOf(scene, ['right']).map((l) => l.de)).toEqual(['b', 'br']);
    expect(findsOf(story, run({ picks: ['right'] }))).toEqual([]);
    expect(findsOf(story, run({ at: 1, picks: ['right'] })).map((f) => f.id)).toEqual(['right']);
  });

  it('is nothing without a run or with a story the app does not know', () => {
    expect(storyState(p, [story], [])).toBeUndefined();
    expect(at(run({ storyId: 'gone' }))).toBeUndefined();
  });
});

describe('reading it', () => {
  let db: WeekbeatDB;
  let id: string;
  beforeEach(async () => {
    db = new WeekbeatDB('story-test');
    const goal = { kind: 'sessions' as const, target: 3 };
    id = (await createHousehold(db, 'H', { name: 'A', lang: 'de', level: 'beginner', goal })).profile.id;
  });
  afterEach(() => db.delete());
  const runs = async () => (await db.profiles.get(id))!.adventures;

  it('remembers "no thanks" to a story, and leaves one already begun alone (#220)', async () => {
    expect(await runs()).toBeUndefined();
    await declineStories(db, id);
    expect(await runs()).toEqual([]);
    await startAdventure(db, id, 's', '2026-11-23T12:00');
    await declineStories(db, id);
    expect(await runs()).toHaveLength(1);
  });

  it('decides once, turns one page per tap, rests, starts again and survives export', async () => {
    await startAdventure(db, id, 's', '2026-11-23T12:00');
    await pickInStory(db, id, 0, 'left', ['left', 'right']);
    await pickInStory(db, id, 0, 'right', ['left', 'right']);
    await nextScene(db, id, 0);
    await nextScene(db, id, 0);
    await restAdventure(db, id, true);
    expect(await runs()).toEqual([run({ at: 1, picks: ['left'], resting: true })]);
    const file = JSON.parse(JSON.stringify(await exportAll(db)));
    await importAll(db, file);
    expect(await runs()).toHaveLength(1);
    await restAdventure(db, id, false);
    await startAdventure(db, id, 's', '2026-12-01T12:00');
    expect(await runs()).toEqual([run({ at: 1, picks: ['left'] }), run({ startedAt: '2026-12-01T12:00' })]);
  });

  it('changes to another story and back without losing the place', async () => {
    await startAdventure(db, id, 's', '2026-11-23T12:00');
    await pickInStory(db, id, 0, 'left', ['left', 'right']);
    await startAdventure(db, id, 'x', '2026-11-24T12:00');
    await resumeAdventure(db, id, 's');
    expect((await runs())!.map((r) => r.storyId)).toEqual(['x', 's']);
    expect((await runs())!.at(-1)).toEqual(run({ picks: ['left'] }));
    await resumeAdventure(db, id, 'unknown');
    expect(await runs()).toHaveLength(2);
  });

  it('refuses an unknown person', async () => {
    await expect(startAdventure(db, 'nobody', 's', '2026-11-23T12:00')).rejects.toMatchObject({ field: 'profile' });
  });
});
