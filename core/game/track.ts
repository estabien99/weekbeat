import { MICRO_ROUTINES } from '../micro/index.ts';
import { mergedSessions, sessionOfPlanned } from '../model/merge.ts';
import type {
  ActivityCategory,
  ActivityType,
  Id,
  IsoDate,
  LoggedActivity,
  PlannedSession,
  PlannedSnack,
  PracticeSet,
} from '../model/types.ts';
import { isoWeek, toIsoDate, weekOf } from '../week.ts';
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
  combat: 'drums',
  snow: 'bass',
  dance: 'melody',
  ball: 'synth',
  water: 'synth',
  mobility: 'melody',
  climbing: 'synth',
  swimming: 'synth',
  other: 'melody',
};

export const instrumentOf = (a: Pick<ActivityType, 'category'>): Instrument => INSTRUMENT_OF[a.category];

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
  /** `sets`: how many that day, done or (exercise snacks) planned. */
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
  /** Exercise snacks and short breaks still to come (#139, #288): soft percussion until the day has the set or break. */
  snacks?: readonly PlannedSnack[];
  catalogue: readonly ActivityType[];
}

/** Whole days from the week's Monday to a local date; noon keeps daylight saving out of it. */
function dayIndex(weekStart: IsoDate, iso: string): number {
  const ms = new Date(`${iso.slice(0, 10)}T12:00`).getTime() - new Date(`${weekStart}T12:00`).getTime();
  return Math.round(ms / 86_400_000);
}

/** The micro session that was the planned break (#288): the latest of its activity that day. */
export function breakDone(
  s: Pick<PlannedSnack, 'profileId' | 'on' | 'routineId'>,
  logs: readonly LoggedActivity[],
): LoggedActivity | undefined {
  const activityId = MICRO_ROUTINES.find((r) => r.id === s.routineId)?.activityTypeId;
  return logs
    .filter(
      (l) => l.micro && l.profileId === s.profileId && l.activityTypeId === activityId && l.start.startsWith(s.on),
    )
    .sort((a, b) => b.start.localeCompare(a.start))[0];
}

export function weekTrack(input: TrackInput): Track {
  const { weekStart, catalogue } = input;
  const inWeek = (iso: string) => {
    const d = dayIndex(weekStart, iso);
    return d >= 0 && d <= 6;
  };
  const activity = (id: Id) => catalogue.find((a) => a.id === id);
  const instrumentFor = (id: Id): Instrument => {
    const a = activity(id);
    return a ? instrumentOf(a) : 'drums';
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
          instrument: instrumentFor(m.primary.activityTypeId),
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
        instrument: instrumentFor(s.activityTypeId),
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
    const snacksByDay = new Map<number, number>();
    for (const s of own(input.snacks ?? [])) {
      const d = dayIndex(weekStart, s.on);
      const had = s.routineId === undefined ? setsByDay.has(d) : breakDone(s, input.logs) !== undefined;
      if (inWeek(s.on) && !had) snacksByDay.set(d, (snacksByDay.get(d) ?? 0) + 1);
    }
    const snacks = [...snacksByDay].map(([day, count]): TrackNote => ({
      id: `snacks-${profileId}-${day}`,
      profileId,
      day,
      instrument: 'percussion',
      done: false,
      kind: 'sets',
      sets: count,
    }));
    return [...done, ...open, ...micro, ...sets, ...snacks];
  });

  notes.sort((a, b) => a.day - b.day || (a.time ?? '99').localeCompare(b.time ?? '99') || a.id.localeCompare(b.id));
  return { weekStart, notes, bpm: trackBpm(notes, (id) => activity(id)?.met) };
}

/**
 * The tempo is the week's character, not its size: calm activities make it slow, lively ones fast, and a session
 * more or less changes nothing by itself.
 */
export function trackBpm(notes: readonly TrackNote[], metOf: (id: Id) => number | undefined): number {
  const { min, max, base, perMet } = TRACK_TUNING.bpm;
  const mets = notes.flatMap((n) => {
    const met = n.kind === 'session' && n.activityTypeId ? metOf(n.activityTypeId) : undefined;
    return met === undefined ? [] : [met];
  });
  if (mets.length === 0) return min;
  const average = mets.reduce((a, b) => a + b, 0) / mets.length;
  return Math.min(max, Math.max(min, Math.round(base + perMet * average)));
}

/** Days (0 = Monday) on which at least two people did something: the duet's second voice (#207). */
export function sharedDays(notes: readonly TrackNote[]): number[] {
  const people = new Map<number, Set<Id>>();
  for (const n of notes) if (n.done) people.set(n.day, (people.get(n.day) ?? new Set()).add(n.profileId));
  return [...people].flatMap(([day, who]) => (who.size > 1 ? [day] : [])).sort((a, b) => a - b);
}

export const SEASONS = ['winter', 'spring', 'summer', 'autumn'] as const;
export type Season = (typeof SEASONS)[number];

/** A past week as a song: its done notes and what its name is picked from. */
export interface Song {
  track: Track;
  week: number;
  /** The instrument heard most; the song's name comes from its list. */
  theme: Instrument;
}

/** The songs of one season, newest first. `year` is the one the season began in (winter 2026 runs into 2027). */
export interface Album {
  season: Season;
  year: number;
  songs: Song[];
}

const mondayOf = (iso: string): IsoDate => toIsoDate(weekOf(new Date(`${iso.slice(0, 10)}T12:00`))[0]!);

/** The season most of the week lies in, by calendar month of its Thursday (as the ISO week's year is decided). */
export function seasonOf(weekStart: IsoDate): { season: Season; year: number } {
  const thursday = weekOf(new Date(`${weekStart}T12:00`))[3]!;
  const month = thursday.getMonth() + 1;
  const year = thursday.getFullYear();
  if (month <= 2) return { season: 'winter', year: year - 1 };
  return { season: month === 12 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn', year };
}

/**
 * The person's past weeks as albums, newest first. Only weeks before `weekStart` with something done are songs; a
 * week without one is not listed as a gap. Derived every time, so correcting a log corrects its song.
 */
export function trackAlbums(input: Omit<TrackInput, 'profileIds'> & { profileId: Id }): Album[] {
  const { profileId, weekStart, catalogue } = input;
  const logs = input.logs.filter((l) => l.profileId === profileId);
  const startOf = new Map(logs.map((l) => [l.id, l.start]));
  const plannedById = new Map(input.planned.map((s) => [s.id, s]));
  // Sorted into weeks first (a merged log goes with its main log), so years of logs stay quick.
  const weeks = new Map<IsoDate, { logs: LoggedActivity[]; sets: PracticeSet[] }>();
  const weekFor = (iso: string) => {
    const key = mondayOf(iso);
    const week = weeks.get(key) ?? { logs: [], sets: [] };
    weeks.set(key, week);
    return week;
  };
  for (const l of logs) weekFor((l.mergedIntoId && startOf.get(l.mergedIntoId)) || l.start).logs.push(l);
  for (const s of input.sets) if (s.profileId === profileId) weekFor(s.at).sets.push(s);

  const albums: Album[] = [];
  for (const [start, rows] of [...weeks].sort(([a], [b]) => b.localeCompare(a))) {
    if (start >= weekStart) continue;
    const planned = rows.logs.flatMap((l) => plannedById.get(l.plannedSessionId ?? '') ?? []);
    const track = weekTrack({
      weekStart: start,
      profileIds: [profileId],
      ...rows,
      planned: [...new Set(planned)],
      catalogue,
    });
    const notes = track.notes.filter((n) => n.done);
    if (notes.length === 0) continue;
    const count = (i: Instrument) => notes.filter((n) => n.instrument === i).length;
    const theme = INSTRUMENTS.reduce((best, i) => (count(i) > count(best) ? i : best));
    const song: Song = { track: { ...track, notes }, week: isoWeek(new Date(`${start}T12:00`)).week, theme };
    const { season, year } = seasonOf(start);
    const album = albums.at(-1);
    if (album?.season === season && album.year === year) album.songs.push(song);
    else albums.push({ season, year, songs: [song] });
  }
  return albums;
}

/** A week in a season's mix: everyone's done notes, and the days on which two of them were active. */
export interface MixWeek extends Song {
  shared: number[];
}

/**
 * A finished season as one long mix (#207), oldest week first: the songs of everyone in `profileIds`, week by week.
 * The first person's song names the week, else the other's. Empty while the season runs. No totals and no order of
 * people by what they did.
 */
export function seasonMix(input: Omit<TrackInput, 'snacks'> & { season: Season; year: number }): MixWeek[] {
  const { season, year, profileIds, catalogue, ...rows } = input;
  const now = seasonOf(input.weekStart);
  if (now.season === season && now.year === year) return [];
  const weeks = new Map<IsoDate, Song[]>();
  for (const profileId of profileIds) {
    const album = trackAlbums({ ...rows, catalogue, profileId }).find((a) => a.season === season && a.year === year);
    for (const s of album?.songs ?? []) weeks.set(s.track.weekStart, [...(weeks.get(s.track.weekStart) ?? []), s]);
  }
  return [...weeks]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, songs]) => {
      const notes = songs.flatMap((s) => s.track.notes);
      const bpm = trackBpm(notes, (id) => catalogue.find((a) => a.id === id)?.met);
      return { ...songs[0]!, track: { weekStart, notes, bpm }, shared: sharedDays(notes) };
    });
}
