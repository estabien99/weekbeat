import { expect, it } from 'vitest';
import type { PlannedSnack } from '../core/index.ts';
import { snackEntries } from './snackEntries.ts';

it('gives breaks a time the person can move, only what is still to come', () => {
  const at = (id: string, on: string, over = {}): PlannedSnack => ({
    id,
    profileId: 'p-a',
    routineId: 'stretch-standing',
    on,
    ...over,
  });
  const push = { id: 'push', profileId: 'p-a', exerciseId: 'push-up', on: '2026-11-19' };
  const range = { from: '2026-11-16', last: '2026-11-22', nowIso: '2026-11-18T11:00' };
  const got = snackEntries(
    [
      at('eve', '2026-11-20', { part: 'evening' }),
      push,
      at('gone', '2026-11-18', { part: 'morning' }),
      at('later', '2026-11-23'),
      at('other', '2026-11-19', { profileId: 'p-b' }),
    ],
    'p-a',
    range,
    'en',
  );
  expect(got.map((e) => [e.id, e.start])).toEqual([
    ['push', '2026-11-19T15:00'],
    ['eve', '2026-11-20T18:00'],
  ]);
  expect(got.every((e) => e.title && e.durationMin === 5)).toBe(true);
});
