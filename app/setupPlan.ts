import {
  acceptSessions,
  addPlace,
  createHousehold,
  intensityOf,
  intensityThresholds,
  isoWeekday,
  moderateEquivalentMinutes,
  normalizeWindows,
  planWeek,
  saveActivityMix,
  saveHealthCheck,
  savePreferences,
  saveProgramme,
  setStyle,
  setWindows,
  type ActivityMix,
  type ActivityType,
  type Daylight,
  type Id,
  type IsoDate,
  type IsoDateTime,
  type KnowledgeRule,
  type Lang,
  type NewPlace,
  type Place,
  type PlanInput,
  type PlanNote,
  type PlannedSession,
  type Profile,
  type Programme,
  type TimeWindow,
  type Weekday,
  type WeeklyTargetData,
} from '../core/index.ts';
import { coachProgramme } from '../connectors/freeletics-coach/coach.ts';
import type { WeekbeatDB } from '../core/model/db.ts';
import { exerciseLibrary } from '../exercises/index.ts';

/**
 * The guided setup (issue #61): what the person likes, when it fits, and the first week. Everything here is pure
 * except `saveSetup`, which writes the whole result at once at the end (nothing is stored while the person is
 * still choosing, so the app shell can't jump past a step).
 */

/** Tiles of step 1 and the catalogue activities each one stands for. */
export const TILES = [
  { id: 'mtb', activities: ['mtb'] },
  { id: 'freeletics', activities: [], needs: 'coach' },
  { id: 'run', activities: ['jogging'] },
  { id: 'yoga', activities: ['yoga'] },
  { id: 'swim', activities: ['swimming-laps'], needs: 'place' },
  { id: 'gym', activities: ['weight-training'], needs: 'place' },
  { id: 'boulder', activities: ['bouldering'], needs: 'place' },
  { id: 'box', activities: ['boxing'] },
  { id: 'hiit', activities: ['tabata'] },
  { id: 'dance', activities: ['dance-fitness'] },
  { id: 'home', activities: ['bodyweight-moderate'] },
  { id: 'walk', activities: ['brisk-walking'] },
] as const satisfies readonly { id: string; activities: readonly string[]; needs?: 'coach' | 'place' }[];
export type TileId = (typeof TILES)[number]['id'];

/** With nothing picked, Weekbeat suggests sessions at home (mockup "Setup 1"). */
const HOME_TILE = 'home' satisfies TileId;

/** Columns of step 2 and the time window each one stands for (user decision 29.11.2026; editable under "Ich"). */
export const PARTS = {
  morning: { from: '06:00', to: '09:00' },
  noon: { from: '11:30', to: '14:00' },
  evening: { from: '17:30', to: '21:00' },
} as const;
/** A midday slot that is a break at work: one hour, not the whole midday (editable under "Ich"). */
export const WORK_BREAK = { from: '12:00', to: '13:00' } as const;
export type Part = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as Part[];
export const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** A chosen cell of the step-2 grid, e.g. "1-evening" for Monday evening. */
export type Slot = `${Weekday}-${Part}`;
export const slotOf = (day: Weekday, part: Part): Slot => `${day}-${part}`;

/** "Weekbeat wählt" or a fixed number of sessions per week (the choices of the mockup). */
export const FREQUENCIES = ['auto', 2, 3, 4] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export interface SetupChoices {
  name: string;
  lang: Lang;
  tiles: TileId[];
  slots: Slot[];
  /** Days the Freeletics Coach is set to. */
  coachDays?: Weekday[];
  frequency: Frequency;
  /** The midday slots from Monday to Friday are a break at work. */
  workBreak?: boolean;
  /** More or less of something, set next to the proposal. */
  activityMix?: ActivityMix[];
  ridesInDark?: boolean;
}

/**
 * Tiles that happen at a place get one to start with, so the first week can use them. The person adds the way there,
 * hours and membership later under "Orte".
 */
const STARTER_PLACES = {
  gym: { name: { de: 'Fitnessstudio', en: 'Gym' }, category: 'strength' },
  swim: { name: { de: 'Schwimmbad', en: 'Swimming pool' }, category: 'swimming' },
  boulder: { name: { de: 'Boulderhalle', en: 'Bouldering hall' }, category: 'climbing' },
} as const satisfies Partial<Record<TileId, { name: Record<Lang, string>; category: string }>>;

export function starterPlaces(tiles: readonly TileId[], lang: Lang): (NewPlace & Place)[] {
  return (Object.keys(STARTER_PLACES) as (keyof typeof STARTER_PLACES)[])
    .filter((id) => tiles.includes(id))
    .map((id) => ({
      id: `${DRAFT_ID}-${id}`,
      name: STARTER_PLACES[id].name[lang],
      kind: 'own',
      membershipIds: [],
      categories: [STARTER_PLACES[id].category],
      equipment: [],
    }));
}

/** Id of the person while the setup runs; replaced by the stored profile's id on save. */
export const DRAFT_ID = 'setup-draft';
const DRAFT_COACH_ID = 'setup-draft-coach';

/** Freeletics Coach days, if the person picked Freeletics and said which (#220). */
export const coachDaysOf = (c: Pick<SetupChoices, 'tiles' | 'coachDays'>): Weekday[] =>
  c.tiles.includes('freeletics') ? [...(c.coachDays ?? [])].sort((a, b) => a - b) : [];

/** The Coach trains 2 to 5 times a week (connectors/freeletics-coach/README.md); no day at all means "not yet". */
export const coachDaysFit = (days: readonly Weekday[]): boolean =>
  days.length === 0 || (days.length >= 2 && days.length <= 5);

/** The times to start from: a Coach day without a time gets the evening, which the person sees and can change. */
export const withCoachDays = (slots: readonly Slot[], days: readonly Weekday[]): Slot[] => [
  ...slots,
  ...days.filter((d) => !slots.some((s) => s.startsWith(`${d}-`))).map((d) => slotOf(d, 'evening')),
];

/** Activity ids for the picked tiles; none picked → the home tile's, unless the Coach plan already fills the week. */
export function hobbiesOf(tiles: readonly TileId[], coachDays: readonly Weekday[] = []): Id[] {
  const ids = TILES.filter((t) => tiles.includes(t.id)).flatMap((t) => [...t.activities]);
  const fallback = TILES.find((t) => t.id === HOME_TILE)!.activities;
  return [...new Set(ids.length > 0 || coachDays.length > 0 ? ids : fallback)].sort();
}

/** Picked tiles with something left to add later: the Coach plan, and details of the starter places. */
export function needsOf(tiles: readonly TileId[]): { coach: boolean; place: boolean } {
  const picked = TILES.filter((t) => tiles.includes(t.id));
  const needs = picked.map((t) => ('needs' in t ? t.needs : undefined));
  return { coach: needs.includes('coach'), place: needs.includes('place') };
}

/** Whether the person picked midday on a workday, so a work break is worth asking about. */
export const hasWorkdayNoon = (slots: readonly Slot[]): boolean =>
  slots.some((s) => s.endsWith('-noon') && Number(s[0]) <= 5);

export function windowsOf(slots: readonly Slot[], workBreak = false): TimeWindow[] {
  return normalizeWindows(
    slots.map((s) => {
      const [day, part] = s.split('-') as [string, Part];
      const atWork = workBreak && part === 'noon' && Number(day) <= 5;
      return { day: Number(day) as Weekday, ...(atWork ? { ...WORK_BREAK, workBreak: true as const } : PARTS[part]) };
    }),
  );
}

/** The WHO weekly target for adults (knowledge base); the setup asks no age, so it uses the adult rule. */
export function weeklyTarget(rules: readonly KnowledgeRule[]): WeeklyTargetData {
  const rule = rules.find((r) => r.id === 'who-weekly-targets-adults');
  if (!rule || rule.part !== 'weekly-targets' || !rule.data.moderateMinutes) {
    throw new Error('Knowledge base has no adult weekly target');
  }
  return rule.data;
}

/**
 * Sessions per week and their length: the WHO weekly minimum split over the sessions (user decision 29.11.2026).
 * "Weekbeat wählt" takes one session per free day, within the choices offered (2–4).
 */
export function goalOf(
  frequency: Frequency,
  slots: readonly Slot[],
  rules: readonly KnowledgeRule[],
): { sessions: number; sessionMin: number } {
  const offered = FREQUENCIES.filter((f): f is Exclude<Frequency, 'auto'> => f !== 'auto');
  const days = new Set(slots.map((s) => s.split('-')[0])).size;
  const sessions =
    frequency === 'auto' ? Math.min(Math.max(days, Math.min(...offered)), Math.max(...offered)) : frequency;
  const minutes = weeklyTarget(rules).moderateMinutes!.min;
  return { sessions, sessionMin: Math.round(minutes / sessions) };
}

/** The goal of the setup: "Weekbeat wählt" makes room for every Coach day, and takes only those if that is all. */
export function setupGoal(c: SetupChoices, rules: readonly KnowledgeRule[]): { sessions: number; sessionMin: number } {
  const days = coachDaysOf(c);
  const goal = goalOf(c.frequency, c.slots, rules);
  if (c.frequency !== 'auto' || days.length === 0) return goal;
  const sessions = hobbiesOf(c.tiles, days).length === 0 ? days.length : Math.max(goal.sessions, days.length);
  return { sessions, sessionMin: Math.round(weeklyTarget(rules).moderateMinutes!.min / sessions) };
}

/** The Coach plan as far as the setup knows it; kind, length and places can be changed under "Ich". */
function setupCoach(
  c: SetupChoices,
  profileId: Id,
  rules: readonly KnowledgeRule[],
): Omit<Programme, 'id'> | undefined {
  const weekdays = coachDaysOf(c);
  if (weekdays.length === 0) return undefined;
  const durationMin = setupGoal(c, rules).sessionMin;
  return coachProgramme(profileId, {
    daysPerWeek: weekdays.length,
    durationMin,
    kind: 'bodyweight',
    weightPlaceIds: [],
    weekdays,
  });
}

/** For the first week only the Coach days still ahead; the ones gone are not made up on other days. */
function draftCoach(c: SetupChoices, notBefore: IsoDateTime, rules: readonly KnowledgeRule[]): Programme[] {
  const p = setupCoach(c, DRAFT_ID, rules);
  if (!p) return [];
  const today = isoWeekday(new Date(notBefore));
  const time = notBefore.slice(11, 16);
  const ahead = p.weekdays!.filter(
    (d) =>
      d > today ||
      (d === today && c.slots.some((s) => s.startsWith(`${d}-`) && PARTS[s.slice(2) as Part].from >= time)),
  );
  return ahead.length > 0 ? [{ ...p, id: DRAFT_COACH_ID, daysPerWeek: ahead.length, weekdays: ahead }] : [];
}

/** The person as the planner sees them during setup (nothing stored yet). */
export function draftProfile(c: SetupChoices, rules: readonly KnowledgeRule[]): Profile {
  // No length of its own: the planner's auto length shares the WHO minimum over the sessions (issue #64).
  const { sessions } = setupGoal(c, rules);
  return {
    id: DRAFT_ID,
    householdId: DRAFT_ID,
    name: c.name.trim(),
    lang: c.lang,
    level: 'beginner',
    goals: [{ kind: 'sessions', target: sessions }],
    hobbies: hobbiesOf(c.tiles, coachDaysOf(c)),
    // Everyone starts simple (owner decision 26.12.2026, #220); the rest is under "Ich" when they want it.
    style: 'simple',
    limitations: [],
    game: { enabled: true },
    autoPlan: false,
    ...(c.activityMix?.length ? { activityMix: c.activityMix } : {}),
    ...(c.ridesInDark ? { ridesInDark: true } : {}),
  };
}

/** Planner input for the first week: only what the setup knows (starter places and Coach days, no memberships yet). */
export function draftInput(
  c: SetupChoices,
  base: {
    weekStart: IsoDate;
    notBefore: IsoDateTime;
    catalogue: ActivityType[];
    rules: KnowledgeRule[];
    daylight?: Daylight[];
  },
): PlanInput {
  return {
    ...base,
    starting: true,
    profiles: [draftProfile(c, base.rules)],
    availability: [{ id: DRAFT_ID, profileId: DRAFT_ID, windows: windowsOf(c.slots, c.workBreak), busy: [] }],
    places: starterPlaces(c.tiles, c.lang),
    memberships: [],
    programmes: draftCoach(c, base.notBefore, base.rules),
    anchors: [],
    logs: [],
    // Nothing of the household's own yet: built-in workouts use the library.
    exercises: exerciseLibrary,
  };
}

const byStart = (a: PlannedSession, b: PlannedSession) => a.start.localeCompare(b.start);

/** The Coach days (#220): they are set in the Coach, so they get their day before anything else is planned. */
function coachSessions(input: PlanInput): PlannedSession[] {
  const days = input.programmes.flatMap((p) => p.weekdays ?? []);
  if (days.length === 0) return [];
  const plan = planWeek({
    ...input,
    availability: input.availability.map((a) => ({ ...a, windows: a.windows.filter((w) => days.includes(w.day)) })),
  });
  return plan.proposals.map((p) => p.session).filter((s) => s.programmeId);
}

/** The first proposal: the Coach days, and the rest of the week around them. */
export function firstWeek(input: PlanInput): { sessions: PlannedSession[]; notes: PlanNote[] } {
  const coach = coachSessions(input);
  const plan = planWeek({ ...input, anchors: coach });
  const rest = plan.proposals.map((p) => p.session);
  // Once more next to the rest, so each reason counts the whole week ("2 von 3").
  const told = coachSessions({ ...input, anchors: rest });
  const whys = new Map(told.map((s) => [s.start, s.why]));
  const sessions = [...coach.map((s) => ({ ...s, why: whys.get(s.start) ?? s.why })), ...rest].sort(byStart);
  return { sessions, notes: plan.notes };
}

/** How many alternatives a swap looks through for a different activity before it takes another slot. */
const SWAP_TRIES = 20;

const skipped = (s: PlannedSession): PlannedSession => ({ ...s, status: 'skipped' });

/**
 * Swaps one session of the proposal for the planner's next best one, preferring a different activity; the
 * others stay as they are. Returns null when nothing else fits. The planner decides; this only tells it which
 * slots the person declined.
 */
export function swapSession(
  input: PlanInput,
  sessions: readonly PlannedSession[],
  index: number,
  declined: readonly PlannedSession[],
): { sessions: PlannedSession[]; declined: PlannedSession[] } | null {
  const target = sessions[index];
  if (!target) return null;
  const kept = sessions.filter((_, i) => i !== index);
  const base = [...declined, skipped(target)];
  let tried = base;
  for (let i = 0; i < SWAP_TRIES; i++) {
    const next = planWeek({ ...input, anchors: [...kept, ...tried] }).proposals[0]?.session;
    if (!next) break;
    if (next.activityTypeId !== target.activityTypeId) {
      return { sessions: [...kept, next].sort(byStart), declined: tried };
    }
    tried = [...tried, skipped(next)];
  }
  // Only the same activity fits: offer it in its next best slot.
  const same = planWeek({ ...input, anchors: [...kept, ...base] }).proposals[0]?.session;
  return same ? { sessions: [...kept, same].sort(byStart), declined: base } : null;
}

/**
 * A week against the WHO target: moderate-equivalent minutes (light sessions don't count, vigorous count double per
 * the target's own ranges) and days with strength training. Takes planned sessions (setup's first week) or logs
 * (what Heute counts).
 */
export function weekSummary(
  sessions: readonly Pick<PlannedSession, 'activityTypeId' | 'start' | 'durationMin'>[],
  catalogue: readonly ActivityType[],
  rules: KnowledgeRule[],
): { minutes: number; target: number; strengthDays: number; strengthDaysMin?: number } {
  const target = weeklyTarget(rules);
  const t = intensityThresholds(rules);
  let moderate = 0;
  let vigorous = 0;
  const strength = new Set<string>();
  for (const s of sessions) {
    const a = catalogue.find((x) => x.id === s.activityTypeId);
    if (!a) continue;
    const band = intensityOf(a.met, t);
    if (band === 'moderate') moderate += s.durationMin;
    if (band === 'vigorous') vigorous += s.durationMin;
    if (a.category === 'strength') strength.add(s.start.slice(0, 10));
  }
  return {
    minutes: Math.round(moderateEquivalentMinutes(moderate, vigorous, target)),
    target: target.moderateMinutes!.min,
    strengthDays: strength.size,
    ...(target.strengthDaysMin !== undefined ? { strengthDaysMin: target.strengthDaysMin } : {}),
  };
}

/**
 * Stores the setup in one go: household and person, time windows, hobbies and length, the self-check outcome
 * and, unless it had a yes (then the plan rests), the first week as accepted. Returns the new person's id.
 */
export async function saveSetup(
  db: WeekbeatDB,
  c: SetupChoices,
  rules: readonly KnowledgeRule[],
  week: readonly PlannedSession[],
  health: { today: IsoDate; flagged: boolean },
): Promise<Id> {
  const draft = draftProfile(c, rules);
  return db.transaction(
    'rw',
    [db.households, db.profiles, db.availability, db.plannedSessions, db.places, db.memberships, db.programmes],
    async () => {
      // The household is named after its first person (user decision 29.11.2026; the app doesn't show it yet).
      const { profile } = await createHousehold(db, draft.name, {
        name: draft.name,
        lang: draft.lang,
        level: draft.level,
        goal: draft.goals[0]!,
      });
      await setWindows(db, profile.id, windowsOf(c.slots, c.workBreak));
      await savePreferences(db, profile.id, { hobbies: draft.hobbies, autoPlan: false });
      await saveActivityMix(db, profile.id, { activityMix: c.activityMix ?? [], ridesInDark: c.ridesInDark ?? false });
      const placeIds = new Map<Id, Id>();
      for (const { id, ...place } of starterPlaces(c.tiles, c.lang)) placeIds.set(id, (await addPlace(db, place)).id);
      const coach = setupCoach(c, profile.id, rules);
      const programmeId = coach && (await saveProgramme(db, coach));
      await saveHealthCheck(db, profile.id, health.today, health.flagged);
      if (!health.flagged) {
        await acceptSessions(
          db,
          week.map((s) => ({
            ...s,
            id: s.id.replace(DRAFT_ID, profile.id),
            profileId: profile.id,
            ...(s.programmeId && programmeId ? { programmeId } : {}),
            ...(s.placeId ? { placeId: placeIds.get(s.placeId) } : {}),
          })),
        );
      }
      await setStyle(db, profile.id, 'simple', health.today);
      return profile.id;
    },
  );
}
