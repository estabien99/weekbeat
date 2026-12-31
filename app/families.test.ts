import { describe, expect, it } from 'vitest';
import type { Profile } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { bringsOf } from './brings.ts';
import { recordText, sportRecord, sportRecords } from './crate.ts';
import { FAMILIES, leadOf, oneOfEach, recordName, sameFamily, variationsOf } from './families.ts';
import { moreSports } from './setupPlan.ts';

const act = (id: string) => activityCatalogue.find((a) => a.id === id)!;
const likes = (...hobbies: string[]) => ({ hobbies }) as unknown as Profile;

describe('variations of one sport', () => {
  it('has known activities, each in one family, with both languages and a category in common', () => {
    const ids = FAMILIES.flatMap((f) => f.ids);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of FAMILIES) {
      expect(f.name.de && f.name.en).toBeTruthy();
      expect(f.ids.length).toBeGreaterThan(1);
      expect(new Set(f.ids.map((id) => act(id).category)).size).toBe(1);
      // What stands for all of them can be suggested.
      expect(act(f.ids[0]).suggest).not.toBe('never');
    }
  });

  it('gives them one name and one record, and leaves other sports alone', () => {
    expect(leadOf('tabata')).toBe('hiit');
    expect(sameFamily('amrap', 'emom')).toBe(true);
    expect(sameFamily('bouldering', 'sport-climbing')).toBe(false);
    expect(recordName(act('bodyweight-circuit')).en).toBe('Bodyweight workout');
    expect(recordName(act('mtb'))).toEqual(act('mtb').name);
    expect(sportRecord(act('power-yoga')).id).toBe(sportRecord(act('yoga')).id);
    expect(recordText(sportRecord(act('emom')), ((k: string) => k) as never, 'en').title).toBe('Interval workout');
    expect(variationsOf('emom').map((a) => a.id)).toEqual(['hiit', 'hiit-moderate', 'amrap', 'emom', 'tabata']);
    expect(oneOfEach([act('yoga'), act('mtb'), act('power-yoga')]).map((a) => a.id)).toEqual(['yoga', 'mtb']);
  });

  it('offers no variation of what the person plays, and calls it fun like the one they picked', () => {
    const offered = sportRecords(likes('bodyweight-moderate')).map((r) => r.activity.id);
    expect(offered.some((id) => sameFamily(id, 'bodyweight-moderate'))).toBe(false);
    expect(offered).toContain('weight-training');
    expect(bringsOf(likes('bodyweight-moderate'), 'bodyweight-vigorous')).toContain('fun');
    // The setup's list: the tiles stand for yoga and the others already.
    const more = moreSports(['cycling']).map((a) => a.id);
    expect(more).not.toContain('power-yoga');
    expect(more).not.toContain('cycling-easy');
    expect(more).toContain('hiking');
  });
});
