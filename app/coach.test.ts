import { describe, expect, it } from 'vitest';
import { coachDraftError, type CoachDraft } from './coach.ts';

const draft = (o: Partial<CoachDraft> = {}): CoachDraft => ({
  use: true,
  daysPerWeek: '3',
  durationMin: '30',
  kind: 'bodyweight',
  weightPlaceIds: [],
  weekdays: [],
  ...o,
});

describe('coachDraftError', () => {
  it('accepts 2 to 5 training days, as the Coach allows', () => {
    for (const d of ['2', '3', '4', '5']) expect(coachDraftError(draft({ daysPerWeek: d }))).toBeUndefined();
  });

  it('rejects days outside 2 to 5, empty and fractions', () => {
    for (const d of ['', '0', '1', '6', '7', '2.5'])
      expect(coachDraftError(draft({ daysPerWeek: d }))).toBe('coachDays');
  });

  it('checks nothing when the Coach is not used', () => {
    expect(coachDraftError(draft({ use: false, daysPerWeek: '9' }))).toBeUndefined();
  });

  it('asks for a place with weights unless bodyweight only', () => {
    expect(coachDraftError(draft({ kind: 'weighted' }))).toBe('programmePlaces');
    expect(coachDraftError(draft({ kind: 'both', weightPlaceIds: ['p1'] }))).toBeUndefined();
  });
});
