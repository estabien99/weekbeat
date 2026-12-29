import { INSTRUMENTS, type Instrument, type TrackNote } from '../core/index.ts';
import type { Mixer, Pad } from './mixer.ts';

/** A place on the stage under "Entdecken" (#282): one kind of movement, with everything of the person's that plays it. */
export interface Spot {
  place: Instrument;
  /** Empty: the place is free. The one shown first comes first. */
  pads: Pad[];
  /** Days of this week it plays on (0 = Monday). */
  days: number[];
}

/** The five places. They are the same for everyone, so every sport has one; only what plays there differs. */
export function stageOf({ pads }: Pick<Mixer, 'pads'>, notes: readonly TrackNote[]): Spot[] {
  return INSTRUMENTS.map((place) => {
    const own = pads.filter((p) => p.place === place && p.kind !== 'learn');
    const days = [...new Set(notes.filter((n) => n.instrument === place).map((n) => n.day))];
    // Short exercises belong to everyone; they play once there is one, or something that lives from them.
    const plays = own.filter((p) => p.kind !== 'mini' || days.length > 0 || own.length > 1);
    // What the person learns, then what they do or keep up, then the short ones as such.
    const rank = (p: Pad) => (p.kind === 'skill' ? 0 : p.kind === 'mini' ? 2 : 1);
    return { place, pads: plays.sort((a, b) => rank(a) - rank(b)), days };
  });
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
