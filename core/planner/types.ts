import type {
  ActivityCategory,
  ActivityType,
  Availability,
  DailyWeather,
  Effort,
  Equipment,
  Exercise,
  I18nText,
  Id,
  IsoDate,
  Impact,
  IsoDateTime,
  KnowledgeRule,
  LoggedActivity,
  Membership,
  MuscleGroup,
  PlanDay,
  PlannedSession,
  Place,
  Profile,
  Programme,
  SessionWorkout,
  WorkoutTemplate,
} from '../model/types.ts';

/** Everything the planner reads. A snapshot: the planner never reads the clock, storage or the network. */
export interface PlanInput {
  /** Monday of the week to plan (local date). */
  weekStart: IsoDate;
  profiles: Profile[];
  availability: Availability[];
  places: Place[];
  memberships: Membership[];
  programmes: Programme[];
  /**
   * Sessions already fixed for this week (accepted plan, Saturday MTB, Coach days). They are kept as they are,
   * block their time and count toward goals; only statuses proposed, accepted and done count.
   */
  anchors: PlannedSession[];
  /** Logged activities of this and earlier weeks (deload offers, recovery gaps, this week's progress). */
  logs: LoggedActivity[];
  catalogue: ActivityType[];
  rules: KnowledgeRule[];
  /**
   * Exercises built-in workouts may use (library, own and imported). Without them the planner plans no built-in
   * workouts.
   */
  exercises?: Exercise[];
  /** What the household has at home (`Household.gear`): workouts built around it may be planned, at home only. */
  gear?: Equipment[];
  /** Earliest start for new sessions, usually "now" as the app sees it (the planner never reads the clock). */
  notBefore?: IsoDateTime;
  /** The first week of a new person: a short week is explained as a calm start. */
  starting?: boolean;
  /**
   * Forecast for the week's days at the household's weather location (weather connector). Used only through
   * `weather` rules in `rules`; without them or without a forecast it changes nothing.
   */
  weather?: DailyWeather[];
  /**
   * Sunrise and sunset (local HH:mm) of the week's days where the person lives, as the app works them out. Outdoor
   * rides stay in daylight unless the person rides with lights; days without an entry are not limited.
   */
  daylight?: Daylight[];
  /** Per person, the current step of their active path when it asks for days of activity (#107). */
  pathFocus?: PathFocus[];
  /** Per person, the open step of the journey in focus (#177). */
  journeyFocus?: JourneyFocus[];
  /** Per person, the muscle groups for the goal in front (#372): built-in workouts bring exercises for them. */
  goalFocus?: { profileId: Id; muscles: readonly MuscleGroup[] }[];
  /** Per person, the exercises they keep swapping or leaving out (#357): built-in workouts bring them last. */
  putOff?: { profileId: Id; exerciseIds: ReadonlySet<Id> }[];
  /** Engine tuning; defaults to DEFAULT_WEIGHTS. */
  weights?: ScoringWeights;
}

/**
 * A path step the planner prefers: on `days` days of the week, a session that matches `categories`, `minImpact` or
 * `activityIds` (any one is enough, as in a complement rule). A soft preference only; it never adds sessions beyond the goal.
 */
export interface PathFocus {
  profileId: Id;
  pathName: I18nText;
  /** 1-based number of the current step and the path's number of steps, for the why line. */
  step: number;
  steps: number;
  categories?: ActivityCategory[];
  minImpact?: Impact;
  activityIds?: Id[];
  days: number;
}

/**
 * The open step of the journey a person is on (#177). The planner starts a built-in workout with it where it fits and
 * suggests days for one short set of it (`Plan.snacks`); neither adds a session beyond the goal.
 */
export interface JourneyFocus {
  profileId: Id;
  journeyId: Id;
  journeyName: I18nText;
  exerciseId: Id;
  /** Days with a set of the exercise, and days with a planned snack of it. */
  practisedOn: IsoDate[];
  snacksOn: IsoDate[];
  /** Days a running Übungsblock of the exercise still has, from today on. */
  blockOn?: IsoDate[];
}

export interface Daylight {
  date: IsoDate;
  sunrise: string;
  sunset: string;
}

/** Scoring terms, in the order they are listed in a "why" when they weigh the same. */
export const TERMS = [
  'programme',
  'path',
  'together',
  'rhythm',
  'complement',
  'aim',
  'habit',
  'room',
  'goalFit',
  'variety',
  'balance',
  'own',
  'membership',
  'spread',
  'distance',
] as const;
export type Term = (typeof TERMS)[number];

/**
 * How much each scoring term counts. These are engine tuning, not fitness rules: they only rank options that
 * already passed every hard constraint, and they never add sessions beyond the person's goal.
 */
export type ScoringWeights = Record<Term, number>;

export const DEFAULT_WEIGHTS: ScoringWeights = {
  programme: 2,
  path: 2,
  together: 2,
  complement: 2,
  aim: 3,
  habit: 1,
  room: 1,
  goalFit: 3,
  variety: 1,
  balance: 2,
  own: 3,
  membership: 1,
  spread: 1.5,
  distance: 1,
  rhythm: 2,
};

/** A possible session before constraints and scoring. Times are week minutes (see time.ts). */
export interface Candidate {
  profileId: Id;
  activity: ActivityType;
  place?: Place;
  programme?: Programme;
  /** Why the planner considered this activity at all. */
  origin: 'programme' | 'hobby' | 'complement' | 'path' | 'workout';
  equipment: string[];
  /** A workout with the household's own gear: at home, whatever the activity's usual setting. */
  atHome?: true;
  start: number;
  durationMin: number;
  /** Planned kilometres, toward a kilometre goal (#210). */
  distanceKm?: number;
  /** On the way to a big goal (#230). */
  effort?: Effort;
  /** In a break at work: travel counts from work, not from home. */
  workBreak?: true;
  /** Household members who have the same activity at the same place and start. */
  withProfileIds?: Id[];
  /** A day of the person's own plan (#230). */
  planDay?: PlannedDay;
  /** Built-in workouts: the template and the exercises picked for this week. */
  workout?: SessionWorkout & {
    template: WorkoutTemplate;
    worked: MuscleGroup[];
    step?: JourneyFocus;
    /** How many of its exercises are for the goal in front (#372). */
    forGoal?: number;
  };
}

/** A day of an own plan as it goes into the week; `worked` are the muscle groups of its exercises. */
export interface PlannedDay extends PlanDay {
  exerciseIds: Id[];
  worked: MuscleGroup[];
}

/** A household member's session another person could join (same activity, place and start). */
export interface SharedSession {
  profileId: Id;
  activityId: Id;
  placeId?: Id;
  /** Week minutes. */
  start: number;
}

export type Rejection =
  | 'past'
  | 'declined'
  | 'paused'
  | 'rest-day'
  | 'outside-window'
  | 'overlap'
  | 'closed'
  | 'programme-day'
  | 'day-taken'
  | 'equipment'
  | 'setting'
  | 'recovery'
  | 'check-in-limit'
  | 'weather'
  | 'dark';

export interface ScoreTerm {
  term: Term;
  /** 0…1 before weighting. */
  value: number;
  weighted: number;
}

export interface Proposal {
  session: PlannedSession;
  score: number;
  terms: ScoreTerm[];
  /** The usual length, when the session is shorter because it fell through before (#230); the person can take it. */
  usual?: { durationMin: number; distanceKm?: number; why: I18nText };
}

/** Offers are never applied by the planner; the person decides. */
export interface DeloadOffer {
  kind: 'deload';
  profileId: Id;
  ruleId: Id;
  category: ActivityCategory;
  /** Consecutive weeks with training in the category, up to the planned week. */
  weeks: number;
  durationDays: number;
  text: I18nText;
}

export type NoteKind =
  | 'paused'
  | 'health'
  | 'goal-short'
  | 'no-duration'
  | 'no-activity'
  | 'check-in-limit'
  | 'skipped-often'
  | 'dark'
  | 'no-distance'
  | 'no-place'
  | 'goal-own'
  | 'long-short'
  | 'long-unknown';

/** Neutral information for the person: why the plan has fewer sessions than the goal. Never a reproach. */
export interface PlanNote {
  kind: NoteKind;
  profileId: Id;
  /** For check-in-limit notes: the membership whose limit is reached (the app shows its name). */
  membershipId?: Id;
  text: I18nText;
}

export interface SnackProposal {
  id: Id;
  profileId: Id;
  journeyId: Id;
  exerciseId: Id;
  on: IsoDate;
}

export interface Plan {
  weekStart: IsoDate;
  /** New proposals only (status "proposed"); anchors are not repeated. */
  proposals: Proposal[];
  /** Days for a short set of the journey's step (#177); saved only when the person accepts them. */
  snacks: SnackProposal[];
  offers: DeloadOffer[];
  notes: PlanNote[];
}
