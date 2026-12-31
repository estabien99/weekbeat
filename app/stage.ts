import type { Mixer, Pad } from './mixer.ts';

/**
 * The five places of the stage under "Entdecken" (#342), by the kind of activity: a week is played by big sessions,
 * short ones in between, small goals, challenges and something new. The same places are the shelves below.
 */
export const ROLES = ['big', 'small', 'goal', 'challenge', 'new'] as const;
export type Role = (typeof ROLES)[number];

export interface Spot {
  place: Role;
  /** Empty: the place is free. The one shown first comes first. */
  pads: Pad[];
}

type IsFresh = (activityTypeId: string) => boolean;

/** Where a pad plays; goals and what opens stand elsewhere. */
export function roleOfPad(pad: Pad, fresh: IsFresh = () => false): Role | undefined {
  switch (pad.kind) {
    case 'sport':
      return pad.activityIds?.length && pad.activityIds.every((id) => fresh(id)) ? 'new' : 'big';
    case 'long':
      return 'big';
    case 'rhythm':
      return pad.id === 'breaks' ? 'small' : 'big';
    case 'mini':
      return 'small';
    case 'skill':
    case 'block':
      return 'goal';
    case 'story':
      return 'challenge';
    default:
      return undefined;
  }
}

/** Who plays where. `fresh`: sports that are new to the person. */
export function stageOf({ pads }: Pick<Mixer, 'pads'>, fresh?: IsFresh): Spot[] {
  const lives = pads.some((p) => p.kind === 'skill' || p.id === 'breaks');
  return ROLES.map((place) => {
    const own = pads.filter((p) => roleOfPad(p, fresh) === place);
    // Short exercises belong to everyone; they play once there is one, or something that lives from them.
    return { place, pads: own.filter((p) => p.kind !== 'mini' || p.days > 0 || lives) };
  });
}

/** So long a sport stands under "new" after the first time. */
const FRESH_DAYS = 28;

/** Which sports are new to the person: not done before the last weeks, while others were. Who just starts has none. */
export function freshSports(
  logs: readonly { profileId: string; activityTypeId: string; start: string; micro?: unknown }[],
  profileId: string,
  today: string,
): IsFresh {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
  const before = new Set(
    logs.filter((l) => l.profileId === profileId && !l.micro && l.start < since).map((l) => l.activityTypeId),
  );
  return (id) => before.size > 0 && !before.has(id);
}

/** How far a goal is, as lamps for a few steps or a bar for many; nothing while it rests or without an end. */
export type Meter = { kind: 'lamps'; on: number; of: number } | { kind: 'bar'; done: number; of: number };

/** More lamps than this do not fit side by side. */
const MAX_LAMPS = 7;

export function meterOf(pad: Pad): Meter | undefined {
  if (pad.kind === 'goal') {
    const { goal, done } = pad.progress;
    if (pad.paused) return undefined;
    return goal.kind === 'sessions' && goal.target <= MAX_LAMPS
      ? { kind: 'lamps', on: Math.min(done, goal.target), of: goal.target }
      : { kind: 'bar', done: Math.min(done, goal.target), of: goal.target };
  }
  if (pad.kind === 'collected' && pad.progress.state !== 'ahead') {
    const { goal, done } = pad.progress;
    return { kind: 'bar', done: Math.min(done, goal.target), of: goal.target };
  }
  return undefined;
}
