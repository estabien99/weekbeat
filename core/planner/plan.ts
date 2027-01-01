import { workoutOf } from '../workouts/index.ts';
import { awayDays } from '../model/otherWeek.ts';
import { deloadOffered } from '../knowledge.ts';
import { healthHold } from '../model/health.ts';
import { remixed } from '../model/remix.ts';
import type {
  ActivityCategory,
  ActivityType,
  I18nText,
  IsoDate,
  MuscleGroup,
  PlannedSession,
  Profile,
  Weekday,
  WeeklyGoal,
} from '../model/types.ts';
import { inPlanOrder, sessionDay } from './ownPlan.ts';
import { bigGoalOf, trainingFor } from '../model/bigGoal.ts';
import {
  EFFORT_TEXT,
  goalDay,
  longNote,
  longOptions,
  longWhy,
  onTheWay,
  unknownNote,
  wantsLong,
  wantsMore,
  wayOf,
} from './bigGoal.ts';
import { candidatesFor, optionsFor, restingIds } from './candidates.ts';
import { fixedSessions } from './fixed.ts';
import { suggestSnacks } from './journey.ts';
import { focusOf } from './path.ts';
import { type ConstraintContext, monthlyLimit, placeFits, recoveryContext, rejectionOf, usage } from './constraints.ts';
import { type ScoreContext, progress, scoreTerms, total, unmetGoals, daysByActivity } from './score.ts';
import { type SkipPattern, shortVariant, skipPatterns, skipText } from './skips.ts';
import { WEEK_MIN, dateOfDay, dayIndexOf, isoAt, minuteOfWeek } from './time.ts';
import {
  type Candidate,
  DEFAULT_WEIGHTS,
  type DeloadOffer,
  type Plan,
  type PlanInput,
  type PlanNote,
  type Proposal,
  type Rejection,
  type ScoreTerm,
  type ScoringWeights,
  type SharedSession,
} from './types.ts';
import { avoidOutdoorDates } from './weather.ts';
import { COUNTING, type ProfileWeek, addPick, buildWeek, pausedThroughDay } from './week.ts';
import { CATEGORIES, amountText, explain, formatDate } from './why.ts';
import { BRISK_RIDE, LONG_RIDE, type PickedRide, rideKinds } from './rides.ts';
import { goalName, serves, usualRound } from './mix.ts';
import { goalCovers, isMix, isNamed, kmAt } from '../model/goals.ts';

const byId = <T extends { id: string }>(xs: readonly T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
const ORIGIN_ORDER: Record<Candidate['origin'], number> = {
  programme: 0,
  hobby: 1,
  workout: 2,
  complement: 3,
  path: 4,
};

export interface Ranked {
  c: Candidate;
  terms: ScoreTerm[];
  score: number;
}

/** Total order for equal scores, so the same input always gives the same plan. */
function better(a: Ranked, b: Ranked): number {
  return (
    b.score - a.score ||
    a.c.start - b.c.start ||
    ORIGIN_ORDER[a.c.origin] - ORIGIN_ORDER[b.c.origin] ||
    (a.c.place ? 0 : 1) - (b.c.place ? 0 : 1) ||
    a.c.activity.id.localeCompare(b.c.activity.id) ||
    (a.c.place?.id ?? '').localeCompare(b.c.place?.id ?? '')
  );
}

/** Steps 2 and 3: drop candidates that break a hard constraint, score the rest, best first. */
export function rank(
  candidates: readonly Candidate[],
  cctx: ConstraintContext,
  sctx: ScoreContext,
  weights: ScoringWeights,
  waived?: ReadonlySet<Rejection>,
): Ranked[] {
  const possible = candidates.filter((c) => rejectionOf(c, cctx, waived) === null);
  const ctx = { ...sctx, rivals: [...new Set(possible.map((c) => c.activity))], daysOf: daysByActivity(possible) };
  return possible
    .map((c) => {
      const terms = scoreTerms(c, ctx, weights);
      return { c, terms, score: total(terms) };
    })
    .sort(better);
}

/** What the change of day may cost for the sake of a work break; less than leaving a programme's day (1). Our tuning. */
const ROOM_COST = 0.9;

/**
 * The person said when they have a break and what is near work, so a sport that fits there goes there. And as a day
 * has one session, a workout before breakfast would use up that break. When
 * a session of the person's own fits that break and `pick` does about as well on another day, `pick` goes there. It
 * never moves off a day its programme is set to, and nothing is left out for it.
 */
export function roomForBreak(pick: Ranked, ranked: readonly Ranked[], week: ProfileWeek): Ranked {
  if (pick.c.workBreak) return pick;
  const inBreak = ({ c, score }: Ranked) =>
    c.workBreak && c.place && c.activity.id === pick.c.activity.id && score >= pick.score - ROOM_COST;
  const atNoon = pick.c.origin === 'hobby' ? ranked.find(inBreak) : undefined;
  if (atNoon) return atNoon;
  const kept = new Set(
    ranked
      .filter(({ c }) => c.workBreak && c.place && c.origin === 'hobby' && c.activity.id !== pick.c.activity.id)
      .filter(({ c }) => !week.done.some((d) => d.activity?.id === c.activity.id))
      .map(({ c }) => dayIndexOf(c.start)),
  );
  if (!kept.has(dayIndexOf(pick.c.start))) return pick;
  const same = (c: Candidate) =>
    c.activity.id === pick.c.activity.id &&
    c.programme?.id === pick.c.programme?.id &&
    c.planDay?.name === pick.c.planDay?.name &&
    c.effort === pick.c.effort &&
    c.durationMin === pick.c.durationMin;
  return ranked.find((r) => same(r.c) && !kept.has(dayIndexOf(r.c.start)) && r.score >= pick.score - ROOM_COST) ?? pick;
}

export function toSession(c: Candidate, weekStart: IsoDate, id: string, why: I18nText): PlannedSession {
  return {
    id,
    profileId: c.profileId,
    activityTypeId: c.activity.id,
    placeId: c.place?.id,
    programmeId: c.programme?.id,
    start: isoAt(weekStart, c.start),
    durationMin: c.durationMin,
    ...(c.distanceKm !== undefined ? { distanceKm: c.distanceKm } : {}),
    ...(c.effort ? { effort: c.effort } : {}),
    why,
    status: 'proposed',
    ...(c.withProfileIds ? { withProfileIds: c.withProfileIds } : {}),
    ...(c.planDay ? sessionDay(c.planDay) : {}),
    ...(c.workout ? { workout: workoutOf(c.workout) } : {}),
  };
}

export function contexts(week: ProfileWeek, input: PlanInput): { cctx: ConstraintContext; sctx: ScoreContext } {
  return {
    cctx: {
      week,
      weekStart: input.weekStart,
      notBefore: input.notBefore === undefined ? undefined : minuteOfWeek(input.notBefore, input.weekStart),
      ...recoveryContext(input.rules),
      avoidOutdoor: avoidOutdoorDates(input.rules, input.weather),
      daylight: input.daylight,
    },
    sctx: {
      week,
      rules: input.rules,
      catalogue: input.catalogue,
      names: new Map(input.profiles.map((p) => [p.id, p.name])),
      pathFocus: focusOf(week, input),
    },
  };
}

/** Sessions of the person's household members (anchors and this run's proposals) they could join. */
export function sharedFor(profile: Profile, input: PlanInput, proposals: readonly Proposal[]): SharedSession[] {
  const household = new Set(
    input.profiles.filter((p) => p.householdId === profile.householdId && p.id !== profile.id).map((p) => p.id),
  );
  return (
    [...input.anchors.filter((s) => COUNTING.has(s.status)), ...proposals.map((p) => p.session)]
      .filter((s) => household.has(s.profileId))
      // Who is away trains somewhere else.
      .filter((s) => {
        const p = input.profiles.find((x) => x.id === s.profileId)!;
        const day = dayIndexOf(minuteOfWeek(s.start, input.weekStart)) + 1;
        return !awayDays(p, input.weekStart).has(day as Weekday);
      })
      .map((s) => ({
        profileId: s.profileId,
        activityId: s.activityTypeId,
        placeId: s.placeId,
        start: minuteOfWeek(s.start, input.weekStart),
      }))
  );
}

/** Sorts every list by id, so the order the caller passes things in never changes the plan. */
export function normalize(input: PlanInput): PlanInput {
  return {
    ...input,
    // A hobby that rests right now is none for this week: it asks for no complement either.
    profiles: byId(input.profiles).map((own) => {
      // The direction the person chose for these weeks (#138).
      const r = remixed(own, input.weekStart);
      // An activity with a goal of its own (#210) is one the person likes, ticked or not.
      const big = bigGoalOf(r, input.weekStart);
      const asked = [...r.goals.flatMap((g) => g.activityTypeIds ?? []), ...(big ? [trainingFor(big)] : [])];
      const p = asked.length > 0 ? { ...r, hobbies: [...new Set([...r.hobbies, ...asked])] } : r;
      const resting = restingIds(p);
      return resting.size > 0 ? { ...p, hobbies: p.hobbies.filter((h) => !resting.has(h)) } : p;
    }),
    availability: byId(input.availability),
    places: byId(input.places),
    memberships: byId(input.memberships),
    programmes: byId(input.programmes),
    anchors: byId(input.anchors),
    // Micro sessions (#107) live outside the week's slots: they neither fill the goal nor shape session lengths.
    logs: byId(input.logs.filter((l) => !l.micro)),
    catalogue: byId(input.catalogue),
    rules: byId(input.rules),
  };
}

const UNITS: Record<WeeklyGoal['kind'], I18nText> = {
  sessions: { de: 'Einheiten', en: 'sessions' },
  minutes: { de: 'Minuten', en: 'minutes' },
  distance: { de: 'Kilometern', en: 'kilometres' },
};

function shortNote(profile: Profile, goal: WeeklyGoal, reached: number): PlanNote {
  const unit = UNITS[goal.kind];
  return {
    kind: 'goal-short',
    profileId: profile.id,
    text: {
      de: `Diese Woche passen ${reached} von ${goal.target} ${unit.de} in deine freien Zeiten. Weekbeat plant höchstens eine Einheit am Tag.`,
      en: `${reached} of ${goal.target} ${unit.en} fit into your free time this week. Weekbeat plans one session a day at most.`,
    },
  };
}

/** Activities the person likes that need a place, and none of theirs fits: more free time would not help. */
function withoutPlace({ profile }: ProfileWeek, input: PlanInput): ActivityType[] {
  return input.catalogue.filter(
    (a) =>
      profile.hobbies.includes(a.id) &&
      a.suggest !== 'never' &&
      !placeFits(a, undefined) &&
      !input.places.some((p) => placeFits(a, p)),
  );
}

function placeNotes(week: ProfileWeek, input: PlanInput): PlanNote[] {
  const resting = restingIds(week.profile);
  return withoutPlace(week, input)
    .filter((a) => !resting.has(a.id))
    .map((a) => ({
      kind: 'no-place',
      profileId: week.profile.id,
      text: {
        de: `${a.name.de}: Dafür fehlt noch ein Ort. Leg ihn unter „Ich“ → „Orte“ an, dann plant Weekbeat es mit ein.`,
        en: `${a.name.en}: this needs a place first. Add one under “Me” → “Places” and Weekbeat plans it too.`,
      },
    }));
}

/** With several goals (#210): which one the week has no room for, or what Weekbeat needs to know first. */
function mixNotes(week: ProfileWeek, input: PlanInput): PlanNote[] {
  const { profile } = week;
  const homeless = new Set(withoutPlace(week, input).map((a) => a.id));
  return unmetGoals(week).flatMap((g): PlanNote[] | PlanNote => {
    const name = goalName(g, input.catalogue, CATEGORIES) ?? { de: 'Deine Woche', en: 'Your week' };
    const covered = input.catalogue.filter((a) => goalCovers(g, a));
    // Day hikes, football, tennis …: Weekbeat never proposes them, so more free time would not help (#224).
    if (covered.length > 0 && covered.every((a) => a.suggest === 'never')) {
      return {
        kind: 'goal-own',
        profileId: profile.id,
        text: {
          de: `${name.de}: Das planst du selbst, Weekbeat schlägt es nicht vor. Trag es in der Woche als eigene Einheit ein oder danach als Aktivität. Es zählt genauso.`,
          en: `${name.en}: this one is yours to plan, Weekbeat does not suggest it. Add it to the week as your own session or log it afterwards. It counts just the same.`,
        },
      };
    }
    const liked = input.catalogue.filter((a) => profile.hobbies.includes(a.id) && goalCovers(g, a));
    // Said by the note about the place.
    if (liked.length > 0 && liked.every((a) => homeless.has(a.id))) return [];
    if (g.kind === 'distance' && !liked.some((a) => usualRound(profile.id, a.id, g, input.logs))) {
      return {
        kind: 'no-distance',
        profileId: profile.id,
        text: {
          de: `${name.de}: Weekbeat kennt deine übliche Runde noch nicht. Trag sie unter „Ich“ bei „Meine Ziele“ ein, dann plant es deine Kilometer.`,
          en: `${name.en}: Weekbeat does not know your usual round yet. Add it under “Me”, in “My goals”, and it plans your kilometres.`,
        },
      };
    }
    const reached = amountText(progress(g, week.done));
    const unit = UNITS[g.kind];
    return {
      kind: 'goal-short',
      profileId: profile.id,
      text: {
        de: `${name.de}: ${reached.de} von ${g.target} ${unit.de} passen in diese Woche. Weekbeat plant höchstens eine Einheit am Tag. Der Rest darf warten; mehr Zeiten oder ein kleineres Ziel gehen auch.`,
        en: `${name.en}: ${reached.en} of ${g.target} ${unit.en} fit into this week. Weekbeat plans one session a day at most. The rest can wait; more free times or a smaller goal work too.`,
      },
    };
  });
}

/** Fewer sessions than the goal because a first week often starts late; nothing to catch up on. */
function calmNote(profile: Profile, goal: WeeklyGoal, input: PlanInput): PlanNote {
  const started = input.notBefore !== undefined && input.notBefore.slice(0, 10) > input.weekStart;
  const unit = UNITS[goal.kind];
  return {
    kind: 'goal-short',
    profileId: profile.id,
    text: started
      ? {
          de: `Ein ruhiger Start mit höchstens einer Einheit am Tag. Dein Ziel von ${goal.target} ${unit.de} gilt ab Montag.`,
          en: `A calm start with one session a day at most. Your goal of ${goal.target} ${unit.en} starts on Monday.`,
        }
      : {
          de: `Zum Start plant Weekbeat höchstens eine Einheit am Tag. Mit mehr freien Tagen passt dein Ziel von ${goal.target} ${unit.de} besser.`,
          en: `To start with, Weekbeat plans one session a day at most. With more free days your goal of ${goal.target} ${unit.en} fits better.`,
        },
  };
}

const SKIP_REACTION: Record<'other-day' | 'shorter', I18nText> = {
  'other-day': {
    de: 'Diesmal schlägt Weekbeat dafür einen anderen Tag vor.',
    en: 'This time Weekbeat suggests another day for it.',
  },
  shorter: {
    de: 'Diesmal schlägt Weekbeat eine kürzere Variante vor.',
    en: 'This time Weekbeat suggests a shorter version.',
  },
};

const NOTE_TEXT: Record<'no-duration' | 'no-activity', I18nText> = {
  'no-duration': {
    de: 'Lege eine übliche Dauer pro Einheit fest, dann kann Weekbeat weitere Einheiten vorschlagen.',
    en: 'Set a usual session length so Weekbeat can suggest more sessions.',
  },
  'no-activity': {
    de: 'Füge ein Hobby oder einen Plan hinzu, dann hat Weekbeat etwas zum Vorschlagen.',
    en: 'Add a hobby or a plan so Weekbeat has something to suggest.',
  },
};

/** Consecutive weeks before the planned one with at least one logged session in the category. */
export function trainingWeeks(week: ProfileWeek, category: ActivityCategory): number {
  let weeks = 0;
  for (;;) {
    const from = -(weeks + 1) * WEEK_MIN;
    const to = -weeks * WEEK_MIN;
    if (!week.past.some((d) => d.activity?.category === category && d.start >= from && d.start < to)) return weeks;
    weeks++;
  }
}

function deloadOffers(week: ProfileWeek, input: PlanInput): DeloadOffer[] {
  return input.rules.flatMap((r) => {
    if (r.part !== 'deload') return [];
    return r.data.forCategories.flatMap((category) => {
      const weeks = trainingWeeks(week, category);
      if (!deloadOffered(weeks, r.data)) return [];
      const cat = CATEGORIES[category];
      const days = r.data.durationDays;
      return [
        {
          kind: 'deload' as const,
          profileId: week.profile.id,
          ruleId: r.id,
          category,
          weeks,
          durationDays: days,
          text: {
            de: `Seit ${weeks} Wochen ${cat.de}: Wenn du magst, plane ${days} Tage mit weniger Umfang ein. Nur ein Angebot.`,
            en: `${weeks} weeks of ${cat.en} in a row: if you like, take ${days} days with less volume. Just an offer.`,
          },
        },
      ];
    });
  });
}

const MONTHS: Record<'de' | 'en', string[]> = {
  de: [
    'Januar',
    'Februar',
    'März',
    'April',
    'Mai',
    'Juni',
    'Juli',
    'August',
    'September',
    'Oktober',
    'November',
    'Dezember',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};

/** Neutral notes for memberships whose monthly check-in limit is used up (visits done and planned) this week. */
function limitNotes(week: ProfileWeek, weekStart: IsoDate): PlanNote[] {
  const notes: PlanNote[] = [];
  // The last day of the week in each month it touches (so a limit that starts inside the week applies).
  const lastDays = new Map<string, IsoDate>();
  for (let d = 0; d < 7; d++) {
    const date = dateOfDay(weekStart, d);
    lastDays.set(date.slice(0, 7), date);
  }
  for (const m of week.memberships) {
    for (const [month, date] of lastDays) {
      const limit = monthlyLimit(m, date);
      if (limit === undefined) continue;
      const used = usage(week, weekStart, m, date).month;
      if (used < limit) continue;
      const name = { de: MONTHS.de[Number(month.slice(5)) - 1], en: MONTHS.en[Number(month.slice(5)) - 1] };
      notes.push({
        kind: 'check-in-limit',
        profileId: week.profile.id,
        membershipId: m.id,
        text: {
          de: `${used} von ${limit} Check-ins im ${name.de} genutzt oder geplant. Weitere Besuche über diese Mitgliedschaft plant Weekbeat ab dem nächsten Monat.`,
          en: `${used} of ${limit} check-ins in ${name.en} used or planned. Weekbeat plans further visits through this membership from next month.`,
        },
      });
    }
  }
  return notes;
}

function planProfile(profile: Profile, input: PlanInput, plan: Plan): void {
  const weights = input.weights ?? DEFAULT_WEIGHTS;
  if (healthHold(profile)) {
    plan.notes.push({
      kind: 'health',
      profileId: profile.id,
      text: {
        de: 'Der Gesundheits-Check hatte ein Ja: Bitte sprich vor dem Training mit einer Ärztin oder einem Arzt. Bis du bestätigst, dass du trainieren darfst, plant Weekbeat nichts.',
        en: 'The health check had a yes: please talk to a doctor before training. Weekbeat plans nothing until you confirm that you may train.',
      },
    });
    return;
  }
  if (profile.sickSince) {
    plan.notes.push({
      kind: 'paused',
      profileId: profile.id,
      text: {
        de: 'Dein Plan ruht, bis du dich wieder gesund fühlst. So lange plant Weekbeat nichts.',
        en: 'Your plan rests until you feel well again. Weekbeat plans nothing until then.',
      },
    });
    return;
  }
  const week = buildWeek(profile, input);
  const paused = pausedThroughDay(profile, input.weekStart);
  if (paused !== undefined && paused >= 0) {
    const date = formatDate(profile.pausedUntil!);
    plan.notes.push({
      kind: 'paused',
      profileId: profile.id,
      text: {
        de: `Pause bis ${date.de}: Ziele ruhen, bis dahin plant Weekbeat nichts.`,
        en: `Paused until ${date.en}: goals rest, Weekbeat plans nothing until then.`,
      },
    });
    if (paused >= 6) return;
  } else {
    plan.offers.push(...deloadOffers(week, input));
  }

  // What has its day and time every week comes first, then the day of a big goal; the rest is planned around it.
  const way = wayOf(week, input);
  const bigDay = way && goalDay(way, week, input);
  for (const { session, activity, start } of [...(bigDay ? [bigDay] : []), ...fixedSessions(week, input)]) {
    if (bigDay && session !== bigDay.session && dayIndexOf(start) === dayIndexOf(bigDay.start)) continue;
    plan.proposals.push({ session, score: 0, terms: [] });
    week.done.push({
      activity,
      worked: (activity.muscleGroups ?? []) as MuscleGroup[],
      start,
      durationMin: session.durationMin,
      distanceKm: session.distanceKm,
      travelMin: 0,
      ...(session === bigDay?.session ? { picked: true as const } : {}),
    });
  }
  week.done.sort((a, b) => a.start - b.start);

  const { cctx, sctx } = contexts(week, input);
  const max = profile.game.weeklyMaxSessions;
  let stop: 'goal-short' | 'no-duration' | 'no-activity' | undefined;
  let missing = false;
  // Sessions that fell through on the same weekday in earlier weeks get another slot, else a shorter variant.
  const skips = skipPatterns(input.anchors, profile, input.weekStart, input.logs, input.catalogue);
  const fallsThrough = (c: Candidate) =>
    skips.find((p) => p.activityTypeId === c.activity.id && p.day === dayIndexOf(c.start));
  const skipNoted = new Set<string>();
  const noteSkip = (p: SkipPattern, reaction: 'other-day' | 'shorter') => {
    const key = `${p.day}|${p.activityTypeId}`;
    if (skipNoted.has(key)) return;
    skipNoted.add(key);
    const base = skipText(p, input.catalogue);
    const then = SKIP_REACTION[reaction];
    plan.notes.push({
      kind: 'skipped-often',
      profileId: profile.id,
      text: { de: `${base.de} ${then.de}`, en: `${base.en} ${then.en}` },
    });
  };

  // A hobby that fits the person's times except that it is dark then: say so, instead of leaving it out silently.
  const noteDark = (candidates: readonly Candidate[]) => {
    const reasons = new Map<string, Set<string | null>>();
    for (const c of candidates) {
      if (c.origin !== 'hobby') continue;
      const r = reasons.get(c.activity.id) ?? new Set();
      reasons.set(c.activity.id, r.add(rejectionOf(c, cctx)));
    }
    for (const [id, r] of reasons) {
      if (r.has(null) || !r.has('dark')) continue;
      const activity = input.catalogue.find((a) => a.id === id)!;
      const { name } = activity;
      const rides = activity.category === 'cycling';
      plan.notes.push({
        kind: 'dark',
        profileId: profile.id,
        text: {
          de: `${name.de}: Zu deinen freien Zeiten ist es diese Woche dunkel.${rides ? ' Wenn du mit Licht fährst, stell das unter „Ich“ ein.' : ''}`,
          en: `${name.en}: it is dark at your free times this week.${rides ? ' If you ride with lights, set that under “Me”.' : ''}`,
        },
      });
    }
  };
  // One shorter session makes the week easier to start; all of them short would only shrink it.
  let shortenedOne = false;
  let firstRound = true;
  // The why lines count through the finished week, so they are written once every session is picked.
  const explainLater: (() => void)[] = [];
  const picked: PickedRide[] = [];

  // The long session on the way to a big goal (#230) picks its day first: it needs the most room.
  if (way && (max === undefined || week.done.length < max) && wantsLong(way, week, input, unmetGoals(week))) {
    let long: Ranked | undefined;
    for (const option of way.km === undefined ? [] : longOptions(way)) {
      const fits = candidatesFor(week, [option], input.places, [], input).filter((c) => !c.workBreak);
      long = rank(fits, cctx, sctx, weights)[0];
      if (long) break;
    }
    if (long) {
      const { c, terms, score } = long;
      const id = `plan:${profile.id}:${isoAt(input.weekStart, c.start)}:${c.activity.id}`;
      plan.proposals.push({ session: toSession(c, input.weekStart, id, longWhy(way, c)), score, terms });
      addPick(week, c);
    }
    plan.notes.push(...(way.km === undefined ? [unknownNote(week)] : longNote(way, week, input, long?.c)));
  }

  for (;;) {
    const unmet = unmetGoals(week);
    if (unmet.length === 0) break;
    if (max !== undefined && week.done.length >= max) break;
    const { options: all, missingLength } = optionsFor(week, input);
    const options = way ? onTheWay(way, week, input, all) : all;
    missing = missingLength;
    const candidates = candidatesFor(
      week,
      options,
      input.places,
      sharedFor(profile, input, plan.proposals),
      input,
    ).filter((c) => unmet.some((g) => serves(g, c)));
    if (firstRound) noteDark(candidates);
    firstRound = false;
    const ranked = inPlanOrder(rank(candidates, cctx, sctx, weights), week);
    // The goal the week is built around (#210) gets its days first, then the others about certain activities; those
    // sessions count toward a goal for the whole week as well.
    const servingAny = (goals: readonly WeeklyGoal[]) => ranked.filter((r) => goals.some((g) => serves(g, r.c)));
    // Then a plan the person wrote themselves (#230): they decided on those days already.
    const planned = ranked.filter((r) => r.c.planDay);
    const inOrder = [
      ...servingAny(unmet.filter((g) => g.lead)),
      ...servingAny(unmet.filter(isNamed)),
      ...planned,
      ...(way && wantsMore(way, week, input) ? ranked.filter((r) => r.c.effort) : []),
      ...ranked,
    ];
    const steady = inOrder.filter((r) => !fallsThrough(r.c));
    let best = steady[0] && roomForBreak(steady[0], steady, week);
    const top = inOrder[0];
    const pattern = top && fallsThrough(top.c);
    let shortened: { pattern: SkipPattern; from: Candidate } | undefined;
    if (top && pattern) {
      if (best) noteSkip(pattern, 'other-day');
      else if (shortenedOne) best = top;
      else {
        shortenedOne = true;
        const durationMin = shortVariant(top.c.durationMin);
        if (durationMin < top.c.durationMin) shortened = { pattern, from: top.c };
        best = { ...top, c: { ...top.c, ...kmAt(top.c, durationMin), durationMin } };
        noteSkip(pattern, 'shorter');
      }
    }
    if (!best) {
      stop = options.length > 0 ? 'goal-short' : missingLength ? 'no-duration' : 'no-activity';
      break;
    }
    const start = isoAt(input.weekStart, best.c.start);
    const session = toSession(best.c, input.weekStart, `plan:${profile.id}:${start}:${best.c.activity.id}`, {
      de: '',
      en: '',
    });
    const { terms } = best;
    // Its own copy: rides get their kind and length once the week is picked.
    const c = { ...best.c };
    const then = { ...sctx, week: { ...week, done: [...week.done] } };
    const usual: Proposal['usual'] = shortened && {
      durationMin: shortened.from.durationMin,
      ...(shortened.from.distanceKm !== undefined ? { distanceKm: shortened.from.distanceKm } : {}),
      why: { de: '', en: '' },
    };
    explainLater.push(() => {
      const said = explain(c, terms, then, week);
      const none = { de: '', en: '' };
      const cycles = c.activity.category === 'cycling';
      const kind =
        c.effort === 'long'
          ? LONG_RIDE
          : c.effort === 'brisk' && cycles
            ? BRISK_RIDE
            : c.effort
              ? EFFORT_TEXT[c.effort]
              : none;
      const why = { de: said.de + kind.de, en: said.en + kind.en };
      if (!shortened || !usual) session.why = why;
      else {
        usual.why = why;
        const { de, en } = skipText(shortened.pattern, input.catalogue);
        // Said with the session itself: a note elsewhere leaves 15 minutes looking like a mistake (#230).
        session.why = {
          de: `${de} Darum diesmal nur ${c.durationMin} Minuten.`,
          en: `${en} So only ${c.durationMin} minutes this time.`,
        };
      }
    });
    // The member being joined sees it too (their why line stays as it was planned).
    for (const other of plan.proposals) {
      const s = other.session;
      if (!best.c.withProfileIds?.includes(s.profileId)) continue;
      if (s.activityTypeId !== session.activityTypeId || s.placeId !== session.placeId || s.start !== start) continue;
      s.withProfileIds = [...new Set([...(s.withProfileIds ?? []), profile.id])].sort();
    }
    plan.proposals.push({ session, score: best.score, terms: best.terms, ...(usual ? { usual } : {}) });
    const done = addPick(week, c);
    // One that got shorter for a reason keeps that length.
    if (!shortened) picked.push({ c, session, done });
  }
  // The way to a big ride has its own kinds.
  if (!input.starting && way?.activity.category !== 'cycling') rideKinds(picked, week, input, cctx);
  for (const write of explainLater) write();

  plan.notes.push(...limitNotes(week, input.weekStart));

  if (stop) plan.notes.push(...placeNotes(week, input));
  if (stop && isMix(profile.goals)) plan.notes.push(...mixNotes(week, input));
  else if (stop === 'goal-short') {
    for (const g of unmetGoals(week))
      plan.notes.push(input.starting ? calmNote(profile, g, input) : shortNote(profile, g, progress(g, week.done)));
    if (missing) plan.notes.push({ kind: 'no-duration', profileId: profile.id, text: NOTE_TEXT['no-duration'] });
  } else if (stop) {
    plan.notes.push({ kind: stop, profileId: profile.id, text: NOTE_TEXT[stop] });
  }
}

/**
 * Plans one week: collect inputs → hard constraints → score candidates → pick and explain. Pure and
 * deterministic: same input, same plan. Plans at most up to each person's own goal (and their weekly maximum,
 * if they set one); never more.
 */
export function planWeek(raw: PlanInput): Plan {
  const input = normalize(raw);
  const plan: Plan = { weekStart: input.weekStart, proposals: [], snacks: [], offers: [], notes: [] };
  for (const profile of input.profiles) planProfile(profile, input, plan);
  const sessions = [...input.anchors, ...plan.proposals.map((p) => p.session)];
  plan.snacks = input.profiles.flatMap((p) => suggestSnacks(p, input, sessions));
  plan.proposals.sort(
    (a, b) => a.session.start.localeCompare(b.session.start) || a.session.profileId.localeCompare(b.session.profileId),
  );
  return plan;
}
