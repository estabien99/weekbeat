import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createHousehold,
  focusRun,
  pathById,
  saveCollectGoal,
  setAim,
  setBigGoal,
  type Profile,
} from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { db } from './db.ts';
import { loadJourneyData } from './journeyData.ts';
import { mixerOf } from './mixer.ts';
import { saveAim } from './aim.ts';
import { plugIn, plugNotes, unplugOf, type Pluggable } from './plugIn.ts';

const today = '2026-11-18';
const skill = (id: string): Pluggable => ({
  id,
  href: '',
  kind: 'journey',
  journey: journeys.find((j) => j.id === id)!,
});
const routine = (id: string): Pluggable => ({ id, href: '', kind: 'routine', path: pathById(id)! });
let id: string;

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const goal = { kind: 'sessions' as const, target: 3 };
  id = (await createHousehold(db, 'H', { name: 'A', lang: 'en', level: 'beginner', goal })).profile.id;
});

/** The mixer as the page would draw it now. */
async function desk() {
  const profile = (await db.profiles.get(id)) as Profile;
  const data = await loadJourneyData(id);
  const enrollments = await db.pathEnrollments.toArray();
  const world = { logs: [], planned: [], blocks: [], enrollments, profiles: [profile], coop: false };
  const { pads } = mixerOf({ profile, today, world, runs: data.runs, sets: data.sets });
  const snacks = await db.plannedSnacks.toArray();
  const learning = focusRun({ journeys, ...data, exercises: exerciseLibrary })?.journey;
  const t = ((key: string, o: { name?: string } = {}) => `${key} ${o.name ?? ''}`.trim()) as unknown as Parameters<
    typeof plugNotes
  >[1]['t'];
  return {
    profile,
    ids: pads.map((p) => p.id),
    pad: (padId: string) => pads.find((p) => p.id === padId)!,
    notes: (r: Pluggable) =>
      plugNotes(r, {
        t,
        lang: 'en',
        profile,
        world,
        runs: data.runs,
        snacks,
        today,
        ...(learning ? { learning } : {}),
      }),
  };
}

describe('plugging into the mixer (#230)', () => {
  it('names what comes along, what makes room and what goes on, before anything happens', async () => {
    expect((await desk()).notes(skill('push-up'))).toEqual(['journey.withRhythm Strength basics']);
    expect((await desk()).notes(routine('mtb-balance'))).toEqual([]);
    expect((await plugIn(skill('push-up'), id, today)).pad).toBe('skill');
    const now = await desk();
    expect(now.ids).toEqual(expect.arrayContaining(['skill', 'rhythm']));
    expect(now.ids).not.toContain('learn');
    expect(now.notes(skill('bridge'))).toEqual(['mixer.rests Push-up']);
    expect(now.notes(routine('mtb-balance'))).toEqual(['mixer.ends Strength basics']);
    await plugIn(skill('bridge'), id, today);
    expect((await desk()).notes(skill('push-up'))).toEqual(['mixer.resumes', 'mixer.rests Bridge']);
  });

  it('says so when the skill that makes room is the goal (#288)', async () => {
    await saveAim(db, id, { kind: 'skill', journeyId: 'push-up' }, today);
    expect((await desk()).notes(skill('bridge'))).toEqual(['mixer.restsGoal Push-up']);
  });

  const days = async () => (await db.plannedSnacks.toArray()).map((s) => `${s.exerciseId} ${s.on}`).sort();
  const push = { exerciseId: 'incline-push-up', on: ['2026-11-18', '2026-11-20'] };
  const bridge = { exerciseId: 'glute-bridge', on: ['2026-11-19'] };

  it('puts a skill on the chosen days, frees those of the one that makes room, and takes all of it back (#288)', async () => {
    await plugIn(skill('push-up'), id, today, push);
    expect(await days()).toEqual(['incline-push-up 2026-11-18', 'incline-push-up 2026-11-20']);
    expect((await desk()).notes(skill('bridge'))).toEqual(['mixer.rests Push-up', 'mixer.restsDays']);
    const { undo } = await plugIn(skill('bridge'), id, today, bridge);
    expect(await days()).toEqual(['glute-bridge 2026-11-19']);
    await undo();
    expect(await days()).toEqual(['incline-push-up 2026-11-18', 'incline-push-up 2026-11-20']);
    expect((await desk()).notes(skill('bridge'))).toContain('mixer.rests Push-up');
  });

  it('takes back a routine that came along, and brings back the one that ended (#288)', async () => {
    const first = await plugIn(skill('push-up'), id, today, push);
    await first.undo();
    expect(await days()).toEqual([]);
    expect((await desk()).ids).not.toContain('rhythm');
    await plugIn(routine('strength-basics'), id, today);
    const { undo } = await plugIn(routine('mtb-balance'), id, today);
    await undo();
    expect((await desk()).notes(routine('mtb-balance'))).toEqual(['mixer.ends Strength basics']);
  });

  it('frees the coming days when a skill is taken out, and undo brings them back (#288)', async () => {
    await plugIn(skill('push-up'), id, today, push);
    const { pad, profile } = await desk();
    const out = await unplugOf(pad('skill'), profile, '2026-11-19')!();
    expect(out.freed).toBe(1);
    expect(await days()).toEqual(['incline-push-up 2026-11-18']);
    await out.undo();
    expect(await days()).toHaveLength(2);
  });

  it('puts short breaks next to a weekly routine', async () => {
    expect((await plugIn(routine('strength-basics'), id, today)).pad).toBe('rhythm');
    expect((await plugIn(routine('active-breaks'), id, today)).pad).toBe('breaks');
    expect((await desk()).ids).toEqual(expect.arrayContaining(['rhythm', 'breaks']));
  });

  it('puts breaks on the chosen days, frees them with the routine, and takes it back (#288)', async () => {
    const on = ['2026-11-18', '2026-11-20'];
    const breaks = async () => (await db.plannedSnacks.toArray()).map((s) => `${s.routineId} ${s.on} ${s.part}`).sort();
    const walks = ['brisk-walk 2026-11-18 noon', 'brisk-walk 2026-11-20 noon'];
    await plugIn(routine('active-breaks'), id, today, { routineId: 'brisk-walk', on, part: 'noon' });
    expect(await breaks()).toEqual(walks);
    // Another routine for breaks makes room for its own days.
    expect((await desk()).notes(routine('stair-snacks'))).toEqual(['mixer.ends Active breaks', 'mixer.restsDays']);
    const { undo } = await plugIn(routine('stair-snacks'), id, today, { routineId: 'stairs', on: ['2026-11-18'] });
    expect(await breaks()).toEqual(['stairs 2026-11-18 undefined']);
    await undo();
    expect(await breaks()).toEqual(walks);
    // A skill on the same days leaves them alone.
    await plugIn(skill('push-up'), id, today, push);
    const { pad, profile } = await desk();
    const out = await unplugOf(pad('breaks'), profile, '2026-11-19')!();
    expect([out.freed, (await db.plannedSnacks.toArray()).length]).toEqual([1, 3]);
    await out.undo();
    expect((await db.plannedSnacks.toArray()).length).toBe(4);
  });

  it('takes each pad off and brings the very same back', async () => {
    await plugIn(skill('push-up'), id, today);
    await setBigGoal(
      db,
      id,
      { activityTypeId: 'mtb', distanceKm: 60, date: '2027-02-20', from: { distanceKm: 25, durationMin: 100 } },
      today,
    );
    await saveCollectGoal(db, id, { id: 'n', kind: 'number', exerciseId: 'push-up', target: 900, since: today }, today);
    const before = await desk();
    for (const padId of ['skill', 'rhythm', 'big', 'collect:n']) {
      const { pad, profile } = await desk();
      const { undo } = await unplugOf(pad(padId), profile, '2026-11-18')!();
      expect((await desk()).ids).not.toContain(padId);
      await undo();
      expect((await desk()).pad(padId)).toEqual(before.pad(padId));
    }
  });

  it('ends the goal of a number with it, says so, and brings both back (#322)', async () => {
    await saveCollectGoal(db, id, { id: 'n', kind: 'number', exerciseId: 'push-up', target: 900, since: today }, today);
    await setAim(db, id, { id: 'a', kind: 'number', since: today, collectId: 'n' }, today);
    const { pad, profile } = await desk();
    const out = await unplugOf(pad('collect:n'), profile, today)!();
    expect(out.endedAim).toBe(true);
    expect((await db.profiles.get(id))!.aim).toBeUndefined();
    await out.undo();
    expect(await db.profiles.get(id)).toEqual(profile);
  });

  it('keeps what the day in front is called when its distance goes and comes back (#321)', async () => {
    const lake = {
      activityTypeId: 'mtb',
      distanceKm: 60,
      date: '2027-02-20',
      from: { distanceKm: 25, durationMin: 100 },
    };
    await setBigGoal(db, id, lake, today);
    await setAim(
      db,
      id,
      { id: 'd', kind: 'day', since: today, name: 'Seerunde', bigGoal: { ...lake, since: today } },
      today,
    );
    const { pad, profile } = await desk();
    const { undo } = await unplugOf(pad('big'), profile, today)!();
    await undo();
    expect((await db.profiles.get(id))!.aim).toEqual(profile.aim);
  });

  it('leaves the weekly goal and what the person does where they are', async () => {
    const { pad, profile, ids } = await desk();
    for (const padId of ids.filter((x) => x.startsWith('sport') || x === 'mini' || x.startsWith('goal')))
      expect(unplugOf(pad(padId), profile, today)).toBeUndefined();
  });
});
