import {
  acceptSessions,
  addProfile,
  addPlace,
  createHousehold,
  intensityOf,
  intensityThresholds,
  addDays,
  isoWeekday,
  moderateEquivalentMinutes,
  normalizeWindows,
  planWeek,
  saveHealthCheck,
  savePreferences,
  saveProgramme,
  setFixedDates,
  setGameEnabled,
  setHumour,
  setStyle,
  setWindows,
  SHORT_VARIANT_MIN,
  startRule,
  strengthens,
  updateProfile,
  isMix,
  type ActivityType,
  type Daylight,
  type FixedDate,
  type Humour,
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
  type WeeklyGoal,
  type WeeklyTargetData,
} from '../core/index.ts';
import { saveAim, sportOf, type AimDraft } from './aim.ts';
import { coachProgramme } from '../connectors/freeletics-coach/coach.ts';
import { UNNAMED } from './person.ts';
import type { WeekbeatDB } from '../core/model/db.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { oneOfEach, sameFamily } from './families.ts';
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
  { id: 'gym', activities: ['weight-training'], needs: 'place' },
  { id: 'run', activities: ['jogging'] },
  { id: 'yoga', activities: ['yoga'] },
  { id: 'home', activities: ['bodyweight-moderate'] },
  { id: 'swim', activities: ['swimming-laps'], needs: 'place' },
  { id: 'boulder', activities: ['bouldering'], needs: 'place' },
  { id: 'box', activities: ['boxing'] },
  { id: 'hiit', activities: ['tabata'] },
  { id: 'dance', activities: ['dance-fitness'] },
  { id: 'walk', activities: ['brisk-walking'] },
] as const satisfies readonly { id: string; activities: readonly string[]; needs?: 'coach' | 'place' }[];
export type TileId = (typeof TILES)[number]['id'];
/** Whether Weekbeat proposes the activity at all; handball or a day hike have their own dates. */
const proposed = (a: Pick<ActivityType, 'suggest'> | undefined): boolean => !!a && a.suggest !== 'never';
/** What else there is to pick from the catalogue: everything no tile stands for (owner decision 28.12.2026). */
export const MORE_SPORTS: readonly ActivityType[] = activityCatalogue.filter(
  (a) => !TILES.some((t) => (t.activities as readonly string[]).includes(a.id)),
);
/** What the list still offers: one of each kind of sport, none that a tile or a picked one stands for. */
export const moreSports = (picked: readonly Id[]): ActivityType[] => {
  const there: Id[] = [...TILES.flatMap((t) => [...t.activities]), ...picked];
  return oneOfEach(MORE_SPORTS.filter((a) => !there.some((id) => sameFamily(id, a.id))));
};
/** The rest waits behind "Mehr Sportarten zeigen" (#220). */
export const FIRST_TILES = 6;

/** With nothing picked, Weekbeat suggests sessions at home (mockup "Setup 1"). */
const HOME_TILE = 'home' satisfies TileId;

/** Columns of step 2 and the time window each one stands for (user decision 29.11.2026; editable under "Ich"). */
export const PARTS = {
  morning: { from: '06:00', to: '09:00' },
  noon: { from: '11:30', to: '14:00' },
  evening: { from: '17:30', to: '21:00' },
} as const;
/** The times a person can set themselves: the columns, with weekend mornings apart. */
export const HOURS = ['morning', 'weekend', 'noon', 'evening'] as const;
export type HourKey = (typeof HOURS)[number];
export type Hours = Partial<Record<HourKey, { from: string; to: string }>>;
/** A midday slot that is a break at work: one hour, not the whole midday (editable under "Ich"). */
export const WORK_BREAK = { from: '12:00', to: '13:00' } as const;
export type Part = keyof typeof PARTS;
/** Nobody means six o'clock by a weekend morning, and in winter it is still dark then (#230). */
const WEEKEND_MORNING = { from: '09:00', to: '12:00' } as const;
const hourKey = (day: Weekday, part: Part): HourKey => (part === 'morning' && day >= 6 ? 'weekend' : part);
export const usualHours = (key: HourKey): { from: string; to: string } =>
  key === 'weekend' ? WEEKEND_MORNING : PARTS[key];
export const partHours = (day: Weekday, part: Part, hours: Hours = {}): { from: string; to: string } =>
  hours[hourKey(day, part)] ?? usualHours(hourKey(day, part));
export const PART_IDS = Object.keys(PARTS) as Part[];
export const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** A chosen cell of the step-2 grid, e.g. "1-evening" for Monday evening. */
export type Slot = `${Weekday}-${Part}`;
export const slotOf = (day: Weekday, part: Part): Slot => `${day}-${part}`;

/** "Weekbeat wählt" or a fixed number of sessions per week (the choices of the mockup). */
export const FREQUENCIES = ['auto', 1, 2, 3, 4, 5, 6] as const;
export type Frequency = (typeof FREQUENCIES)[number];
/** Usual length of a session in minutes; without one Weekbeat shares the weekly minimum over the sessions. */
export const LENGTHS = ['auto', 30, 45, 60, 90] as const;
export type Length = (typeof LENGTHS)[number];
/** "Weekbeat wählt" stops here, so other free days stay for moving things (owner decision 26.12.2026, #220). */
const AUTO_MOST = 3;
/** ... and starts here, also with one free day (owner decision 30.12.2026); "1×" is there for whom one is enough. */
const AUTO_LEAST = 2;

/**
 * How playful the app is; both parts can be changed under "Ich". The first two bring no tone of their own: without one,
 * jokes are off in the plain mode and light otherwise (`humourOf`), also when the person switches later.
 */
export const MOOD_IDS = ['plain', 'play', 'cheeky'] as const;
export type Mood = (typeof MOOD_IDS)[number];
const MOODS: Record<Mood, { game: boolean; humour?: Humour }> = {
  plain: { game: false },
  play: { game: true },
  cheeky: { game: true, humour: 'cheeky' },
};

export interface SetupChoices {
  lang: Lang;
  /** Somebody who joins the household (#288); the first person is not asked for a name. */
  name?: string;
  /** "Was willst du?" (#288); without an answer the goal stays open. */
  aim?: AimDraft;
  tiles: TileId[];
  /** Activities picked from the catalogue besides the tiles. */
  sports?: Id[];
  /** What has the same day and time every week (#230). */
  fixedDates?: FixedDate[];
  slots: Slot[];
  /** Other hours than the usual ones of a column. */
  hours?: Hours;
  length?: Length;
  /** Days the Freeletics Coach is set to. */
  coachDays?: Weekday[];
  frequency: Frequency;
  /** The midday slots from Monday to Friday are a break at work. */
  workBreak?: boolean;
  /** Weekbeat proposes every week by itself; the person still confirms each proposal. */
  autoPlan?: boolean;
  /** Trains regularly already: the planner then mixes in something brisk where its rules allow it. */
  regular?: boolean;
  mood?: Mood;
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

/** One place for every other sport that needs one. */
const OTHER_PLACE = { de: 'Studio oder Halle', en: 'Studio or hall' } as const;

export function starterPlaces(tiles: readonly TileId[], lang: Lang, sports: readonly Id[] = []): (NewPlace & Place)[] {
  const known: (NewPlace & Place)[] = (Object.keys(STARTER_PLACES) as (keyof typeof STARTER_PLACES)[])
    .filter((id) => tiles.includes(id))
    .map((id) => ({
      id: `${DRAFT_ID}-${id}`,
      name: STARTER_PLACES[id].name[lang],
      kind: 'own',
      membershipIds: [],
      categories: [STARTER_PLACES[id].category as string],
      equipment: [],
    }));
  const covered = known.flatMap((p) => p.categories);
  const others = activityCatalogue
    .filter((a) => sports.includes(a.id) && proposed(a) && a.setting === 'indoor' && !covered.includes(a.category))
    .map((a) => a.category);
  if (others.length === 0) return known;
  return [
    ...known,
    {
      id: `${DRAFT_ID}-other`,
      name: OTHER_PLACE[lang],
      kind: 'own',
      membershipIds: [],
      categories: [...new Set<string>(others)].sort(),
      equipment: [],
    },
  ];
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

/**
 * Activity ids for the picked tiles and other sports. With nothing Weekbeat could propose the home tile's come along,
 * unless the Coach plan already fills the week.
 */
export function hobbiesOf(
  tiles: readonly TileId[],
  coachDays: readonly Weekday[] = [],
  sports: readonly Id[] = [],
): Id[] {
  const ids: Id[] = [...TILES.filter((t) => tiles.includes(t.id)).flatMap((t) => [...t.activities]), ...sports];
  const own = new Set(activityCatalogue.filter((a) => !proposed(a)).map((a) => a.id));
  const fallback = TILES.find((t) => t.id === HOME_TILE)!.activities;
  const enough = ids.some((id) => !own.has(id)) || coachDays.length > 0;
  return [...new Set(enough ? ids : [...ids, ...fallback])].sort();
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

export function windowsOf(slots: readonly Slot[], workBreak = false, hours: Hours = {}): TimeWindow[] {
  return normalizeWindows(
    slots.map((s) => {
      const [day, part] = s.split('-') as [string, Part];
      const atWork = workBreak && part === 'noon' && Number(day) <= 5;
      const weekday = Number(day) as Weekday;
      return {
        day: weekday,
        ...(atWork ? { ...(hours.noon ?? WORK_BREAK), workBreak: true as const } : partHours(weekday, part, hours)),
      };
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
 * "Weekbeat wählt" takes one session per free day, 2 or 3 in all, and
 * at least the person's fixed dates.
 */
export function goalOf(
  frequency: Frequency,
  slots: readonly Slot[],
  rules: readonly KnowledgeRule[],
  fixed: readonly FixedDate[] = [],
): { sessions: number; sessionMin: number } {
  const sessions =
    frequency === 'auto'
      ? Math.min(Math.max(daysOf(slots, fixed), AUTO_LEAST), Math.max(AUTO_MOST, fixed.length))
      : frequency;
  return { sessions, sessionMin: Math.round(weeklyTarget(rules).moderateMinutes!.min / sharedOver(sessions, rules)) };
}

/** Over how many sessions the weekly minutes are split: one session alone never has to be as long as the whole week. */
const sharedOver = (sessions: number, rules: readonly KnowledgeRule[]): number =>
  Math.max(sessions, weeklyTarget(rules).strengthDaysMin ?? 1);

/** On how many days the person could, fixed dates included; with one session a day, the most a week can hold. */
export const daysOf = (slots: readonly Slot[], fixed: readonly FixedDate[] = []): number =>
  new Set([...slots.map((s) => s[0]), ...fixed.map((f) => String(f.day))]).size;

/** The goal of the setup: "Weekbeat wählt" makes room for every Coach day, and takes only those if that is all. */
export function setupGoal(c: SetupChoices, rules: readonly KnowledgeRule[]): { sessions: number; sessionMin: number } {
  const days = coachDaysOf(c);
  const goal = goalOf(c.frequency, c.slots, rules, c.fixedDates);
  // Who is new to exercise starts small (#288), as the planner does.
  const start = c.regular ? undefined : startRule(rules);
  const length = (sessions: number) =>
    lengthOf(c) ??
    (start
      ? Math.max(SHORT_VARIANT_MIN, Math.round(start.weeklyMinutes / sharedOver(sessions, rules)))
      : Math.round(weeklyTarget(rules).moderateMinutes!.min / sharedOver(sessions, rules)));
  if (c.frequency !== 'auto' || days.length === 0) return { ...goal, sessionMin: length(goal.sessions) };
  const onlyCoach = hobbiesOf(c.tiles, days, c.sports).length === 0;
  const sessions = onlyCoach ? days.length : Math.max(goal.sessions, days.length);
  return { sessions, sessionMin: length(sessions) };
}

const lengthOf = (c: SetupChoices): number | undefined => (typeof c.length === 'number' ? c.length : undefined);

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
      (d === today &&
        c.slots.some((s) => s.startsWith(`${d}-`) && partHours(d, s.slice(2) as Part, c.hours).from >= time)),
  );
  return ahead.length > 0 ? [{ ...p, id: DRAFT_COACH_ID, daysPerWeek: ahead.length, weekdays: ahead }] : [];
}

/** The person as the planner sees them during setup (nothing stored yet). */
export function draftProfile(c: SetupChoices, rules: readonly KnowledgeRule[]): Profile {
  // Without a length the planner's auto length shares the WHO minimum over the sessions (issue #64).
  const { sessions } = setupGoal(c, rules);
  const length = lengthOf(c);
  const mood = MOODS[c.mood ?? 'play'];
  const sport = sportOf(c.aim);
  return {
    id: DRAFT_ID,
    householdId: DRAFT_ID,
    name: c.name ?? UNNAMED[c.lang],
    lang: c.lang,
    level: c.regular ? 'intermediate' : 'beginner',
    goals: [{ kind: 'sessions', target: sessions }],
    hobbies: hobbiesOf(c.tiles, coachDaysOf(c), c.sports),
    ...(length === undefined ? {} : { preferredSessionMin: length }),
    ...(c.fixedDates?.length ? { fixedDates: c.fixedDates } : {}),
    // Everyone starts simple (owner decision 26.12.2026, #220); the rest is under "Ich" when they want it.
    style: 'simple',
    limitations: [],
    game: { enabled: mood.game },
    ...(mood.humour ? { humour: mood.humour } : {}),
    autoPlan: c.autoPlan ?? false,
    // The goal in front shapes the first week already (#288, #320).
    ...(c.aim && ['sport', 'day', 'skill', 'fitter'].includes(c.aim.kind)
      ? { aim: { id: DRAFT_ID, kind: c.aim.kind, since: '', ...(sport ? { activityTypeId: sport } : {}) } }
      : {}),
  };
}

/** The sport the goal is about joins the picked ones: its tile, or one from the catalogue. */
export function withAimSport(
  aim: AimDraft | undefined,
  tiles: readonly TileId[],
  sports: readonly Id[],
): { tiles: TileId[]; sports: Id[] } {
  const id = sportOf(aim);
  const same = { tiles: [...tiles], sports: [...sports] };
  if (!id) return same;
  const tile = TILES.find((t) => (t.activities as readonly string[]).includes(id))?.id;
  if (tile) return tiles.includes(tile) ? same : { ...same, tiles: [...tiles, tile] };
  return sports.includes(id) ? same : { ...same, sports: [...sports, id] };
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
    availability: [{ id: DRAFT_ID, profileId: DRAFT_ID, windows: windowsOf(c.slots, c.workBreak, c.hours), busy: [] }],
    places: starterPlaces(c.tiles, c.lang, c.sports),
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

/** Where a part of the day begins when somebody sets their own hours; from three it is no longer midday. */
const EVENING_FROM = '15:00';
/** One of the person's fixed dates: it stays where it is. */
export const isFixed = (s: Pick<PlannedSession, 'id'>): boolean => s.id.startsWith('fixed:');
/** The part of the day a session or window starts in. */
export const partOf = (time: string): Part =>
  time >= EVENING_FROM ? 'evening' : time >= PARTS.noon.from ? 'noon' : 'morning';

const HOUR_STARTS: Record<HourKey, [string, string]> = {
  morning: ['04:00', '10:30'],
  weekend: ['04:00', '11:00'],
  noon: [PARTS.noon.from, '14:30'],
  evening: [EVENING_FROM, '22:00'],
};
const LAST_END = '23:30';
const halfHours = (from: string, to: string): string[] =>
  Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`).filter(
    (x) => from <= x && x <= to,
  );
/** Times to pick a start from, so a morning stays a morning; and for an end, at least half an hour later. */
export const startsOf = (key: HourKey): string[] => halfHours(...HOUR_STARTS[key]);
export const endsAfter = (from: string): string[] => halfHours(from, LAST_END).slice(1);
/** Which hours the picked slots use. */
export const hoursInUse = (slots: readonly Slot[]): HourKey[] =>
  HOURS.filter((k) => slots.some((s) => hourKey(Number(s[0]) as Weekday, s.slice(2) as Part) === k));

const isoDay = (input: PlanInput, day: Weekday): IsoDate => addDays(input.weekStart, day - 1);
const dayOf = (s: PlannedSession): Weekday => isoWeekday(new Date(`${s.start}:00`));

/** Which parts of the day a window covers. A weekend morning and midday are one window with two parts. */
export function partsOfWindow(w: Pick<TimeWindow, 'day' | 'from' | 'to'>): Part[] {
  const whole = PART_IDS.filter((p) => w.from <= partHours(w.day, p).from && partHours(w.day, p).to <= w.to);
  return whole.length > 0 ? whole : [partOf(w.from)];
}

/** The piece of the person's window that a slot stands for; a weekend morning and midday are one window with two. */
export function pieceOf(w: TimeWindow, part: Part): TimeWindow {
  const parts = partsOfWindow(w);
  const usual = partHours(w.day, part);
  return {
    ...w,
    from: part === parts[0] ? w.from : usual.from,
    to: part === parts.at(-1) ? w.to : usual.to,
  };
}

/** The person's times of this week that are not over yet. */
export function openSlots(input: PlanInput): Slot[] {
  return (input.availability[0]?.windows ?? []).flatMap((w) =>
    partsOfWindow(w)
      .filter((p) => !input.notBefore || `${isoDay(input, w.day)}T${pieceOf(w, p).to}` > input.notBefore)
      .map((p) => slotOf(w.day, p)),
  );
}

/** What the planner would do with `activityTypeId` (or the Coach day) at `slot`, next to the `others`. */
function planAt(
  input: PlanInput,
  others: readonly PlannedSession[],
  slot: Slot,
  what: { activityTypeId: Id; programmeId?: Id; durationMin?: number },
): PlannedSession | undefined {
  const day = Number(slot[0]) as Weekday;
  const own = what.programmeId !== undefined;
  const coached = others.filter((s) => s.programmeId).length;
  const plan = planWeek({
    ...input,
    profiles: input.profiles.map((p) => ({
      ...p,
      // Already among the others.
      fixedDates: undefined,
      hobbies: own ? [] : [what.activityTypeId],
      // Room for this one, whatever the goal.
      goals: [{ kind: 'sessions', target: Math.max(others.length + 1, p.goals[0]!.target) }],
      ...(what.durationMin ? { preferredSessionMin: what.durationMin } : {}),
    })),
    availability: input.availability.map((a) => ({
      ...a,
      windows: a.windows
        .filter((w) => w.day === day && partsOfWindow(w).includes(slot.slice(2) as Part))
        .map((w) => pieceOf(w, slot.slice(2) as Part)),
    })),
    programmes: own ? input.programmes.map((p) => ({ ...p, daysPerWeek: coached + 1, weekdays: [day] })) : [],
    anchors: [...others],
  });
  return plan.proposals
    .map((p) => p.session)
    .find((s) => (own ? s.programmeId === what.programmeId : s.activityTypeId === what.activityTypeId));
}

/** Where session `index` could go instead: the person's other times on days without a session, as the planner sees it. */
export function moveOptions(
  input: PlanInput,
  sessions: readonly PlannedSession[],
  index: number,
): { slot: Slot; session: PlannedSession }[] {
  const target = sessions[index];
  if (!target || isFixed(target)) return [];
  const others = sessions.filter((_, i) => i !== index);
  const taken = new Set(others.map(dayOf));
  const here = slotOf(dayOf(target), partOf(target.start.slice(11)));
  return openSlots(input).flatMap((slot) => {
    if (slot === here || taken.has(Number(slot[0]) as Weekday)) return [];
    const session = planAt(input, others, slot, target);
    return session ? [{ slot, session }] : [];
  });
}

/** `sessions` with number `index` replaced, in order. */
export const withSession = (
  sessions: readonly PlannedSession[],
  index: number,
  session: PlannedSession,
): PlannedSession[] => [...sessions.filter((_, i) => i !== index), session].sort(byStart);

/**
 * Another sport at the same time: the next of the person's sports that fits there, then a session at home, round and
 * round. A Coach day stays one, it is set in the Coach.
 */
export function otherSport(
  input: PlanInput,
  sessions: readonly PlannedSession[],
  index: number,
): PlannedSession | undefined {
  const target = sessions[index];
  if (!target || target.programmeId || isFixed(target)) return undefined;
  const others = sessions.filter((_, i) => i !== index);
  const slot = slotOf(dayOf(target), partOf(target.start.slice(11)));
  const sports = [...new Set([...input.profiles[0]!.hobbies, ...TILES.find((t) => t.id === HOME_TILE)!.activities])];
  const at = sports.indexOf(target.activityTypeId);
  for (const activityTypeId of [...sports.slice(at + 1), ...sports.slice(0, Math.max(at, 0))]) {
    const session = planAt(input, others, slot, { activityTypeId });
    if (session) return session;
  }
  return undefined;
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
    if (strengthens(a, rules)) strength.add(s.start.slice(0, 10));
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
    [
      ...[db.households, db.profiles, db.availability, db.plannedSessions, db.places, db.memberships, db.programmes],
      ...[db.journeyRuns, db.pathEnrollments],
    ],
    async () => {
      // Nobody is asked for a name yet (#220); a second person brings the question.
      const person = { name: draft.name, lang: draft.lang, level: draft.level, goal: draft.goals[0]! };
      const profile = c.name ? await addProfile(db, person) : (await createHousehold(db, draft.name, person)).profile;
      await setWindows(db, profile.id, windowsOf(c.slots, c.workBreak, c.hours));
      await savePreferences(db, profile.id, {
        hobbies: draft.hobbies,
        sessionMin: draft.preferredSessionMin,
        autoPlan: draft.autoPlan ?? false,
      });
      await setGameEnabled(db, profile.id, draft.game.enabled);
      if (draft.humour) await setHumour(db, profile.id, draft.humour);
      if (c.fixedDates?.length) await setFixedDates(db, profile.id, c.fixedDates);
      const placeIds = new Map<Id, Id>();
      const shared = await db.places.toArray();
      for (const { id, ...place } of starterPlaces(c.tiles, c.lang, c.sports)) {
        // The household has one already: both use it.
        const same = shared.find((p) => place.categories.every((k) => p.categories.includes(k)));
        placeIds.set(id, (same ?? (await addPlace(db, place))).id);
      }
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
      await saveAim(db, profile.id, c.aim ?? { kind: 'open' }, health.today);
      return profile.id;
    },
  );
}

/** What the questions need to know about a person who answers them again (#288). */
export interface Answered {
  profile: Profile;
  windows: readonly TimeWindow[];
  places: readonly Pick<Place, 'categories'>[];
  /** Whether a Freeletics plan is stored: its days are changed on its own page. */
  coached: boolean;
}

const slotsOfWindow = (w: TimeWindow): Slot[] => partsOfWindow(w).map((p) => slotOf(w.day, p));

/** Hours of the person's own, where all windows of a kind agree on them. */
function hoursOf(windows: readonly TimeWindow[]): Hours {
  const found = new Map<HourKey, Set<string>>();
  for (const w of windows)
    for (const p of partsOfWindow(w)) {
      const { from, to } = pieceOf(w, p);
      const key = hourKey(w.day, p);
      if (!w.workBreak) found.set(key, (found.get(key) ?? new Set()).add(`${from}-${to}`));
    }
  return Object.fromEntries(
    [...found].flatMap(([key, times]) => {
      const [from, to] = [...times][0]!.split('-') as [string, string];
      const usual = usualHours(key);
      const fits = startsOf(key).includes(from) && endsAfter(from).includes(to);
      return times.size > 1 || !fits || (from === usual.from && to === usual.to) ? [] : [[key, { from, to }]];
    }),
  );
}

/** Whether the weekly goal is one the setup can ask for: so many sessions, of any kind. */
export const simpleGoal = (goals: readonly WeeklyGoal[]): boolean =>
  !isMix(goals) && goals[0]?.kind === 'sessions' && (FREQUENCIES as readonly unknown[]).includes(goals[0].target);

/** The person's answers as they are today, to start from. What the questions can't show is left out and stays. */
export function choicesOf({ profile, windows, coached }: Answered): SetupChoices {
  const tiles = TILES.filter(
    (x) => x.activities.length > 0 && x.activities.every((a) => profile.hobbies.includes(a)),
  ).map((x) => x.id);
  const slots = [...new Set(windows.flatMap(slotsOfWindow))];
  const goal = profile.goals[0];
  const length = profile.preferredSessionMin;
  return {
    lang: profile.lang,
    tiles: coached ? [...tiles, 'freeletics'] : tiles,
    sports: MORE_SPORTS.filter((a) => profile.hobbies.includes(a.id)).map((a) => a.id),
    fixedDates: profile.fixedDates ?? [],
    slots,
    hours: hoursOf(windows),
    length: LENGTHS.find((l) => l === length) ?? 'auto',
    frequency: goal && simpleGoal(profile.goals) ? (goal.target as Frequency) : 'auto',
    workBreak: windows.some((w) => w.workBreak),
    autoPlan: profile.autoPlan ?? false,
    regular: profile.level !== 'beginner',
    mood: !profile.game.enabled ? 'plain' : profile.humour === 'cheeky' ? 'cheeky' : 'play',
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The windows after the change: a time the person did not touch keeps its own hours, to the minute. */
export function changedWindows(
  windows: readonly TimeWindow[],
  before: SetupChoices,
  after: SetupChoices,
): TimeWindow[] | undefined {
  const touched = (s: Slot) => {
    const [day, part] = [Number(s[0]) as Weekday, s.slice(2) as Part];
    const key = hourKey(day, part);
    return (
      !same(before.hours?.[key], after.hours?.[key]) ||
      (part === 'noon' && day <= 5 && !!before.workBreak !== !!after.workBreak)
    );
  };
  const kept = after.slots.filter((s) => before.slots.includes(s) && !touched(s));
  if (kept.length === before.slots.length && kept.length === after.slots.length) return undefined;
  const added = after.slots.filter((s) => !kept.includes(s));
  return normalizeWindows([
    ...windows.flatMap((w) => {
      const own = slotsOfWindow(w);
      if (own.every((s) => kept.includes(s))) return [w];
      return own.filter((s) => kept.includes(s)).map((s) => pieceOf(w, s.slice(2) as Part));
    }),
    ...windowsOf(added, after.workBreak, after.hours),
  ]);
}

/**
 * Stores what changed in the answers, and only that (#288): nothing is deleted, no session moves, and what the questions
 * don't ask about stays as it is.
 */
export async function updateSetup(
  db: WeekbeatDB,
  known: Answered,
  before: SetupChoices,
  after: SetupChoices,
  rules: readonly KnowledgeRule[],
  today: IsoDate,
): Promise<void> {
  const { id } = known.profile;
  await db.transaction(
    'rw',
    [
      ...[db.households, db.profiles, db.availability, db.places, db.memberships, db.programmes],
      ...[db.journeyRuns, db.pathEnrollments],
    ],
    async () => {
      const profile = (await db.profiles.get(id))!;
      const windows = changedWindows(known.windows, before, after);
      if (windows) await setWindows(db, id, windows);
      const [had, has] = [before, after].map((c) => new Set(hobbiesOf(c.tiles, [], c.sports))) as [Set<Id>, Set<Id>];
      const liked = [
        ...profile.hobbies.filter((h) => !had.has(h) || has.has(h)),
        ...[...has].filter((h) => !had.has(h)),
      ];
      const resized = before.length !== after.length;
      const sessionMin = resized ? lengthOf(after) : profile.preferredSessionMin;
      if (resized || !same([...had].sort(), [...has].sort()) || before.autoPlan !== after.autoPlan)
        await savePreferences(db, id, { hobbies: liked, sessionMin, autoPlan: after.autoPlan ?? false });
      const often = simpleGoal(profile.goals) && before.frequency !== after.frequency;
      const level = before.regular !== after.regular;
      if (often || level)
        await updateProfile(
          db,
          id,
          {
            name: profile.name,
            lang: profile.lang,
            level: level ? (after.regular ? 'intermediate' : 'beginner') : profile.level,
            goal: often ? { kind: 'sessions', target: setupGoal(after, rules).sessions } : profile.goals[0]!,
            ...(sessionMin === undefined ? {} : { sessionMin }),
          },
          today,
        );
      if (before.mood !== after.mood) {
        const mood = MOODS[after.mood ?? 'play'];
        await setGameEnabled(db, id, mood.game);
        if (mood.humour) await setHumour(db, id, mood.humour);
        else if (profile.humour === 'cheeky' && mood.game) await setHumour(db, id, 'light');
      }
      if (!same(before.fixedDates, after.fixedDates)) await setFixedDates(db, id, after.fixedDates ?? []);
      // A new sport that needs a place gets one to start with, unless there is one already.
      const covered = new Set(known.places.flatMap((p) => p.categories));
      const old = new Set(starterPlaces(before.tiles, after.lang, before.sports).map((p) => p.id));
      for (const { id: draft, ...place } of starterPlaces(after.tiles, after.lang, after.sports))
        if (!old.has(draft) && place.categories.some((c) => !covered.has(c))) await addPlace(db, place);
      const coach = known.coached ? undefined : setupCoach(after, id, rules);
      if (coach) await saveProgramme(db, coach);
      if (after.aim) await saveAim(db, id, after.aim, today);
    },
  );
}
