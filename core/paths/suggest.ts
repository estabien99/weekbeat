import {
  adultWeeklyTarget,
  intensityOf,
  intensityThresholds,
  moderateEquivalentMinutes,
  openComplements,
  strengthens,
} from '../knowledge.ts';
import { isPaused } from '../model/health.ts';
import { mergedSessions } from '../model/merge.ts';
import type {
  ActivityType,
  Id,
  IsoDate,
  KnowledgeRule,
  LoggedActivity,
  Path,
  PlannedSession,
  Profile,
} from '../model/types.ts';
import { addDays, mondayOf } from './progress.ts';

/**
 * "Passt zu dir" (#107 F): which paths fit what the person does. Derived from their logs, nothing is stored;
 * same inputs, same list. A suggestion is never a duty: the person subscribes, the planner stays in charge.
 */

/**
 * How far back "what the person does" looks, in weeks. A product choice (when a habit counts as current), not a
 * training number: no rule depends on it.
 */
export const SUGGESTION_WEEKS = 4;

/** At most this many long paths and one micro path (a person walks one of each) are suggested at once. */
export const MAX_SUGGESTIONS = 3;

export type SuggestionReason =
  /** A complement rule is open: the person did `activityIds`, and no activity covering the need this window. */
  | { kind: 'complement'; ruleId: Id; activityIds: Id[] }
  /** The window's weekly average is below the WHO target (`average` and `target` in days or moderate-equiv. minutes). */
  | { kind: 'gap'; need: 'strength' | 'aerobic'; ruleId: Id; average: number; target: number };

export interface PathSuggestion {
  pathId: Id;
  reason: SuggestionReason;
}

export interface SuggestInput {
  profile: Profile;
  paths: readonly Path[];
  logs: readonly LoggedActivity[];
  planned?: readonly PlannedSession[];
  catalogue: readonly ActivityType[];
  rules: readonly KnowledgeRule[];
  today: IsoDate;
  /** Paths the person walks or walked already; they are not suggested again. */
  walkedPathIds: readonly Id[];
}

const WHO_RULE = 'who-weekly-targets-adults';
const BOUT_RULE = 'who-any-bout-counts';

export function suggestPaths(input: SuggestInput): PathSuggestion[] {
  const { profile, paths, catalogue, rules, today } = input;
  if (isPaused(profile, today)) return [];
  // A plan is picked, never suggested: it asks for more than one step (#351).
  const free = paths.filter((p) => p.kind !== 'plan' && !input.walkedPathIds.includes(p.id));
  const activities = new Map(catalogue.map((a) => [a.id, a]));
  const own = input.logs.filter((l) => l.profileId === profile.id);
  const sessions = mergedSessions(own, input.planned ?? []).flatMap((s) => {
    const activity = activities.get(s.primary.activityTypeId);
    return activity
      ? [{ day: s.primary.start.slice(0, 10), activity, minutes: Math.max(...s.logs.map((l) => l.durationMin)) }]
      : [];
  });
  const micro = own.flatMap((l) => {
    const activity = activities.get(l.activityTypeId);
    return l.micro && !l.mergedIntoId && activity
      ? [{ day: l.start.slice(0, 10), activity, minutes: l.durationMin }]
      : [];
  });

  const out: PathSuggestion[] = [];
  const add = (pathId: Id, reason: SuggestionReason) => {
    if (!out.some((s) => s.pathId === pathId)) out.push({ pathId, reason });
  };

  // 1. Complements: activities of the last SUGGESTION_WEEKS weeks (up to today), micro sessions not among them.
  const since = addDays(today, -7 * SUGGESTION_WEEKS);
  const recent = sessions.filter((s) => s.day > since && s.day <= today);
  const done = [...new Set(recent.map((s) => s.activity.id))];
  for (const open of openComplements(done, catalogue, rules)) {
    const rule = rules.find((r) => r.id === open.ruleId);
    const forIds = rule?.part === 'complement' ? rule.data.forActivityIds : [];
    for (const p of free) {
      if (p.steps.some((s) => s.ruleIds.includes(open.ruleId))) {
        add(p.id, { kind: 'complement', ruleId: open.ruleId, activityIds: done.filter((id) => forIds.includes(id)) });
      }
    }
  }

  // 2. Gaps to the WHO adult target: the average of the last SUGGESTION_WEEKS complete weeks.
  const target = adultWeeklyTarget(rules);
  if (!target) return capped(out, paths);
  const weekStarts = Array.from({ length: SUGGESTION_WEEKS }, (_, i) =>
    addDays(mondayOf(today), -7 * (SUGGESTION_WEEKS - i)),
  );
  const inWeek = (day: IsoDate, w: IsoDate) => day >= w && day < addDays(w, 7);
  const average = (perWeek: (w: IsoDate) => number) =>
    weekStarts.reduce((n, w) => n + perWeek(w), 0) / weekStarts.length;

  if (target.strengthDaysMin) {
    const days = average(
      (w) => new Set(sessions.filter((s) => strengthens(s.activity, rules) && inWeek(s.day, w)).map((s) => s.day)).size,
    );
    if (days < target.strengthDaysMin) {
      for (const p of free) {
        // A path for something special (a tour, yoga next to strength) asks for strength later; the basics come first.
        const first = p.steps[0]?.goal;
        if (first?.kind !== 'days' || !first.categories?.includes('strength')) continue;
        const asksStrength = p.steps.some(
          (s) =>
            s.goal.kind === 'days' &&
            s.goal.categories?.includes('strength') &&
            !s.goal.activityIds?.length &&
            s.goal.days >= target.strengthDaysMin!,
        );
        if (asksStrength) {
          add(p.id, {
            kind: 'gap',
            need: 'strength',
            ruleId: WHO_RULE,
            average: round(days),
            target: target.strengthDaysMin,
          });
        }
      }
    }
  }

  const aerobicMin = target.moderateMinutes?.min;
  if (aerobicMin && target.vigorousMinutes) {
    const bands = intensityThresholds([...rules]);
    const minutes = average((w) => {
      let moderate = 0;
      let vigorous = 0;
      for (const s of [...sessions, ...micro]) {
        if (!inWeek(s.day, w)) continue;
        const band = intensityOf(s.activity.met, bands);
        if (band === 'moderate') moderate += s.minutes;
        if (band === 'vigorous') vigorous += s.minutes;
      }
      return moderateEquivalentMinutes(moderate, vigorous, target);
    });
    if (minutes < aerobicMin) {
      const reason: SuggestionReason = {
        kind: 'gap',
        need: 'aerobic',
        ruleId: WHO_RULE,
        average: Math.round(minutes),
        target: aerobicMin,
      };
      for (const p of free) {
        const reaches = p.steps.some(
          (s) => s.goal.kind === 'minutes' && !s.goal.categories?.length && s.goal.minutes >= aerobicMin,
        );
        // Every bout counts toward the weekly minutes (WHO), so a micro path that cites it helps here too.
        const bouts = p.kind === 'micro' && p.steps.some((s) => s.ruleIds.includes(BOUT_RULE));
        if (reaches || bouts) add(p.id, reason);
      }
    }
  }
  return capped(out, paths);
}

function capped(list: PathSuggestion[], paths: readonly Path[]): PathSuggestion[] {
  const micro = (s: PathSuggestion) => paths.find((p) => p.id === s.pathId)?.kind === 'micro';
  const longs = list.filter((s) => !micro(s)).slice(0, MAX_SUGGESTIONS);
  const first = list.find(micro);
  return list.filter((s) => longs.includes(s) || s === first);
}

const round = (n: number) => Math.round(n * 10) / 10;
