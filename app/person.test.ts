import { describe, expect, it } from 'vitest';
import de from './i18n/de.json';
import en from './i18n/en.json';
import { isUnnamed, who } from './person.ts';

describe('a person without a name (#220)', () => {
  it('takes the text without one', () => {
    expect(isUnnamed({ name: 'Ich' }) && isUnnamed({ name: 'Me' })).toBe(true);
    expect(isUnnamed({ name: 'Alex' })).toBe(false);
    expect(who({ name: 'Alex' })).toEqual({ name: 'Alex' });
    expect(who({ name: 'Ich' }).context).toBe('self');
  });

  it('never puts the placeholder into a `_self` text', () => {
    const texts = (o: object): [string, string][] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'string' ? [[k, v] as [string, string]] : texts(v as object),
      );
    const self = [de, en].flatMap(texts).filter(([k]) => k.includes('_self'));
    expect(self.length).toBeGreaterThan(40);
    expect(self.filter(([, v]) => v.includes('{{name}}'))).toEqual([]);
  });
});
