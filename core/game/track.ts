import { mergedSessions, sessionOfPlanned } from '../model/merge.ts';
import type {
  ActivityCategory,
  ActivityType,
  Id,
  IsoDate,
  LoggedActivity,
  PlannedSession,
  PracticeSet,
} from '../model/types.ts';
import { TRACK_TUNING } from './tuning.ts';

/**
 * "Your track" (#138): a week heard and seen as a round loop. Every kind of activity is an instrument, done
 * sessions play in full, planned ones softly, and a day without one is the pause. Derived from the plan and the
 * logs, never stored. Sessions that did not happen are left out: the track shows what is there, not what is missing.
 */

/** In ring order, inside to outside. */
export const INSTRUMENTS = ['bass', 'drums', 'melody', 'synth', 'percussion'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

const INSTRUMENT_OF: Record<ActivityCategory, Instrument> = {
  cycling: 'bass',
  endurance: 'bass',
  strength: 'drums',
  hiit: 'drums',
  mobility: 'melody',
  climbing: 'synth',
  swimming: 'synth',
};

export interface TrackNote {
  /** Unique in the track. */
  id: string;
  profileId: Id;
  /** 0 = Monday … 6 = Sunday. */
  day: number;
  instrument: Instrument;
  done: boolean;
  /** HH:mm; absent for a day's practice sets, which have no single time. */
  time?: string;
  /** Absent for practice sets. */
  durationMin?: number;
  /** What it is: a session, a micro session (2–10 min) or a day's practice sets. */
  kind: 'session' | 'micro' | 'sets';
  activityTypeId?: Id;
  /** `sets`: how many that day. */
  sets?: number;
  /** The planned session behind it, for its name and to mark it done. */
  planned?: PlannedSession;
}

export interface Track {
  weekStart: IsoDate;
  /** By day, then time; sets last. */
  notes: TrackNote[];
  bpm: number;
}

export interface TrackInput {
  /** Monday of the week. */
  weekStart: IsoDate;
  /** Whose notes; more than one person makes it a duet. */
  profileIds: readonly Id[];
  logs: readonly LoggedActivity[];
  planned: readonly PlannedSession[];
  sets: readonly PracticeSet[];
  catalogue: readonly ActivityType[];
}

/** Whole days from the week's Monday to a local date; noon keeps daylight saving out of it. */
function dayIndex(weekStart: IsoDate, iso: string): number {
  const ms = new Date(`${iso.slice(0, 10)}T12:00`).getTime() - new Date(`${weekStart}T12:00`).getTime();
  return Math.round(ms / 86_400_000);
}

export function weekTrack(input: TrackInput): Track {
  const { weekStart, catalogue } = input;
  const inWeek = (iso: string) => {
    const d = dayIndex(weekStart, iso);
    return d >= 0 && d <= 6;
  };
  const activity = (id: Id) => catalogue.find((a) => a.id === id);
  const instrumentOf = (id: Id): Instrument => {
    const category = activity(id)?.category;
    return category ? INSTRUMENT_OF[category] : 'drums';
  };

  const notes = input.profileIds.flatMap((profileId): TrackNote[] => {
    const own = <T extends { profileId: Id }>(rows: readonly T[]) => rows.filter((r) => r.profileId === profileId);
    const planned = own(input.planned);
    // Merge before filtering by week, so a log merged into another one never counts twice.
    const merged = mergedSessions(own(input.logs), planned);

    const done = merged
      .filter((m) => inWeek(m.primary.start))
      .map((m): TrackNote => {
        const session = planned.find((s) => m.logs.some((l) => l.plannedSessionId === s.id));
        return {
          id: m.primary.id,
          profileId,
          day: dayIndex(weekStart, m.primary.start),
          instrument: instrumentOf(m.primary.activityTypeId),
          done: true,
          time: m.primary.start.slice(11, 16),
          durationMin: Math.max(...m.logs.map((l) => l.durationMin)),
          kind: 'session',
          activityTypeId: m.primary.activityTypeId,
          ...(session ? { planned: session } : {}),
        };
      });

    const open = planned
      .filter((s) => s.status === 'accepted' && inWeek(s.start) && !sessionOfPlanned(merged, s.id))
      .map((s): TrackNote => ({
        id: s.id,
        profileId,
        day: dayIndex(weekStart, s.start),
        instrument: instrumentOf(s.activityTypeId),
        done: false,
        time: s.start.slice(11, 16),
        durationMin: s.durationMin,
        kind: 'session',
        activityTypeId: s.activityTypeId,
        planned: s,
      }));

    const micro = own(input.logs)
      .filter((l) => l.micro && !l.mergedIntoId && inWeek(l.start))
      .map((l): TrackNote => ({
        id: l.id,
        profileId,
        day: dayIndex(weekStart, l.start),
        instrument: 'percussion',
        done: true,
        time: l.start.slice(11, 16),
        durationMin: l.durationMin,
        kind: 'micro',
        activityTypeId: l.activityTypeId,
      }));

    // A day's practice sets are one note, however many: the ring stays readable and more sets are not "more".
    const setsByDay = new Map<number, number>();
    for (const s of own(input.sets)) {
      if (s.test || !inWeek(s.at)) continue;
      const d = dayIndex(weekStart, s.at);
      setsByDay.set(d, (setsByDay.get(d) ?? 0) + 1);
    }
    const sets = [...setsByDay].map(([day, count]): TrackNote => ({
      id: `sets-${profileId}-${day}`,
      profileId,
      day,
      instrument: 'percussion',
      done: true,
      kind: 'sets',
      sets: count,
    }));
    return [...done, ...open, ...micro, ...sets];
  });

  notes.sort((a, b) => a.day - b.day || (a.time ?? '99').localeCompare(b.time ?? '99') || a.id.localeCompare(b.id));
  return { weekStart, notes, bpm: trackBpm(notes, (id) => activity(id)?.met) };
}

/**
 * The tempo is the week's character, not its size: calm activities make it slow, lively ones fast, and a session
 * more or less changes nothing by itself.
 */
function trackBpm(notes: readonly TrackNote[], metOf: (id: Id) => number | undefined): number {
  const { min, max, base, perMet } = TRACK_TUNING.bpm;
  const mets = notes.flatMap((n) => {
    const met = n.kind === 'session' && n.activityTypeId ? metOf(n.activityTypeId) : undefined;
    return met === undefined ? [] : [met];
  });
  if (mets.length === 0) return min;
  const average = mets.reduce((a, b) => a + b, 0) / mets.length;
  return Math.min(max, Math.max(min, Math.round(base + perMet * average)));
}
