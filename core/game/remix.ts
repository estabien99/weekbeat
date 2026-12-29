import { placeFits } from '../planner/constraints.ts';
import { quieterTarget } from '../model/remix.ts';
import type {
  ActivityType,
  Id,
  IsoDate,
  LoggedActivity,
  Membership,
  Place,
  Profile,
  RemixDirection,
} from '../model/types.ts';
import { instrumentOf, trackBpm, type Album, type Track, type TrackNote } from './track.ts';
import { REMIX_TUNING } from './tuning.ts';

/** Only the person knows whether these are for them, so nobody is told to try them. */
const OWN_CHOICE = new Set<Id>(['e-bike', 'handbike', 'wheeling']);

/**
 * An activity the person has not done lately and could do: outdoors or at one of their places. One whose instrument is
 * missing from their weeks comes first, then one their membership covers, then the calmest.
 */
export function newInstrument(input: {
  profile: Profile;
  logs: readonly LoggedActivity[];
  places: readonly Place[];
  memberships: readonly Membership[];
  catalogue: readonly ActivityType[];
  today: IsoDate;
}): { activity: ActivityType; place?: Place } | undefined {
  const { profile, catalogue } = input;
  const since = new Date(`${input.today}T12:00Z`);
  since.setUTCDate(since.getUTCDate() - REMIX_TUNING.unheardWeeks * 7);
  const from = since.toISOString().slice(0, 10);
  const recent = new Set(
    input.logs.filter((l) => l.profileId === profile.id && l.start >= from).map((l) => l.activityTypeId),
  );
  const known = new Set<Id>([
    ...profile.hobbies,
    ...recent,
    ...(profile.activityMix ?? []).map((m) => m.activityTypeId),
  ]);
  const heard = new Set(catalogue.filter((a) => known.has(a.id)).map(instrumentOf));
  const mine = new Set(input.memberships.filter((m) => m.ownerProfileId === profile.id).map((m) => m.id));
  const covered = (p?: Place) => !!p?.membershipIds.some((id) => mine.has(id));
  return catalogue
    .filter((a) => !known.has(a.id) && a.suggest !== 'never' && !OWN_CHOICE.has(a.id))
    .flatMap((activity) => {
      const at = input.places.filter((p) => placeFits(activity, p));
      const place = at.find(covered) ?? at[0];
      return place || placeFits(activity, undefined) ? [{ activity, ...(place ? { place } : {}) }] : [];
    })
    .sort(
      (a, b) =>
        Number(heard.has(instrumentOf(a.activity))) - Number(heard.has(instrumentOf(b.activity))) ||
        Number(covered(b.place)) - Number(covered(a.place)) ||
        a.activity.met - b.activity.met ||
        a.activity.id.localeCompare(b.activity.id),
    )[0];
}

/** Weeks with songs so far; the question needs some to start from. */
export const songWeeks = (albums: readonly Album[]) => albums.reduce((n, a) => n + a.songs.length, 0);

/**
 * How a direction could sound: the person's last weeks, changed the way the direction would. An example to hear, no
 * plan. Starts from the recent song whose number of sessions comes closest to the goal.
 */
export function remixTrack(input: {
  profile: Profile;
  albums: readonly Album[];
  direction: RemixDirection;
  /** `new`: the activity to try. */
  activity?: ActivityType;
  catalogue: readonly ActivityType[];
}): Track | undefined {
  const { profile, direction, activity, catalogue } = input;
  const goal = profile.goals.find((g) => g.kind === 'sessions')?.target ?? REMIX_TUNING.exampleSessions;
  const sessionsOf = (t: Track) => t.notes.filter((n) => n.kind === 'session');
  const base = input.albums
    .flatMap((a) => a.songs.map((s) => s.track))
    .slice(0, REMIX_TUNING.recentSongs)
    .filter((t) => sessionsOf(t).length > 0)
    .sort((a, b) => Math.abs(sessionsOf(a).length - goal) - Math.abs(sessionsOf(b).length - goal))[0];
  if (!base) return undefined;

  const metOf = (id?: Id) => catalogue.find((a) => a.id === id)?.met ?? 0;
  const played = sessionsOf(base);
  /** Day without a session, as far from the others as the week allows; the last day when there is none. */
  const freeDay = (notes: readonly TrackNote[]) => {
    const distance = (d: number) => Math.min(...notes.map((n) => Math.abs(n.day - d)));
    return [0, 1, 2, 3, 4, 5, 6].reduce((best, d) => (distance(d) > distance(best) ? d : best));
  };
  const added = (like: ActivityType, notes: readonly TrackNote[]): TrackNote => ({
    id: `remix-${like.id}`,
    profileId: profile.id,
    day: notes.length === 0 ? 0 : freeDay(notes),
    instrument: instrumentOf(like),
    done: true,
    kind: 'session',
    activityTypeId: like.id,
  });
  const count = (n: TrackNote) => played.filter((o) => o.instrument === n.instrument).length;
  let notes = played;
  if (direction === 'quieter')
    notes = [...played]
      .sort((a, b) => metOf(a.activityTypeId) - metOf(b.activityTypeId) || a.day - b.day)
      .slice(0, quieterTarget(played.length));
  if (direction === 'new' && activity) {
    // It takes the place of one session of the instrument heard most.
    const out = [...played].sort((a, b) => count(b) - count(a) || b.day - a.day)[0]!;
    const rest = played.filter((n) => n !== out);
    notes = [...rest, added(activity, rest)];
  }
  if (direction === 'louder') {
    const most = [...played].sort((a, b) => count(b) - count(a) || a.day - b.day)[0]!;
    const like = catalogue.find((a) => a.id === most.activityTypeId);
    if (like) notes = [...played, added(like, played)];
  }
  notes = [...notes].sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
  return { weekStart: base.weekStart, notes, bpm: trackBpm(notes, metOf) };
}
