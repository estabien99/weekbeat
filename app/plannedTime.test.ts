import { describe, expect, it } from 'vitest';
import type { PlannedSession } from '../core/index.ts';
import { hasSetTime, timeText } from './plannedTime.ts';

const s = (over: Partial<PlannedSession> = {}) => ({
  id: 'plan:p:2026-11-23T17:30:yoga',
  start: '2026-11-23T17:30',
  ...over,
});
const t = ((key: string) => key) as unknown as Parameters<typeof timeText>[1];

describe('the time of a planned session', () => {
  it('is only a part of the day when the planner picked it', () => {
    expect(timeText(s(), t)).toBe('setup.times.parts.evening');
    expect(timeText(s({ id: 'replan:x:2026-11-23T09:00', start: '2026-11-23T09:00' }), t)).toBe(
      'setup.times.parts.morning',
    );
  });

  it('is the clock time when somebody set it', () => {
    expect(timeText(s({ start: '2026-11-23T18:15' }), t)).toBe('18:15');
    expect(timeText(s({ id: 'own' }), t)).toBe('17:30');
    expect(hasSetTime(s({ withProfileIds: ['q'] }))).toBe(true);
    expect(hasSetTime(s({ booking: { bookedOn: '2026-11-20' } as unknown as PlannedSession['booking'] }))).toBe(true);
  });
});
