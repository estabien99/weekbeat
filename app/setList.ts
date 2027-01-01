import type { TFunction } from 'i18next';
import {
  MAX_SONGS,
  SUGGESTED_SONGS,
  aimParts,
  collectProgress,
  forNumberIn,
  journeyProgress,
  playing,
  renewSongs,
  sessionsAsked,
  setSongs,
  songGoal,
  songSport,
  songStates,
  suggestSongs,
  toIsoDate,
  trainingFor,
  weekOf,
  type Aim,
  type AimSong,
  type Id,
  type IsoDate,
  type Lang,
  type PlannedSession,
  type PlannedSnack,
  type Profile,
  type SongBasis,
  type SongInput,
  type SongState,
} from '../core/index.ts';
import type { WeekbeatDB } from '../core/model/db.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { leadingAim, type AimFacts } from './aim.ts';
import { reachOf, wayFrom } from './bigGoal.ts';
import { collectInput, collectName, collectSo } from './collect.ts';
import { kmText } from './distance.ts';
import { shortName } from './shortName.ts';

/** The set list of a goal (#347): its songs from the person's own amounts, how far each one is, and what plays now. */

const DAY = 86_400_000;
const mondayOf = (d: IsoDate) => toIsoDate(weekOf(new Date(`${d}T12:00`))[0]!);

/** Steps of the skill: all of them in order, and those that are met. */
function stepsOf(aim: Aim, facts: AimFacts): { all: Id[]; met: Set<Id> } | undefined {
  const journey = aim.kind === 'skill' ? journeys.find((j) => j.id === aim.journeyId) : undefined;
  if (!journey) return undefined;
  const run = facts.runs.find((r) => r.journeyId === journey.id);
  if (!run) return { all: journey.steps.map((s) => s.id), met: new Set() };
  const { steps } = journeyProgress({ ...facts, journey, run, exercises: exerciseLibrary });
  return {
    all: steps.map((s) => s.step.id),
    met: new Set(steps.flatMap((s) => (s.state === 'done' ? s.step.id : []))),
  };
}

const numberOfAim = (aim: Aim, profile: Profile) =>
  aim.kind === 'number' ? profile.collectGoals?.find((g) => g.id === aim.collectId) : undefined;

export function songInput(aim: Aim, profile: Profile, today: IsoDate, facts: AimFacts): SongInput {
  const number = numberOfAim(aim, profile);
  const steps = stepsOf(aim, facts)?.met;
  return {
    ...collectInput(profile, today, facts),
    // A song of a number counts from where the number counts.
    since: !number ? aim.since : number.kind === 'year' ? `${number.year}-01-01` : number.since,
    ...(steps ? { steps } : {}),
  };
}

/** How far each song of the goal is. */
export const songsOf = (aim: Aim, profile: Profile, today: IsoDate, facts: AimFacts): SongState[] =>
  songStates(aim.songs ?? [], songInput(aim, profile, today, facts)).map((s) =>
    // Whoever lowers the weekly goal is never asked for the old number of sessions by a song that is still open.
    s.song.per && !s.finished
      ? { ...s, song: { ...s.song, per: Math.min(s.song.per, sessionsAsked(profile.goals)) } }
      : s,
  );

/** What the suggestions go by: the weekly goal, the amount, the way to the day and the steps, all the person's own. */
export function songBasis(aim: Aim, profile: Profile, today: IsoDate, facts: AimFacts): SongBasis {
  const monday = mondayOf(today);
  const front = { ...profile, aim };
  const forNumber = forNumberIn(front, monday, {
    logs: facts.logs,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
  });
  const parts = aimParts(front, activityCatalogue, knowledgeRules, forNumber);
  const part = parts.find((p) => p.id === 'sport');
  const goal = numberOfAim(aim, profile);
  const big = aim.bigGoal ?? (aim.kind === 'day' ? profile.bigGoal : undefined);
  const id = big?.activityTypeId ?? (goal && goal.kind !== 'number' ? goal.activityTypeIds?.[0] : aim.activityTypeId);
  const steps = stepsOf(aim, facts);
  const reach = (big && reachOf(big, profile.id, facts, today)) ?? Infinity;
  const day = aim.until ?? big?.date;
  return {
    sessions: sessionsAsked(profile.goals),
    ...(id ? { sport: { id: trainingFor({ activityTypeId: id }), perWeek: Math.max(1, part?.target ?? 1) } } : {}),
    ...(goal ? { number: { goal, done: collectProgress(goal, collectInput(profile, today, facts)).done } } : {}),
    ...(big
      ? {
          way: wayFrom(big, profile.id, facts.logs, facts.sessions, today)
            .filter((w) => w.kind === 'grow')
            // No small goal asks for more than the free times allow (#372).
            .map((w) => Math.min(w.km, reach)),
        }
      : {}),
    ...(steps ? { steps: steps.all.filter((s) => !steps.met.has(s)) } : {}),
    ...(parts.some((p) => p.id === 'endurance') && parts.some((p) => p.id === 'strength') ? { both: true } : {}),
    ...(day && day > today
      ? { weeksLeft: Math.max(1, Math.floor((Date.parse(day) - Date.parse(today)) / DAY / 7)) }
      : {}),
  };
}

/** Whether a goal has songs: "just my week" has them too, only "not sure yet" is no goal. */
export const hasSetList = (aim: Aim | undefined): aim is Aim => !!aim && aim.kind !== 'open';

/** A new set list, or the songs ahead worked out anew; for an encore longer ones, once those before are played. */
export function freshSongs(aim: Aim, profile: Profile, today: IsoDate, facts: AimFacts): AimSong[] {
  const basis = songBasis(aim, profile, today, facts);
  const states = songsOf(aim, profile, today, facts);
  const input = songInput(aim, profile, today, facts);
  for (const times of [1, 2, 4, 8, 16]) {
    const fresh = suggestSongs(basis, times).slice(0, SUGGESTED_SONGS);
    const next = renewSongs(states, fresh, () => crypto.randomUUID(), MAX_SONGS);
    // What is finished the moment it is suggested is no song.
    const open = next.filter(
      (s) => states.some((x) => x.song.id === s.id) || songStates([s], input).some((x) => !x.finished),
    );
    if (open.some((s) => !states.some((x) => x.song.id === s.id))) return open;
  }
  return states.map((s) => s.song);
}

/** After the goal has changed: songs ahead follow its new amount, finished and own ones stay. */
export async function followGoal(db: WeekbeatDB, profileId: Id, today: IsoDate, facts: AimFacts): Promise<void> {
  const profile = (await db.profiles.get(profileId))!;
  const aim = leadingAim(profile);
  if (!aim?.songs) return;
  await setSongs(db, profileId, aim.id, freshSongs(aim, profile, today, facts));
}

/** "10 km Joggen", "8 km am Stück", "3 Wochen mit Ausdauer und Kraft", or the person's own words. */
export function songName(song: AimSong, aim: Aim, t: TFunction, lang: Lang): string {
  const { kind, target = 1, per = 1 } = song;
  const sport = activityCatalogue.find((a) => a.id === song.activityTypeId)?.name[lang];
  const name = sport && shortName(sport);
  if (kind === 'own') return song.text ?? '';
  if (kind === 'step') {
    const journey = journeys.find((j) => j.id === aim.journeyId);
    const all = [...(journey?.steps ?? []), ...(journey?.fork?.branches ?? []).flatMap((b) => b.steps)];
    const id = all.find((s) => s.id === song.stepId)?.exerciseId;
    return exerciseLibrary.find((e) => e.id === id)?.name[lang] ?? t('setList.step');
  }
  if (kind === 'once') return t('setList.once', { km: kmText(target, lang), name });
  if (kind === 'weeks') {
    if (song.both) return t('setList.weeksBoth', { count: target });
    if (name && per === 1) return t('setList.weeksOf', { count: target, name });
    return t('setList.weekCount', {
      count: target,
      what: name ? t('setList.times', { count: per, name }) : t('setList.sessions', { count: per }),
    });
  }
  const { unit = 'sessions' } = song;
  return collectName(
    t,
    lang,
    unit === 'reps'
      ? { id: song.id, kind: 'number', exerciseId: song.exerciseId ?? '', target, since: '' }
      : {
          id: song.id,
          kind: 'total',
          unit,
          target,
          since: '',
          ...(song.activityTypeId ? { activityTypeIds: [song.activityTypeId] } : {}),
        },
  );
}

/** "12 von 25 km", "1 von 3 Wochen"; nothing for what is only done or not. */
export function songSoFar(s: SongState, input: SongInput, t: TFunction, lang: Lang): string {
  if (s.finished) return t('setList.done');
  const goal = songGoal(s.song, input);
  if (goal) return collectSo(t, lang, goal, s.done);
  if (s.song.kind === 'once') return t('setList.far', { done: kmText(s.done, lang), target: kmText(s.target, lang) });
  if (s.song.kind === 'weeks') return t('setList.weeksDone', { done: s.done, count: s.target });
  return '';
}

/** Whether a planned session is one the song counts. */
export function countsFor({ song }: SongState, session: PlannedSession): boolean {
  if (song.kind === 'own' || song.kind === 'step' || song.unit === 'reps') return false;
  const sport = songSport(song);
  return !sport || trainingFor({ activityTypeId: session.activityTypeId }) === sport;
}

/** The next thing in the plan that the song counts. */
export function nextFor(
  state: SongState,
  aim: Aim,
  today: IsoDate,
  sessions: readonly PlannedSession[],
  snacks: readonly PlannedSnack[],
): IsoDate | undefined {
  const { song } = state;
  if (song.kind === 'own') return undefined;
  if (song.kind === 'step' || song.unit === 'reps')
    return snacks
      .filter(
        (s) =>
          s.on >= today && (song.unit === 'reps' ? s.exerciseId === song.exerciseId : s.journeyId === aim.journeyId),
      )
      .map((s) => s.on)
      .sort()[0];
  return sessions
    .filter(
      (s) =>
        s.status === 'accepted' &&
        s.start.slice(0, 10) >= today &&
        countsFor(state, s) &&
        (song.kind !== 'once' || s.effort === undefined || s.effort === 'long'),
    )
    .map((s) => s.start.slice(0, 10))
    .sort()[0];
}

/** What plays now, and what was finished in the week that starts on `weekStart`. */
export function onStageNow(aim: Aim, profile: Profile, today: IsoDate, weekStart: IsoDate, facts: AimFacts) {
  const states = songsOf(aim, profile, today, facts);
  const earlier = {
    ...facts,
    logs: facts.logs.filter((l) => l.start < weekStart),
    sets: facts.sets.filter((s) => s.at < weekStart),
  };
  const before = songsOf(aim, profile, today, earlier);
  const fresh = states.filter(
    (s, i) => s.finished && (s.song.kind === 'own' ? (s.song.doneOn ?? '') >= weekStart : !before[i]!.finished),
  );
  return { states, now: playing(states), fresh };
}
