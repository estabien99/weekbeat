import { isPaused, isSeated, isoWeek, type Id } from '../core/index.ts';
import { leadingAim } from './aim.ts';
import { gapOf, serves, type WeekBar } from './brings.ts';
import { journeyRecord, type CrateInput, type CrateRecord } from './crate.ts';
import { byWhy, pickOfWeek } from './crateWhy.ts';
import { journeys } from '../exercises/journeys/index.ts';
import { sameFamily } from './families.ts';
import { onBar, shelvesOf } from './shelves.ts';
import { playsSport } from './sport.ts';
import { SEATED_JOURNEY } from './surpriseJourney.ts';
import type { Role, Spot } from './stage.ts';

/**
 * The one next step on "Entdecken" (#358). `gap`: the goal lacks something this week that nothing of theirs brings;
 * `week`: one of their sports brings it, so it only needs a day; then a sport, a skill and something short where there
 * is none; `stands`: all of that is there and the rest is an extra.
 */
export const GUIDE_KINDS = ['gap', 'week', 'sport', 'skill', 'short', 'stands'] as const;
export type GuideKind = (typeof GUIDE_KINDS)[number];

export interface Guide {
  kind: GuideKind;
  /** The place on the stage it is about; none for the week, and where all is there. */
  place?: Role;
  /** What the goal lacks; with `stands` they passed over it. */
  bar?: WeekBar;
  /** Best first; the first is Weekbeat's tip. */
  records: CrateRecord[];
}

/** Few enough to choose from at a glance. */
const CHOICES = 3;
/** So many ideas take turns, week by week. */
const TURNS = 4;

/** The best first, then something of another kind, so it is a real choice. */
function choiceOf(records: readonly CrateRecord[]): CrateRecord[] {
  const [first, ...rest] = records;
  if (!first) return [];
  const other = rest.find((r) => r.kind !== first.kind);
  return [first, ...(other ? [other] : []), ...rest.filter((r) => r !== other)].slice(0, CHOICES);
}

/**
 * Asked for right now. `skipped`: what the person said "not now" to; `unsure`: a session that is over may have brought
 * what the goal lacks, so nothing is called missing yet.
 */
export function guideOf(
  input: CrateInput,
  stage: readonly Spot[],
  bars: readonly WeekBar[],
  { skipped = new Set(), unsure = false }: { skipped?: ReadonlySet<GuideKind>; unsure?: boolean } = {},
): Guide | undefined {
  const { profile, today } = input;
  if (isPaused(profile, today)) return undefined;
  const shelves = shelvesOf(input);
  const plays = (role: Role) => stage.some((s) => s.place === role && s.pads.some((p) => p.id !== 'sport:any'));
  // Weekbeat may have put a sport into the week that is not on their list: that one plays already.
  const playing = stage.flatMap((s) => s.pads.flatMap((p) => (p.kind === 'sport' ? (p.activityIds ?? []) : [])));
  const isNew = (r: CrateRecord) => r.kind !== 'sport' || !playing.some((id) => sameFamily(id, r.activity.id));
  const sports = byWhy([...shelves.big, ...shelves.new].filter(isNew), input);
  const aim = leadingAim(profile);
  const sits = profile.hobbies.some(isSeated);

  const lack = unsure ? undefined : gapOf(bars);
  const gap = (): Guide | undefined => {
    const bar = lack;
    if (!bar) return undefined;
    // Another record would not help: theirs brings it and only has no day yet.
    if (profile.hobbies.some((id) => playsSport(profile, id) && serves(bar, id)))
      return { kind: 'week', bar, records: [] };
    const records = sports.filter((r) => onBar(r, profile, bar));
    return records.length > 0 ? { kind: 'gap', place: 'big', bar, records } : undefined;
  };
  const sport = (): Guide | undefined =>
    plays('big') || plays('new') ? undefined : { kind: 'sport', place: 'big', records: sports };
  const skill = (): Guide | undefined => {
    // The goal itself is the skill: another one may play while it rests.
    const own = aim?.kind === 'skill' && journeys.find((j) => j.id === aim.journeyId);
    const learns = own && input.runs.some((r) => r.journeyId === own.id && !r.resting);
    if (learns || (!own && plays('goal'))) return undefined;
    if (own) return { kind: 'skill', place: 'goal', records: [journeyRecord(own, input.gear)] };
    // One skill is made for sitting (#354).
    if (sits)
      return {
        kind: 'skill',
        place: 'goal',
        records: shelves.goal.filter((r) => r.kind === 'journey' && r.journey.id === SEATED_JOURNEY),
      };
    const pick = pickOfWeek(input);
    const others = shelves.goal.filter((r) => r.kind === 'journey' && !r.missing && r.id !== pick?.id);
    return { kind: 'skill', place: 'goal', records: [...(pick ? [pick] : []), ...others] };
  };
  const short = (): Guide | undefined =>
    plays('small') ? undefined : { kind: 'short', place: 'small', records: shelves.small };

  const order = aim?.kind === 'skill' ? [skill, gap, sport, short] : [gap, sport, skill, short];
  for (const step of order) {
    const found = step();
    if (found && !skipped.has(found.kind) && (found.kind === 'week' || found.records.length > 0))
      return { ...found, records: choiceOf(found.records) };
  }
  // One idea on top at most, another one each week, and none next to what the person just passed over.
  if (lack) return { kind: 'stands', bar: lack, records: [] };
  const ideas = shelves.new
    .filter((r) => isNew(r) && (!sits || (r.kind === 'sport' && isSeated(r.activity.id))))
    .slice(0, TURNS);
  return {
    kind: 'stands',
    records: ideas.slice(isoWeek(new Date(`${today}T12:00`)).week % (ideas.length || 1)).slice(0, 1),
  };
}

/** What the person does not want suggested for now. Kept only while the app is open: saving it is a privacy matter. */
const skips = new Map<Id, Set<GuideKind>>();

export const skippedSteps = (profileId: Id): ReadonlySet<GuideKind> => skips.get(profileId) ?? new Set();

export const skipStep = (profileId: Id, kind: GuideKind): void => {
  skips.set(profileId, new Set([...skippedSteps(profileId), kind]));
};
