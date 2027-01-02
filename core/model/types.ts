/**
 * Weekbeat data model, v0.1 (concept doc → "Data model").
 * Pure types: no storage, no UI. Every record carries a string id (crypto.randomUUID()).
 * Dates are ISO 8601 strings in local time (YYYY-MM-DD or YYYY-MM-DDTHH:mm), durations in minutes.
 */

export type Id = string;
export type IsoDate = string;
export type IsoDateTime = string;
export type Lang = 'de' | 'en';

/** Text shown to people: German first, English second. */
export interface I18nText {
  de: string;
  en: string;
}

export type GameMode = 'off' | 'solo' | 'cooperative' | 'competitive';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Intensity = 'sedentary' | 'light' | 'moderate' | 'vigorous';
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // ISO: 1 = Monday

export interface Household {
  id: Id;
  name: string;
  memberIds: Id[];
  sharedGoals: WeeklyGoal[];
  gameMode: GameMode;
  /** What the household has at home for workouts, from `HOME_GEAR`; without it Weekbeat assumes none. */
  gear?: Equipment[];
}

export interface WeeklyGoal {
  /** `distance` counts kilometres (#210). */
  kind: 'sessions' | 'minutes' | 'distance';
  target: number;
  /** Optional filter, e.g. only strength sessions count. */
  categories?: string[];
  /** Optional filter to certain activities (e.g. hiking only); with `categories` too, either one is enough. */
  activityTypeIds?: Id[];
  /** The goal the week is built around when a person has several (#210); at most one. */
  lead?: true;
  /** Kilometre goals: the person's usual round, asked for until their own logs show it. */
  usual?: { distanceKm: number; durationMin: number };
}

export const PLAN_STYLES = ['simple', 'adventure', 'personal'] as const;
/** One thing only, a story around the week, or several activities with a goal each. */
export type PlanStyle = (typeof PLAN_STYLES)[number];

export interface GoalChange {
  /** Monday of the week in which the goals changed. */
  week: IsoDate;
  /** The goals up to then. */
  before: WeeklyGoal[];
}

export interface HobbyChange {
  /** Monday of the week in which the hobbies changed. */
  week: IsoDate;
  /** The hobbies up to then. */
  before: Id[];
}

export interface Profile {
  id: Id;
  householdId: Id;
  name: string;
  lang: Lang;
  level: Level;
  goals: WeeklyGoal[];
  /** Earlier goals, oldest first (#190): past weeks keep the goal they had. See `core/model/goals.ts`. */
  goalHistory?: GoalChange[];
  /**
   * The other goals (#210), kept while they do not count: the band while one goal counts for the whole week, and the
   * other way round. Changing the style swaps the two, so nothing is lost.
   */
  parkedGoals?: WeeklyGoal[];
  /** ActivityType ids the person already does (MTB, Freeletics, …). */
  hobbies: Id[];
  /** Earlier hobbies, oldest first (#373): past weeks keep those they had. See `core/model/hobbies.ts`. */
  hobbyHistory?: HobbyChange[];
  /**
   * How much of an activity the person wants right now (#134); an activity without an entry is "normal". `off` rests
   * it: the planner suggests none of it until the person changes that.
   */
  activityMix?: ActivityMix[];
  /** Rides with lights: the planner may suggest outdoor rides after dark (otherwise only in daylight). */
  ridesInDark?: boolean;
  /** How much of Weekbeat the person wants to see (#210); not set until they choose. It sets defaults, nothing more. */
  style?: PlanStyle;
  /** Stories the person follows (#218), oldest first; the last one is current. */
  adventures?: AdventureRun[];
  /** What the person does at the same day and time every week, e.g. team training or a booked course (#230). */
  fixedDates?: FixedDate[];
  /** A distance on a day of the person's choice that the weeks lead up to (#230). */
  bigGoal?: BigGoal;
  /** Goals that only add up what was done, for a year or a number of repetitions (#230); the planner never reads them. */
  collectGoals?: CollectGoal[];
  /** The goal in front (#288); without one the weeks simply go by the weekly goal. See `core/model/aims.ts`. */
  aim?: Aim;
  /** Goals that wait until the person puts one in front again. */
  waitingAims?: Aim[];
  /** Goals that are over, oldest first, with the day they ended. */
  pastAims?: PastAim[];
  /** What the person does anyway (#288). Never planned, never counted by itself. */
  regulars?: RegularActivity[];
  /** Weeks that are different from the usual ones (#230), oldest first; past ones stay, the game reads them. */
  otherWeeks?: OtherWeek[];
  /** Free text the person enters; the planner only reads structured limitations. */
  limitations: { tag: string; note?: string }[];
  /** weeklyMaxSessions comes from the knowledge base (load rules), never a hard-coded number. */
  game: { enabled: boolean; weeklyMaxSessions?: number };
  /** Usual session length in minutes, set by the person; the planner uses it where no programme sets one. */
  preferredSessionMin?: number;
  /** Rest between sets in seconds the clock of a guided workout counts to (#230); without one it only counts up. */
  restSec?: number;
  /**
   * Propose the week by itself (on Sunday, or when a new week has no plan yet). Set in the optional interview;
   * the person still confirms every proposal.
   */
  autoPlan?: boolean;
  /** Pause mode (illness, holidays, injury) freezes goals and streaks. */
  pausedUntil?: IsoDate;
  /**
   * Pause periods so far (inclusive dates). The game skips paused weeks, so past pauses must stay recorded;
   * the pause UI (issue #4) adds one whenever it sets `pausedUntil`.
   */
  pauses?: { from: IsoDate; to: IsoDate }[];
  /**
   * Sick mode (#388): the day the person said they are sick, only while it lasts. The plan, goals and streaks rest
   * until they feel well; then this goes and a pause without a reason stays in `pauses`.
   */
  sickSince?: IsoDate;
  /**
   * Result of the health self-check (issue #4). Only the outcome is stored, never the answers. While `flagged`
   * and not `clearedOn`, the plan rests and the game treats the days from `checkedOn` as paused.
   */
  health?: HealthCheck;
  /** How the person's journey song sounds (#139); without one the app picks the first of `GENRES`. */
  genre?: Genre;
  /** How much the app jokes with the person (#138); without one it is `light`. */
  humour?: Humour;
  /** Whether fans talk and can be collected (#395); without it they are there, `false` turns them off. */
  audience?: boolean;
  /** How the app looks for the person; without one it is `DEFAULT_LOOK`. */
  look?: Look;
  /** What the person said to patterns in their weeks (#138). The patterns themselves are derived, never stored. */
  patternAnswers?: PatternAnswer[];
  /** Directions the person chose for the next weeks (#138), oldest first; past ones stay, the game reads them. */
  remixes?: Remix[];
  /** Planned rest days (YYYY-MM-DD): the planner keeps them free; the game gives a recovery bonus. */
  restDays?: IsoDate[];
}

/** A big goal (#230): `distanceKm` in one go on `date`. See `core/model/bigGoal.ts`. */
export interface BigGoal {
  /** What the person calls it; without it the app says activity and kilometres. */
  name?: string;
  activityTypeId: Id;
  distanceKm: number;
  date: IsoDate;
  /** The person's longest outing when they set the goal: where the way starts, and their pace until logs show it. */
  from: { distanceKm: number; durationMin: number };
  /** The day `from` was entered: it counts only as long as the `long-session` rule looks back (#258). */
  since: IsoDate;
}

export const YEAR_UNITS = ['km', 'days', 'sessions'] as const;
export type YearUnit = (typeof YEAR_UNITS)[number];

/** So much in a calendar year (#230): kilometres, active days or sessions. See `core/collect`. */
export interface YearGoal {
  id: Id;
  kind: 'year';
  year: number;
  unit: YearUnit;
  target: number;
  /** Optional filters as in `WeeklyGoal`; without one, every session counts. */
  categories?: string[];
  activityTypeIds?: Id[];
}

/** So many repetitions of an exercise and its variants (#230), from `since` on, for as long as it takes. */
export interface NumberGoal {
  id: Id;
  kind: 'number';
  exerciseId: Id;
  target: number;
  since: IsoDate;
}

/** So many kilometres, active days or sessions from `since` on (#288), e.g. for a bet; it ends when it is reached. */
export interface TotalGoal extends Omit<YearGoal, 'kind' | 'year'> {
  kind: 'total';
  since: IsoDate;
}

export type CollectGoal = YearGoal | NumberGoal | TotalGoal;

/**
 * What a person wants (#288): fitter all round, better at a sport, a day that matters, a skill, a number, just their
 * week, or not sure yet.
 */
export const AIM_KINDS = ['fitter', 'sport', 'day', 'skill', 'number', 'week', 'open'] as const;
export type AimKind = (typeof AIM_KINDS)[number];

export const SONG_KINDS = ['total', 'once', 'weeks', 'step', 'own'] as const;
export type SongKind = (typeof SONG_KINDS)[number];
export const SONG_UNITS = [...YEAR_UNITS, 'reps'] as const;
export type SongUnit = (typeof SONG_UNITS)[number];

/**
 * A small goal under the goal in front (#347), a song of its set list. It keeps its own amount, so changing the goal
 * never undoes a song that is finished. What is done is counted from the logs since the goal was set, never stored,
 * except for a goal in the person's own words, which they tick off.
 */
export interface AimSong {
  id: Id;
  /**
   * `total`: so much altogether; `once`: so many kilometres in one go; `weeks`: so many weeks with `per` sessions, not
   * necessarily in a row; `step`: a step of the skill; `own`: `text`.
   */
  kind: SongKind;
  target?: number;
  /** `total`: of what. */
  unit?: SongUnit;
  /** `total` in `reps`: which exercise. */
  exerciseId?: Id;
  /** The sport it is about; without one every session counts. */
  activityTypeId?: Id;
  /** `weeks`: sessions each of them has. */
  per?: number;
  /** `weeks`: at least one session for endurance and one for strength instead. */
  both?: true;
  stepId?: Id;
  text?: string;
  /** `own`: the day it was ticked off. */
  doneOn?: IsoDate;
  /** The person chose it or its amount: a new suggestion leaves it alone. */
  mine?: true;
}

/** A goal in the person's own terms. It says what leads; it plans nothing and raises nothing by itself. */
export interface Aim {
  id: Id;
  kind: AimKind;
  /** Day it was set. */
  since: IsoDate;
  /** What the person calls it. */
  name?: string;
  /** "until …"; without one there is no day yet. */
  until?: IsoDate;
  /** "with …", as the person typed it. */
  with?: string;
  /** Day the person wants to look at it again. */
  lookAgainOn?: IsoDate;
  /** Day they last looked whether it still fits (#372). */
  lookedOn?: IsoDate;
  /** How it went, once its day was over: their own answer, which moves nothing. */
  went?: AimWent;
  /** `sport`: the sport to get better at; `day`: what happens on it. */
  activityTypeId?: Id;
  /** `skill`: the journey. */
  journeyId?: Id;
  /** `number`: which of `collectGoals`. */
  collectId?: Id;
  /** Small goals on the way to it (#347), in the order they are played. */
  songs?: AimSong[];
  /** `day`, only while it waits: its distance. The one in front stands in `Profile.bigGoal`, which steers the weeks. */
  bigGoal?: BigGoal;
}

export const AIM_WENT = ['yes', 'partly', 'no'] as const;
export type AimWent = (typeof AIM_WENT)[number];

export interface PastAim extends Aim {
  endedOn: IsoDate;
  /** `number`: what it counted, once the number itself is gone from `collectGoals` (#322). */
  collectGoal?: CollectGoal;
}

/** Something a person does anyway, e.g. walking the dog (#288). */
export interface RegularActivity {
  id: Id;
  activityTypeId: Id;
  days: Weekday[];
  durationMin: number;
}

/**
 * What a session is for (#230): on the way to a big goal `long` grows and `easy` and `brisk` are the others; several
 * rides in a week get the same kinds.
 */
export const EFFORTS = ['long', 'easy', 'brisk'] as const;
export type Effort = (typeof EFFORTS)[number];

/**
 * How the app looks for a person: three themes, each in its own colours. Every theme has a `dark` and a `contrast`
 * colour, so the app can follow what the device asks for.
 */
export const LOOKS = {
  drum: ['blue', 'red', 'silver', 'dark', 'contrast'],
  poster: ['yellow', 'orange', 'mint', 'dark', 'contrast'],
  mixtape: ['pink', 'sky', 'apricot', 'dark', 'contrast'],
} as const;
export type Theme = keyof typeof LOOKS;

/** A theme in one of its colours. */
export interface Look {
  theme: Theme;
  colour: string;
  /** Keeps the colour when the device asks for dark mode or more contrast. */
  fixed?: true;
}

/** One date a week the plan starts from; the planner proposes it as it is and plans the rest around it. */
export interface FixedDate {
  id: Id;
  activityTypeId: Id;
  day: Weekday;
  /** Local start, HH:mm. */
  time: string;
  durationMin: number;
  /** Who is there every time, as the person typed it. */
  with?: string;
}

/** One week with other times, days away or less to do; everything not named here is as usual. */
export interface OtherWeek {
  /** Its Monday. */
  week: IsoDate;
  /** Half the goals, as in a quieter week; `some` is three quarters, on the way back from a break. */
  lighter?: true | 'some';
  days: OtherDay[];
}

export interface OtherDay {
  day: Weekday;
  /** Away from home and the usual places: only what needs neither. */
  away?: true;
  /** The times on this day instead of the usual ones; none means no time. */
  windows: TimeWindow[];
}

export const GENRES = ['hiphop', 'lofi', 'house', 'funk', 'synthwave', 'acoustic', 'ambient'] as const;
export type Genre = (typeof GENRES)[number];

export const HUMOURS = ['off', 'light', 'cheeky'] as const;
export type Humour = (typeof HUMOURS)[number];

export interface PatternAnswer {
  /** Id of the pattern (`core/model/patterns.ts`). */
  id: string;
  /** `use`: the planner follows it; `no`: it isn't true and doesn't come back. */
  answer: 'use' | 'no';
}

export const REMIX_DIRECTIONS = ['keep', 'new', 'quieter', 'louder'] as const;
export type RemixDirection = (typeof REMIX_DIRECTIONS)[number];

export interface Remix {
  /** Day it was answered; the next question comes some weeks later. */
  on: IsoDate;
  /** `later`: not now. */
  direction: RemixDirection | 'later';
  /** `new`: the activity to try. */
  activityTypeId?: Id;
}

export const MIX_AMOUNTS = ['more', 'less', 'off'] as const;
export type MixAmount = (typeof MIX_AMOUNTS)[number];

export interface ActivityMix {
  activityTypeId: Id;
  amount: MixAmount;
}

/** One time through a story (#218). How far it may go follows from the logs, see `core/game/story.ts`. */
export interface AdventureRun {
  storyId: Id;
  /** Local date and time; sessions from then on move the story on. */
  startedAt: IsoDateTime;
  /** The scene the person is at, counted through the whole story from 0. */
  at: number;
  /** Ids of the choices made. */
  picks: Id[];
  /** Put aside: no card on "Heute" until it is taken up again. */
  resting?: true;
}

export interface HealthCheck {
  /** Day the self-check was answered. */
  checkedOn: IsoDate;
  /** At least one answer was yes: talk to a doctor before training. */
  flagged: boolean;
  /** Day the person confirmed that a doctor said they may train. */
  clearedOn?: IsoDate;
}

/** Sport-type mapping so connectors never need their own vocabulary. */
export interface ActivityMapping {
  /** Health Connect ExerciseSessionRecord constant, e.g. "EXERCISE_TYPE_BIKING". */
  healthConnect?: string;
  /** Apple HealthKit HKWorkoutActivityType case, e.g. "cycling". */
  healthKit?: string;
  /** Garmin FIT SDK profile enum names (camelCase, as in the SDK), e.g. { sport: "cycling", subSport: "mountain" }. */
  fit?: { sport: string; subSport: string };
}

export interface Source {
  title: string;
  url: string;
}

/** Entry of the 2024 Adult Compendium of Physical Activities, quoted verbatim. */
export interface CompendiumEntry {
  code: string;
  met: number;
  description: string;
}

/** Bone-loading impact: low = non-impact (e.g. cycling, swimming). */
export type Impact = 'low' | 'medium' | 'high';

export const ACTIVITY_CATEGORIES = [
  'cycling',
  'endurance',
  'strength',
  'hiit',
  'combat',
  'mobility',
  'dance',
  'swimming',
  'climbing',
  'ball',
  'snow',
  'water',
  'other',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

/**
 * An activity the planner can schedule. Catalogue entries ship in knowledge/activities.json; users may add
 * their own later. Intensity is not stored: it is derived from `met` with the WHO thresholds rule.
 */
export interface ActivityType {
  id: Id;
  name: I18nText;
  category: ActivityCategory;
  /** Metabolic equivalent (catalogue: from the Compendium). */
  met: number;
  compendium?: CompendiumEntry;
  setting: 'indoor' | 'outdoor' | 'both';
  /** Main muscle groups (`MUSCLE_GROUPS`); catalogue: only where `muscleGroupsSource` supports them. */
  muscleGroups?: string[];
  /** Catalogue: the study the muscle groups come from, with its own confidence and review date. */
  muscleGroupsSource?: MuscleGroupsSource;
  /** Bone-loading impact; catalogue values must match an `impact` rule in knowledge/rules.json. */
  impact?: Impact;
  /**
   * How freely the planner may propose it. Absent: whenever it fits a need. `liked`: only when the person likes it.
   * `never`: the person enters it (long tours, snow, team and partner sports); it counts like everything else.
   */
  suggest?: 'liked' | 'never';
  mapping: ActivityMapping;
  /** Open question about a mapping, to settle with real data. */
  mappingNote?: string;
  /** Catalogue entries only: where the values come from and when they were checked. */
  sources?: Source[];
  confidence?: Confidence;
  lastReviewed?: IsoDate;
}

export type Confidence = 'low' | 'medium' | 'high';

/** Where an activity's muscle groups come from (knowledge/SOURCES.md has the mapping). */
export interface MuscleGroupsSource extends Source {
  confidence: Confidence;
  lastReviewed: IsoDate;
}

/**
 * Plain muscle groups shown to people (labels live in app/i18n). Library entries map wger's anatomical muscles
 * onto these (see exercises/README.md); `lowerBack` and `hips` have no wger muscle and are only set by people.
 */
export const MUSCLE_GROUPS = [
  'abs',
  'obliques',
  'lowerBack',
  'upperBack',
  'chest',
  'shoulders',
  'arms',
  'glutes',
  'hips',
  'quads',
  'hamstrings',
  'calves',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EXERCISE_CATEGORIES = ['strength', 'core', 'mobility', 'yoga', 'pilates', 'cardio'] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export const EQUIPMENT = [
  'none',
  'mat',
  'chair',
  'wall',
  'band',
  'kettlebell',
  'dumbbell',
  'pullUpBar',
  'dipBars',
  'bench',
  'swissBall',
  'jumpRope',
  'pool',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

/** Gear a household can say it has at home. The rest is in most homes or changes no workout. */
export const HOME_GEAR = ['band', 'dumbbell', 'kettlebell', 'pullUpBar', 'dipBars'] as const satisfies Equipment[];

/** Licences an exercise text may come under; everything in exercises/ is shared as CC BY-SA 4.0. */
export const EXERCISE_LICENCES = ['CC-BY-SA-4.0', 'CC-BY-SA-3.0', 'CC-BY-4.0', 'CC0-1.0'] as const;
export type ExerciseLicence = (typeof EXERCISE_LICENCES)[number];

/** A library entry adapted from wger. Attribution (authors, licence, link, changes) is shown in the app. */
export interface WgerExerciseSource {
  kind: 'wger';
  /** wger exercise uuid and numeric id (the id builds the link). */
  uuid: string;
  wgerId: number;
  url: string;
  licence: ExerciseLicence;
  /** Authors as wger names them: the exercise's licence author plus the translation authors whose text we used. */
  authors: string[];
  /** How the text differs from the source (CC BY-SA requires indicating changes). */
  changes: 'adapted' | 'verbatim';
  /** Day the entry was read from the wger API. */
  retrieved: IsoDate;
}

/** An entry from an imported exercise pack: licence and attribution are required per entry. */
export interface PackExerciseSource {
  kind: 'pack';
  /** Pack name as the file gives it. */
  pack: string;
  url?: string;
  licence: ExerciseLicence;
  authors: string[];
  changes: 'adapted' | 'verbatim';
  retrieved: IsoDate;
}

/** An exercise a person entered in their own words. It stays on the device and is part of export/import. */
export interface OwnExerciseSource {
  kind: 'own';
  /** Profile that entered it. */
  createdBy?: Id;
  createdAt: IsoDateTime;
}

/** A library entry written by us; what we read before is named, nothing is copied from it. */
export interface WeekbeatExerciseSource {
  kind: 'weekbeat';
  licence: ExerciseLicence;
  basedOn: Source[];
}

export type ExerciseSource = WeekbeatExerciseSource | WgerExerciseSource | PackExerciseSource | OwnExerciseSource;

/**
 * One exercise: what it is and how to do it. No doses (seconds, reps, rounds): those come from sourced rules in
 * knowledge/ or from the person's own test. Library entries ship in exercises/ (CC BY-SA 4.0).
 */
export interface Exercise {
  id: Id;
  name: I18nText;
  /** Short how-to, one step per line. */
  steps: { de: string[]; en: string[] };
  category: ExerciseCategory;
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  equipment: Equipment[];
  /** Held in one position (time, not repetitions); repetition doses never apply to it. */
  hold?: boolean;
  /** "each": do it on both sides; "alternating": switch sides every repetition. */
  sides?: 'each' | 'alternating';
  /** Only where a source states it. */
  level?: Level;
  easierId?: Id;
  harderId?: Id;
  /**
   * A variant of that main exercise (#107): an easier or harder step (with `easierId` / `harderId`) or the same
   * level in another form (e.g. another hand position, no links). Built-in workouts offer the main exercise; the
   * variants are for rotating at the person's level.
   */
  variantOf?: Id;
  /** Library only: a step of a journey (#139); built-in workouts never pick it by themselves. */
  journeyOnly?: true;
  /** Own exercises: the person's note in their own words. */
  note?: string;
  source: ExerciseSource;
  /** Library and pack entries: when the text was last checked against its source. */
  lastReviewed?: IsoDate;
}

/** An external plan with typical sessions, e.g. Freeletics Coach (no API needed). */
export interface Programme {
  id: Id;
  profileId: Id;
  name: string;
  /** Connector id that steers it, e.g. "freeletics-coach". */
  connectorId?: string;
  daysPerWeek: number;
  /** Sessions in the order the programme repeats them; each kind may be limited to the person's chosen places. */
  typicalSessions: ProgrammeSession[];
  /**
   * Weekdays the programme is set to now (e.g. the days chosen in the Freeletics Coach). The planner prefers
   * them, so the plan only asks for a settings change when another day fits clearly better.
   */
  weekdays?: Weekday[];
}

export interface ProgrammeSession {
  /** What the person calls this day of their own plan, e.g. "Pull"; it tells the days apart. */
  name?: string;
  /** Exercises of the day, in order; from the library, own or imported. */
  exerciseIds?: Id[];
  /** What the person wants to remember, e.g. "4 × 6, two minutes rest". */
  note?: string;
  activityTypeId: Id;
  durationMin: number;
  equipment: string[];
  /** Only at these places (e.g. where the person has the weights); absent = wherever the activity fits. */
  placeIds?: Id[];
}

export interface Membership {
  id: Id;
  /** Provider module id, e.g. "wellpass". */
  provider: string;
  tier?: string;
  ownerProfileId: Id;
  /** e.g. Plus 1 linked to a main account. */
  linkedToMembershipId?: Id;
  monthlyCostShareEur?: number;
  /** Check-ins the plan allows, as the person entered them (or as the provider states them, see the app). */
  dailyCheckInLimit?: number;
  monthlyCheckInLimit?: number;
  /** First day the monthly limit applies; before it there is none. */
  monthlyCheckInLimitFrom?: IsoDate;
}

export interface Place {
  id: Id;
  name: string;
  kind: 'partner' | 'own' | 'outdoor' | 'home';
  membershipIds: Id[];
  address?: string;
  categories: string[];
  equipment: string[];
  openingHours?: { day: Weekday; from: string; to: string }[];
  bookingUrl?: string;
  singleVisitPriceEur?: number;
  travelMin?: number;
  /** Minutes from work (#134). Set = close enough for a work break; absent = never planned into one. */
  fromWorkMin?: number;
  /** Visits per calendar month the venue allows through a membership (e.g. Urban Sports Club venue limits). */
  monthlyVisitLimit?: number;
}

export interface TimeWindow {
  day: Weekday;
  from: string; // HH:mm
  to: string;
  /** Availability only (#134): a break at work, for things nearby that are short enough. */
  workBreak?: true;
}

export interface Availability {
  id: Id;
  profileId: Id;
  windows: TimeWindow[];
  /** Busy blocks from calendars; source tells which connector delivered them. */
  busy: { start: IsoDateTime; end: IsoDateTime; source: string }[];
}

export type SessionStatus = 'proposed' | 'accepted' | 'done' | 'missed' | 'moved' | 'skipped';

export interface PlannedSession {
  id: Id;
  profileId: Id;
  activityTypeId: Id;
  placeId?: Id;
  programmeId?: Id;
  start: IsoDateTime;
  durationMin: number;
  /** Kilometres the session is meant to have, for a distance goal (#210). */
  distanceKm?: number;
  /** Which kind of session it is: on the way to a big goal, or one of several rides (#230). */
  effort?: Effort;
  /** One-line reason, shown to the user. */
  why: I18nText;
  status: SessionStatus;
  /** Shared session in the household view. */
  withProfileIds?: Id[];
  /**
   * Built-in workout, with its exercises fixed when the session was planned. On a programme's session (`programmeId`)
   * it is done instead of the programme's own workout; the session keeps the programme's slot (#155).
   */
  workout?: SessionWorkout;
  /** Which day of the person's own plan it is, as it was when planned: a changed plan rewrites nothing. */
  planDay?: PlanDay;
  /** Connector id of the coach app the person does this session with, when no programme planned it (#155). */
  coachId?: Id;
  /** A class the person booked elsewhere (#203): it stands, so nothing offers to move it. */
  booking?: Booking;
  /** Together with a friend. */
  meet?: Meet;
}

/** A day of an own plan on a session: its name and note; its exercises are the session's `workout`. */
export interface PlanDay {
  name: string;
  note?: string;
}

/** Somebody comes along, or was asked (#230). Names stay on the device; an invitation never carries them back. */
export interface Meet {
  /** Asked, no answer yet: the session is as movable as any other. */
  asked?: true;
  /** The times the friend can choose from, when there were several; gone once one is agreed. */
  times?: IsoDateTime[];
  /** Who comes along, as the person typed it. */
  with?: string;
  /** Where they meet, in the person's words. */
  where?: string;
}

/** As the person typed it from their booking; Weekbeat neither books nor cancels. */
export interface Booking {
  /** What the class is called; without it the activity's name. */
  name?: string;
  /** Local date and time until which it can be cancelled. */
  cancelBy?: IsoDateTime;
}

/** A built-in workout template (core/workouts): which muscle groups it works and with what. */
/** What an exercise brings to a mixed workout (#349), from its category and muscle groups (`roleOf`). */
export type MoveRole = 'power' | 'light' | 'upper' | 'legs' | 'core';

export interface WorkoutTemplate {
  id: Id;
  name: I18nText;
  /**
   * One exercise per entry, in this order, each working that group as a primary muscle. A group may repeat to get
   * more than one exercise for it (a core round has several for the abs).
   */
  slots: MuscleGroup[];
  /** Exercise categories it may use. */
  categories: ExerciseCategory[];
  /** Equipment it may use besides none. */
  equipment: Equipment[];
  /** Catalogue activity the session is planned and logged as. */
  activityTypeId: Id;
  /** One line on what it is for. */
  summary: I18nText;
  /** Special equipment the workout is built around: exercises with it come first, and without it nobody needs it. */
  gear?: Equipment;
  /** Few exercises, for a day with little time. */
  short?: true;
  /** Timed instead of counted (#230): one of these exercises per hard bout, with the times of the rule `ruleId`. */
  timed?: { ruleId: Id; exerciseIds?: readonly Id[]; mixes: readonly (readonly MoveRole[])[] };
  /** Rounds with counted repetitions (#349): one exercise per role, the lengths and repetitions of the rule `ruleId`. */
  rounds?: { ruleId: Id; mixes: readonly (readonly MoveRole[])[] };
  /** Holds and slow moves for flexibility instead of sets for the muscles (#372), with the times of the rule `ruleId`. */
  stretches?: { ruleId: Id; moves: readonly Id[]; holds: readonly Id[]; count: number };
  /** Running with walking breaks instead of exercises (#354), with the weeks of the rule `ruleId`. */
  walkRun?: { ruleId: Id };
  /** Only the person picks it, unless it is built around gear the household has (`Household.gear`). */
  byChoice?: true;
}

export interface SessionWorkout {
  templateId: Id;
  exerciseIds: Id[];
  /** Repetitions per round, one for each exercise (workouts in rounds, #349). */
  reps?: number[];
  /** Rounds the person counted. */
  rounds?: number;
  /** Exercises the person swapped for others in this session (#357). */
  swapped?: Id[];
  /** Which run it is (#354), both from 1: the week of the rule and the run in it. */
  run?: { week: number; turn: number };
}

/**
 * One set of a guided workout with what the person managed (#230). Apart from `PracticeSet` on purpose: those count for
 * skills and number goals, these are only shown again next time. A set without a number is not kept.
 */
export interface WorkoutSet {
  /** Session, exercise and set number, so the same set again replaces it. */
  id: Id;
  profileId: Id;
  sessionId: Id;
  exerciseId: Id;
  /** 1 for the first set of the exercise. */
  set: number;
  at: IsoDateTime;
  reps?: number;
  /** For a hold, instead of `reps`. */
  seconds?: number;
  /** The weight in kilograms, if the person entered one (#353). */
  kg?: number;
}

export interface LoggedActivity {
  id: Id;
  profileId: Id;
  activityTypeId: Id;
  start: IsoDateTime;
  durationMin: number;
  /** Kilometres, as recorded or typed in (#210). */
  distanceKm?: number;
  /** "manual", "garmin", "checkin:wellpass", … */
  source: string;
  sourceRef?: string;
  /**
   * The device that recorded it, as the source names it (e.g. "Forerunner 265"); shown as "Garmin [device model]"
   * for Garmin data (Garmin API Brand Guidelines, #128).
   */
  device?: string;
  /** Where it happened (check-ins); counts toward check-in limits and the value meter. */
  placeId?: Id;
  load?: number;
  plannedSessionId?: Id;
  /** Logs from several sources merged into one session before they count. */
  mergedIntoId?: Id;
  /**
   * A micro session (2–10 min, #107), logged from the Mikro card. Counts toward weekly minutes (WHO: every bout
   * counts) and `micro` path goals, never toward the session goal, planner slots or `days` path goals.
   */
  micro?: true;
}

/**
 * Übungsblock (#66): one repetition exercise practised in a few short sets on chosen days for 2–4 weeks, between a
 * start test and a retest. The day target is derived from the test and the sourced dose rules (core/practice);
 * progress is derived from its sets, never stored. Blocks never count toward the weekly session goal.
 */
export interface PracticeBlock {
  id: Id;
  profileId: Id;
  /** Library or own exercise; repetition exercises only until a sourced hold dose exists. */
  exerciseId: Id;
  /** First day of the block. */
  startOn: IsoDate;
  weeks: number;
  /** Days the person practises on; the others are rest days. */
  weekdays: Weekday[];
  /** Sets per practice day, chosen by the person within the dose rule's range. */
  setsPerDay: number;
  /** Start test: clean repetitions in one set, stopped on pain or when form breaks. */
  test: PracticeTest;
  retest?: PracticeTest;
  /** Set when the person ends the block early (e.g. stop on pain); no reason is stored. */
  endedOn?: IsoDate;
}

export interface PracticeTest {
  on: IsoDate;
  reps: number;
}

/**
 * One set done in a block ("Satz erledigt"), or a micro set outside a block (#107: `exerciseId`, fills the weekly
 * counter). A set has a block or an exercise, never both.
 */
export interface PracticeSet {
  id: Id;
  blockId?: Id;
  /** Micro set: the exercise done, when the set belongs to no block. */
  exerciseId?: Id;
  profileId: Id;
  at: IsoDateTime;
  /** Repetitions, when the person entered them; a tap without a number counts as the day's target set. */
  reps?: number;
  /** Exercises held in one position (#139): how many seconds, as the person measured it. Never together with `reps`. */
  seconds?: number;
  /** "tap", later "home-assistant", "freeletics", … */
  source: string;
  /**
   * Micro sets only: the person's own test of the exercise (clean repetitions in one set, stopped on pain or when
   * form breaks; `reps`, or `seconds` for a hold, required). It sets the per-set cap and the level and never counts
   * as a set.
   */
  test?: true;
}

/**
 * A path (#66): themed steps, each met by logged sessions. The catalogue ships in core/paths; a person's choice
 * is a PathEnrollment and the steps' progress is derived from logs.
 */
export interface Path {
  id: Id;
  name: I18nText;
  /** One line on what the path is for. */
  summary: I18nText;
  /**
   * `micro`: a path of micro sessions (#107); `plan`: workouts over a few weeks (#351). A person walks one of each kind
   * at a time, side by side.
   */
  kind?: PathKind;
  steps: PathStep[];
}

export type PathKind = 'long' | 'micro' | 'plan';

export interface PathStep {
  id: Id;
  title: I18nText;
  goal: PathStepGoal;
  /** Plans (#351): the workout templates that take turns in this step. */
  workouts?: Id[];
  /** Plans: about how long a session is; a person's shorter time always goes first. */
  minutes?: number;
  /** Plans with runs (#354): the week of the rule, from 1. */
  runWeek?: number;
  /** Knowledge rules the step is built on (rules.test.ts-style check in core/paths). */
  ruleIds: Id[];
}

export interface DaysGoal {
  kind: 'days';
  categories?: ActivityCategory[];
  minImpact?: Impact;
  activityIds?: Id[];
  days: number;
  weeks: number;
}

/**
 * `days`: on at least `days` days of a week, a logged session that matches (`categories`, `minImpact` or
 * `activityIds`, any one is enough, as in a complement rule's `suggest`), in `weeks` weeks since the step opened (not
 * necessarily in a row: a missed week loses nothing). Micro sessions never count here. `block`: an Übungsblock
 * finished with a retest; with `exerciseIds`, a block of one of those exercises. `or`: weeks that meet it as well, so
 * nobody stays on the step who trains but never starts a block (#398).
 * `minutes`: at least `minutes` moderate-equivalent minutes (vigorous counts double, WHO) of matching sessions in a
 * week, micro sessions included, in `weeks` weeks. `micro`: micro sessions (with `activityIds`, of those activities) on at least
 * `days` days of a week, in `weeks` weeks. `skill`: an Übungsblock of `exerciseId`, or of a harder variant along its `harderId` chain, whose
 * retest beats its start test by at least one clean repetition (owner decision 01.12.2026: the numbers come from the
 * person's own test; the chain lets people who are past the step's exercise walk on with their own variant).
 */
export type PathStepGoal =
  | DaysGoal
  | { kind: 'block'; exerciseIds?: Id[]; or?: DaysGoal }
  | { kind: 'minutes'; categories?: ActivityCategory[]; minutes: number; weeks: number }
  | { kind: 'micro'; activityIds?: Id[]; days: number; weeks: number }
  | { kind: 'skill'; exerciseId: Id };

/**
 * A person walking a path; progress counts from `startedOn`. One active enrollment per person and path kind.
 * `coopId`: walked together in a cooperative household (#107); every member has a row with the same `coopId`,
 * and a step is done when every member meets it.
 */
export interface PathEnrollment {
  id: Id;
  profileId: Id;
  pathId: Id;
  startedOn: IsoDate;
  endedOn?: IsoDate;
  coopId?: Id;
  /**
   * "Auffrischen" (owner decision 01.12.2026): after the path is finished, one of its steps comes back once when
   * the person starts it. Stored only that it was started; its progress is derived like any step's.
   */
  refresher?: { stepId: Id; startedOn: IsoDate };
}

export const JOURNEY_AREAS = ['strength', 'balance', 'mobility', 'endurance'] as const;
export type JourneyArea = (typeof JOURNEY_AREAS)[number];

/**
 * A journey (#139): skills that unlock one after the other, each an exercise of the library. Journeys ship as data
 * files in exercises/journeys; a person's start is a JourneyRun, and progress is derived from their sets and tests.
 */
export interface Journey {
  id: Id;
  name: I18nText;
  /** One line on where it leads. */
  summary: I18nText;
  area: JourneyArea;
  /** The track's instrument its sounds belong to (#138, `INSTRUMENTS` in core/game/track.ts). */
  instrument: 'bass' | 'drums' | 'melody' | 'synth' | 'percussion';
  /** Knowledge rules it is built on. */
  ruleIds: Id[];
  /** The steps in order; with a `fork`, the ones before it. */
  steps: JourneyStep[];
  fork?: JourneyFork;
  /**
   * Hidden milestones (#177): what is collected on the way (clean repetitions, seconds held or practice days), the
   * extra exercise and the next journey it leads to. The amounts are in `MILESTONE_TUNING`.
   */
  finds: { unit: 'reps' | 'seconds' | 'days'; exerciseId: Id; journeyId: Id };
}

/**
 * Where a journey splits (owner decision 23.12.2026): all steps before it and a weekly rhythm together open new
 * directions. The person takes one and can change it at any time; nothing done on the other one is lost.
 */
export interface JourneyFork {
  /** The rhythm: a weekly step of a path (core/paths), so its numbers keep that step's sources. */
  rhythm: { pathId: Id; stepId: Id };
  branches: JourneyBranch[];
}

export interface JourneyBranch {
  id: Id;
  name: I18nText;
  summary: I18nText;
  steps: JourneyStep[];
}

export interface JourneyStep {
  id: Id;
  exerciseId: Id;
  goal: JourneyGoal;
  /** Name of the sound the step unlocks. */
  sound: I18nText;
}

/**
 * `beat`: a test on a later day is better than the person's own test before it (repetitions, or seconds for a hold).
 * No norms and no hold times from us: no source for one was found (knowledge/SOURCES.md). `practise`: sets of the
 * exercise on `days` different days, for steps that prepare; not necessarily in a row or in one week.
 */
export type JourneyGoal = { kind: 'beat' } | { kind: 'practise'; days: number };

/** A journey a person started. One per person and journey; it can rest as long as they like and loses nothing. */
export interface JourneyRun {
  id: Id;
  profileId: Id;
  journeyId: Id;
  startedOn: IsoDate;
  /** Steps the person said they can already do, so they start where it gets interesting. */
  knownStepIds?: Id[];
  /** The direction taken at the journey's fork. */
  branchId?: Id;
  /** Unplugged from the mixer: not suggested or planned until the person goes on; everything done stays. */
  resting?: boolean;
  /**
   * How much of the skill in one go the person wants (#372): repetitions, or seconds for a hold, of the last step before
   * a fork. Their own number, never ours. Steps open as before; only the goal waits for it.
   */
  mark?: number;
}

/**
 * A person's own picture for a journey's step (#139), shown in its final mix. A small embedded copy (data URL) without
 * the original's details such as the place. It stays on the device and is never exported.
 */
export interface StepPicture {
  /** `<profileId>/<journeyId>/<stepId>`: one picture per step. */
  id: Id;
  profileId: Id;
  journeyId: Id;
  stepId: Id;
  image: string;
}

/**
 * An exercise snack put on a day (#139): a set of one exercise, whenever it fits that day. Kept apart from
 * PlannedSession on purpose: a snack is no session, so the planner, the session goal and replanning never see it.
 * Whether it is done is derived from the day's sets of the exercise, never stored.
 */
export type PlannedSnack = PlannedSet | PlannedBreak;

export const SNACK_PARTS = ['morning', 'noon', 'evening'] as const;
export type SnackPart = (typeof SNACK_PARTS)[number];

interface PlannedShort {
  id: Id;
  profileId: Id;
  on: IsoDate;
  /** When in the day, if the person said so (#288). */
  part?: SnackPart;
}

/** An exercise snack. */
export interface PlannedSet extends PlannedShort {
  exerciseId: Id;
  /** The journey it was planned from. */
  journeyId?: Id;
  routineId?: undefined;
}

/** A short break without an exercise to learn (#288), one of `MICRO_ROUTINES`. */
export interface PlannedBreak extends PlannedShort {
  routineId: Id;
  exerciseId?: undefined;
  journeyId?: undefined;
}

/** Game state: derived from logs, never edited by hand. */
export interface Quest {
  id: Id;
  profileId?: Id;
  householdId?: Id;
  title: I18nText;
  from: IsoDate;
  to: IsoDate;
  target: number;
  progress: number;
  ruleId?: Id;
}

export interface Badge {
  id: Id;
  profileId: Id;
  key: string;
  earnedAt: IsoDateTime;
}

export interface XPEvent {
  id: Id;
  profileId: Id;
  loggedActivityId?: Id;
  at: IsoDateTime;
  xp: number;
  /** "base", "complement", "variety", "together", "combo", … */
  reason: string;
}

/** Days of rest between feeling well again and the first session (#388); `suggested` lies inside the sourced range. */
export interface SickData {
  restDays: { min: number; max: number; suggested: number };
}

/**
 * Self-check question (issue #4), our own wording based on a published screening criterion. `history`: a known
 * condition; `symptom`: a sign or symptom. Any yes pauses the plan until a doctor says the person may train.
 */
export interface ScreeningData {
  kind: 'history' | 'symptom';
  question: I18nText;
}

/** WHO intensity bands on the absolute (MET) scale. */
export interface IntensityThresholdsData {
  lightFromMet: number;
  moderateFromMet: number;
  vigorousFromMet: number;
}

/** Weekly activity targets for an age group (minutes per week unless stated). */
export interface WeeklyTargetData {
  ageFrom: number;
  /** Inclusive; absent = no upper bound. */
  ageTo?: number;
  /** Adults: weekly ranges. */
  moderateMinutes?: { min: number; max: number };
  vigorousMinutes?: { min: number; max: number };
  /** Children and adolescents: average per day. */
  mvpaMinutesPerDayAverage?: number;
  /** Days per week with muscle-strengthening activity (at least). */
  strengthDaysMin?: number;
  /** Children: days with vigorous + muscle/bone strengthening activity; older adults: multicomponent balance + strength. */
  extraDaysMin?: number;
  extraKind?: 'vigorous-muscle-bone' | 'multicomponent-balance-strength';
}

/** Which catalogue activities have an impact level (the rule's quote names the activity kinds). */
export interface ImpactData {
  level: Impact;
  activityIds: Id[];
}

/** Body areas a source names; shown in the planner's "why", never used for diagnosis. */
export type BodyArea = 'neck' | 'hand-wrist' | 'low-back' | 'knee';

/**
 * Complement: doing any of `forActivityIds` leaves a need that activities matching `suggest` cover.
 * The planner may suggest such an activity; it never makes one mandatory.
 */
export interface ComplementData {
  need: 'bone-loading' | 'overuse-prevention';
  forActivityIds: Id[];
  /** An activity matches if it is in one of `categories` or has at least `minImpact` (either is enough). */
  suggest: { categories?: ActivityCategory[]; minImpact?: Impact };
  focusAreas?: BodyArea[];
}

/** Strengthening: activities that count as muscle-strengthening, by kind or one by one. */
export interface StrengtheningData {
  categories?: ActivityCategory[];
  activityIds?: Id[];
}

/** Support: who wants to get better at one of these sports has something from another kind of training. */
export interface SupportData {
  forActivityIds: Id[];
  by: 'strength';
}

/** Focus: the muscle groups to train for these sports, the most important first. Workouts pick exercises for them. */
export interface FocusData {
  forActivityIds: Id[];
  muscles: MuscleGroup[];
}

/** Deload: a period of reduced training volume after a block of training in these categories. */
export interface DeloadData {
  forCategories: ActivityCategory[];
  /** Weeks of training after which a deload may be offered. */
  everyWeeks: { min: number; max: number };
  durationDays: number;
  reduce: 'volume';
}

/**
 * Recovery gap: after a session at `afterIntensity` or higher (in `forCategories`, if given), the next such
 * session waits at least `minHours`. No rule of this part ships until a source supports one; the planner's
 * check is inactive without it.
 */
export interface RecoveryData {
  afterIntensity: Exclude<Intensity, 'sedentary'>;
  forCategories?: ActivityCategory[];
  minHours: number;
}

/**
 * Dose for repetition exercises in built-in workouts (`forCategories` are exercise categories). Workouts show
 * these ranges as they are and let the person choose within them; holds and stretches need a rule of their own.
 */
export interface DoseData {
  forCategories: ExerciseCategory[];
  /** Sets per exercise. */
  sets?: { min: number; max: number };
  /** End each set with this many repetitions still in reserve (near-failure without reaching it). */
  repsInReserve?: { min: number; max: number };
}

/**
 * Static stretching dose for exercises in `forCategories`, by purpose: `flexibility` builds range of motion over
 * weeks, `warm-up` is a short stretch before a session. A part of its own, not `dose`, so repetition workouts
 * don't pick it up; paths and routines that show stretches read it.
 */
export interface StretchData {
  purpose: 'flexibility' | 'warm-up';
  forCategories: ExerciseCategory[];
  /** Seconds per hold. */
  holdSeconds: { min: number; max: number };
  /** Holds per stretch; no `max` where the source gives a minimum only. */
  sets: { min: number; max?: number };
  /** `daily` where the source says so; absent where it names no frequency. */
  frequency?: 'daily';
  /** Most seconds of static stretching per muscle right before maximal or explosive efforts. */
  maxSecondsBeforeMaximalEffort?: number;
}

/**
 * Weather: on days whose forecast shows one of `avoidOutdoorOn`, new sessions that need the outdoors go on other
 * days, and outdoor sessions already in the plan get an offer to move or swap (never a silent change).
 */
export interface WeatherRuleData {
  avoidOutdoorOn: WeatherCondition[];
}

/** How much the longest session may grow (#230): over the longest one of the last `windowDays` days. */
export interface LongSessionData {
  maxIncreasePercent: number;
  windowDays: number;
  /** What was studied; for other activities the step is a careful guess, and the summary says so. */
  studiedActivityIds: Id[];
}

/** A start for people who are not active yet (#288): minutes in the first week, and how a week may grow from there. */
export interface StartData {
  weeklyMinutes: number;
  /** Minutes a session may get longer, on up to `stepSessions` sessions a week. */
  stepMinutes: number;
  stepSessions: number;
}

/** How many sets per exercise are enough for somebody who is starting (#230). */
export interface StartSetsData {
  sets: number;
}

/** Less volume before a big day (#230), as often and as hard as before. */
export interface TaperData {
  maxDays: number;
  volumeCutPercent: { min: number; max: number };
}

/** How many hard endurance sessions a week holds at most. */
export interface HardSessionsData {
  maxPerWeek: number;
}

/** A timed workout: hard bouts with easy ones in between, a warm-up before and a cool-down after, in seconds. */
export interface IntervalsData {
  warmUpSec: number;
  hardSec: number;
  easySec: number;
  /** Hard bouts; between two of them is an easy one. */
  bouts: number;
  coolDownSec: number;
}

/** Running with walking breaks (#354): `times` runs of `runMin` minutes, with `walkMin` minutes of walking in between. */
export interface RunWalk {
  runMin: number;
  walkMin: number;
  times: number;
}

/** A way from walking to running (#354): for each week its runs, in this order, with brisk walking before and after. */
export interface WalkRunData {
  warmUpMin: number;
  coolDownMin: number;
  weeks: RunWalk[][];
}

/** A workout in rounds (#349). `free`: as many rounds as the time allows; `minute`: a new exercise every minute. */
export interface RoundsData {
  clock: 'free' | 'minute';
  /** Whole minutes to choose from. */
  lengths: number[];
  usual: number;
  /** Repetitions per exercise of a round, from the hardest exercise to the easiest; the first set is the gentlest. */
  reps: number[][];
}

interface RuleBase {
  id: Id;
  summary: I18nText;
  source: Source;
  /** Verbatim sentence(s) from the source the rule encodes. */
  quote: string;
  confidence: Confidence;
  lastReviewed: IsoDate;
}

/** A fitness rule with its source; the planner reads only these (knowledge/). */
export type KnowledgeRule =
  | (RuleBase & { part: 'intensity'; data: IntensityThresholdsData })
  | (RuleBase & { part: 'weekly-targets'; data: WeeklyTargetData })
  | (RuleBase & { part: 'impact'; data: ImpactData })
  | (RuleBase & { part: 'complement'; data: ComplementData })
  | (RuleBase & { part: 'strengthening'; data: StrengtheningData })
  | (RuleBase & { part: 'support'; data: SupportData })
  | (RuleBase & { part: 'focus'; data: FocusData })
  | (RuleBase & { part: 'deload'; data: DeloadData })
  | (RuleBase & { part: 'recovery'; data: RecoveryData })
  | (RuleBase & { part: 'dose'; data: DoseData })
  | (RuleBase & { part: 'stretch'; data: StretchData })
  | (RuleBase & { part: 'screening'; data: ScreeningData })
  | (RuleBase & { part: 'weather'; data: WeatherRuleData })
  | (RuleBase & { part: 'long-session'; data: LongSessionData })
  | (RuleBase & { part: 'start'; data: StartData })
  | (RuleBase & { part: 'start-sets'; data: StartSetsData })
  | (RuleBase & { part: 'taper'; data: TaperData })
  | (RuleBase & { part: 'hard-sessions'; data: HardSessionsData })
  | (RuleBase & { part: 'intervals'; data: IntervalsData })
  | (RuleBase & { part: 'rounds'; data: RoundsData })
  | (RuleBase & { part: 'walk-run'; data: WalkRunData })
  | (RuleBase & { part: 'sick'; data: SickData })
  | (RuleBase & { part: 'principle'; data: Record<string, never> });

/** Weather in the core's own words; connectors map their provider's codes to these (no provider vocabulary). */
export type WeatherCondition = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'showers' | 'thunderstorm';

/** One day of a forecast for the household's weather location. Context only: it is not health data. */
export interface DailyWeather {
  date: IsoDate;
  /** The most severe condition forecast for the day. */
  condition: WeatherCondition;
  tempMaxC?: number;
  tempMinC?: number;
  precipitationMm?: number;
  /** Highest probability of precipitation during the day, in percent. */
  precipitationProbability?: number;
}

/** A forecast day as stored on the device, with when it was fetched and from which connector. */
export interface StoredWeather extends DailyWeather {
  source: string;
  fetchedAt: IsoDateTime;
}

/** A place for the forecast, as the person chose it. Coordinates are rounded on the device before storage. */
export interface WeatherLocation {
  /** Display name, e.g. "München, Bayern, Deutschland". */
  name: string;
  latitude: number;
  longitude: number;
}

/**
 * A connector the household turned on, with its settings. Kept on this device and never exported (connector
 * settings may hold keys later); a connector that has no row is off.
 */
/** A recording whose type matches no activity of the household; the person says what it was. */
export interface UnsortedRecording {
  sourceRef: string;
  source: string;
  /** The service's own word for the activity, e.g. "Workout". */
  type: string;
  start: IsoDateTime;
  durationMin: number;
  distanceKm?: number;
  device?: string;
}

export interface ConnectorState {
  /** Connector id, e.g. "open-meteo". */
  id: string;
  enabledAt: IsoDateTime;
  /** The weather location, for weather connectors. */
  location?: WeatherLocation;
  /** The person a per-person connector belongs to (calendar: `ical:<profileId>`). */
  profileId?: Id;
  /** Calendar: when the person last imported it, and up to when its busy times reach. */
  importedAt?: IsoDateTime;
  until?: IsoDateTime;
  /**
   * Activities (intervals.icu, #128): the OAuth access token, kept only on this device (this table is never
   * exported) and never logged; whom it belongs to at intervals.icu; when the person agreed to the health-data
   * processing (GDPR Art. 9); and the last successful sync.
   */
  accessToken?: string;
  athleteName?: string;
  consentAt?: IsoDateTime;
  /** The person also agreed to the kilometres (#210); connections made before then only read them once they do. */
  distance?: true;
  /** Fetches by itself when the app opens (#230). Not set: a connection from before that, not asked yet. */
  auto?: boolean;
  syncedAt?: IsoDateTime;
  /** Recordings waiting for the person to say what they were, and those they left out (`sourceRef`), not asked again. */
  unsorted?: UnsortedRecording[];
  leftOut?: string[];
  /**
   * Google Calendar (#317): until when `accessToken` works, the calendar Weekbeat made there, the reminder in minutes
   * before the start (0 = none), and what was last sent per session or short break, to send only what changed.
   */
  tokenUntil?: IsoDateTime;
  calendarId?: string;
  remindMin?: number;
  sent?: Record<Id, { start: IsoDateTime; sum: string }>;
  /**
   * Reminders through Home Assistant (#318): the address of the person's own Home Assistant and the webhook that only
   * takes their sessions, kept like an access token; what was sent last; whether the last try did not get through.
   */
  address?: string;
  hookId?: string;
  sentList?: string;
  sendFailed?: boolean;
}
