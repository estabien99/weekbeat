import { expect, it } from 'vitest';
import { askFromHash, askHash, dayFromHash, dayHash } from './askHash.ts';

it('names a session and its day, whatever its id looks like', () => {
  const hash = askHash({ id: 'p:a/1 ä', start: '2026-12-31T18:00' });
  expect(askFromHash(hash)).toEqual({ day: '2026-12-31', id: 'p:a/1 ä' });
  for (const h of ['#/woche', '#/woche/fragen/', '#/woche/fragen/morgen/x', '#/woche/fragen/2026-12-31/%'])
    expect(askFromHash(h)).toBeUndefined();
});

it('names a day of the week', () => {
  expect(dayFromHash(dayHash('2026-12-31'))).toBe('2026-12-31');
  for (const h of ['#/woche', '#/woche/tag/', '#/woche/tag/morgen', '#/woche/tag/2026-12-31/x'])
    expect(dayFromHash(h)).toBeUndefined();
});
