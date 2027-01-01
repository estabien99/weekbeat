import {
  pathById,
  trainingFor,
  type Id,
  type Instrument,
  type KnowledgeRule,
  type Profile,
  type SongState,
} from '../core/index.ts';
import { knowledgeRules } from '../knowledge/index.ts';
import { leadingAim } from './aim.ts';
import type { WeekEntry } from './aimWeek.ts';
import { helpsGoal, serves, type WeekBar } from './brings.ts';
import { routineRecord, type CrateRecord } from './crate.ts';
import type { Pad } from './mixer.ts';
import { helpsAim, onBar, roleOf } from './shelves.ts';
import type { Spot } from './stage.ts';
import { tourStop } from './tour.ts';

/**
 * "One goal, one concert" (#384): the goal in front is the concert, the small goals lead from room to room, and the
 * instruments are what the goal needs. Derived from the goal, the week and what the person does; nothing is stored.
 */
export const PLACES = ['sport', 'endurance', 'strength', 'skill', 'short', 'guest'] as const;
export type PlaceId = (typeof PLACES)[number];

/** Who plays what, the same in every goal. */
export const INSTRUMENT_OF: Record<PlaceId, Instrument> = {
  sport: 'drums',
  endurance: 'drums',
  strength: 'bass',
  skill: 'melody',
  short: 'percussion',
  guest: 'synth',
};

export interface Place {
  id: PlaceId;
  /** For the goal, or on top for whoever likes. */
  forGoal: boolean;
  /** What the goal asks for in a week; none where it names nothing. */
  bar?: WeekBar;
  /** The sport it is about; none for "your sports". */
  activityTypeId?: Id;
  pads: Pad[];
  /** Sessions of the week that play here without a record of their own. */
  by: readonly WeekEntry[];
}

/** Whether somebody plays there. */
export const isPlaying = (p: Place): boolean => p.pads.length > 0 || p.by.length > 0;

/** The sport the goal in front is about, as it is trained. */
export function goalSport(profile: Profile): Id | undefined {
  const aim = leadingAim(profile);
  const number = aim?.kind === 'number' ? profile.collectGoals?.find((g) => g.id === aim.collectId) : undefined;
  const id =
    aim?.bigGoal?.activityTypeId ??
    aim?.activityTypeId ??
    (number && number.kind !== 'number' ? number.activityTypeIds?.[0] : undefined);
  return id && trainingFor({ activityTypeId: id });
}

const asked = (bars: readonly WeekBar[]) => bars.filter((b) => b.target !== undefined);

/** The places of the stage for this goal, with what plays there. */
export function placesOf(profile: Profile, spots: readonly Spot[], bars: readonly WeekBar[]): Place[] {
  const at = (role: Spot['place']) => spots.find((s) => s.place === role)?.pads ?? [];
  const needs = asked(bars);
  const sport = goalSport(profile);
  const learns = leadingAim(profile)?.kind === 'skill';
  const main: Place[] = needs.map((bar) => ({
    id: bar.id as PlaceId,
    forGoal: true,
    bar,
    ...(bar.activityTypeId ? { activityTypeId: bar.activityTypeId } : {}),
    pads: [],
    by: bar.by,
  }));
  // A goal without a wish for the week: its sport, or simply what the person does.
  if (main.length === 0 && !learns)
    main.push({ id: 'sport', forGoal: true, ...(sport ? { activityTypeId: sport } : {}), pads: [], by: [] });
  const skill: Place = { id: 'skill', forGoal: true, pads: at('goal'), by: [] };
  const guest: Place = { id: 'guest', forGoal: false, pads: [], by: [] };

  const fits = (pad: Pad, p: Place): boolean => {
    if (pad.kind === 'long') return p.id === 'sport' || p.id === 'endurance';
    if (pad.kind === 'rhythm') {
      const path = pathById(pad.enrollment.pathId);
      if (!path) return false;
      const record = routineRecord(path);
      return p.bar ? onBar(record, profile, p.bar) : !sport || helpsAim(record, profile, bars);
    }
    if (pad.kind !== 'sport') return false;
    const ids = pad.activityIds ?? [];
    if (p.bar) return ids.some((id) => serves(p.bar!, id));
    return !sport || ids.some((id) => helpsGoal(profile, bars, id));
  };
  for (const pad of [...at('big'), ...at('new')]) {
    // "Any sport" is no record.
    if (pad.id === 'sport:any') continue;
    const fit = main.filter((p) => fits(pad, p));
    (fit.find((p) => p.pads.length === 0) ?? fit[0] ?? guest).pads.push(pad);
  }
  guest.pads.push(...at('challenge'));
  // A skill from the pool asks for its sport too, but the skill is the goal.
  const goal = learns ? [skill, ...main] : [...main, skill];
  return [...goal, { id: 'short', forGoal: false, pads: at('small'), by: [] }, guest];
}

/** Whether a record would play at a place. */
export function playsAt(record: CrateRecord, place: Place, places: readonly Place[], profile: Profile): boolean {
  const role = roleOf(record, profile);
  const sessions = role === 'big' || role === 'plan' || role === 'new';
  const needed = (p: Place) => {
    if (p.bar) return onBar(record, profile, p.bar);
    return p.id === 'sport' && (!p.activityTypeId || helpsAim(record, profile, []));
  };
  switch (place.id) {
    case 'skill':
      return role === 'goal';
    case 'short':
      return role === 'small';
    case 'guest':
      // Something new to try is for a guest too, where the goal names no sport.
      return role === 'challenge' || role === 'new' || (sessions && !places.some(needed));
    default:
      return sessions && needed(place);
  }
}

/** Where a record would play: for the goal before on top, and at a quiet place before one where somebody plays. */
export function placeFor(record: CrateRecord, places: readonly Place[], profile: Profile): Place | undefined {
  const fit = places.filter((p) => playsAt(record, p, places, profile));
  const own = fit.filter((p) => p.forGoal);
  return own.find((p) => !isPlaying(p)) ?? own[0] ?? fit[0];
}

/** Why strength or endurance belongs to the goal, as the knowledge base says it; none where no rule speaks about it. */
export function ruleFor(place: Place, profile: Profile): KnowledgeRule | undefined {
  if (!place.bar || (place.id !== 'strength' && place.id !== 'endurance')) return undefined;
  const sport = leadingAim(profile)?.kind === 'sport' ? goalSport(profile) : undefined;
  if (sport === undefined) return knowledgeRules.find((r) => r.id === 'who-weekly-targets-adults');
  return knowledgeRules.find(
    (r) => r.part === 'support' && r.data.by === 'strength' && r.data.forActivityIds.includes(sport),
  );
}

/** The room the person plays in: every finished small goal opens the next one. */
export const roomOf = (states: readonly SongState[]) => {
  const played = states.filter((s) => s.finished).length;
  return { n: played + 1, ...tourStop(played + 1) };
};
