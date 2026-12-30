import { describe, expect, it } from 'vitest';
import { inviteFromHash, inviteInText, inviteLink, type Invite } from './invite.ts';

const BASE = 'https://example.org/weekbeat/';
const invite: Invite = {
  activityTypeId: 'jogging',
  starts: ['2026-11-21T10:00'],
  durationMin: 60,
  where: 'Café & Park, Tor #2',
  from: 'Änne',
};
const hashOf = (link: string) => link.slice(link.indexOf('#'));

describe('invitation links', () => {
  it('bring back exactly what went in, and nothing of it stands before the #', () => {
    const link = inviteLink(invite, BASE);
    expect(link.startsWith(`${BASE}#/einladung?`)).toBe(true);
    expect(inviteFromHash(hashOf(link))).toEqual(invite);
    const plain = { activityTypeId: 'jogging', starts: ['2026-11-21T10:00'], durationMin: 60 };
    expect(inviteFromHash(hashOf(inviteLink(plain, BASE)))).toEqual(plain);
  });

  it('can hold up to three times to choose from', () => {
    const starts = ['2026-11-21T10:00', '2026-11-19T18:30', '2026-11-22T09:00'];
    const link = inviteLink({ ...invite, starts }, BASE);
    // The session's own time stands first, for versions that know only one.
    expect(new URLSearchParams(link.split('?')[1]).get('t')).toBe(starts[0]);
    expect(inviteFromHash(hashOf(link))!.starts).toEqual([...starts].sort());
    const read = (...t: string[]) => inviteFromHash(hashOf(inviteLink({ ...invite, starts: t }, BASE)))?.starts;
    expect(read(starts[0]!, starts[0]!)).toEqual([starts[0]]);
    expect(read(...starts, '2026-11-23T09:00')).toBeUndefined();
    expect(read(starts[0]!, '2026-11-31T09:00')).toBeUndefined();
    expect(read()).toBeUndefined();
  });

  it('are refused when anything is off', () => {
    const ok = { a: 'jogging', t: '2026-11-21T10:00', d: '60' };
    const read = (over: Record<string, string>) =>
      inviteFromHash(`#/einladung?${new URLSearchParams({ ...ok, ...over }).toString()}`);
    expect(read({})).toBeDefined();
    const wrong: Record<string, string>[] = [
      { a: 'nope' },
      { a: '' },
      { t: '2026-02-30T10:00' },
      { t: '2026-13-01T10:00' },
      { t: '2026-11-21T24:00' },
      { t: 'morgen' },
      { d: '0' },
      { d: '-5' },
      { d: '1e3' },
      { d: '1441' },
    ];
    for (const over of wrong) expect(read(over)).toBeUndefined();
    expect(inviteFromHash('#/einladung')).toBeUndefined();
    expect(inviteFromHash('#/woche')).toBeUndefined();
  });

  it('keep texts short and on one line', () => {
    const q = new URLSearchParams({
      a: 'jogging',
      t: '2026-11-21T10:00',
      d: '60',
      o: `Park\u202e\n${'x'.repeat(200)}`,
      n: ' \u0007 ',
    });
    const read = inviteFromHash(`#/einladung?${q.toString()}`)!;
    expect(read.where).toMatch(/^Park x+$/);
    expect(read.where).toHaveLength(80);
    expect(read).not.toHaveProperty('from');
  });

  it('are found in a pasted message', () => {
    const link = inviteLink(invite, BASE);
    expect(inviteInText(`Lust auf Joggen?\n${link}\nBis dann!`)).toBe(hashOf(link));
    expect(inviteInText('Lust auf Joggen?')).toBeUndefined();
    expect(inviteInText(`${BASE}#/einladung?a=nope`)).toBeUndefined();
  });
});
