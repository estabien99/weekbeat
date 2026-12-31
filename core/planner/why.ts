import type { ActivityCategory, ActivityType, BodyArea, I18nText, IsoDate, WeeklyGoal } from '../model/types.ts';
import { goalAmount, isNamed, roundAmount } from '../model/goals.ts';
import { goalName } from './mix.ts';
import { adultWeeklyTarget } from '../knowledge.ts';
import { strengthDays } from './candidates.ts';
import { counts, fillsAim, isHabit, openNeeds, progress, type ScoreContext, unmetGoals } from './score.ts';
import type { AimPart } from './aimParts.ts';
import { dayIndexOf } from './time.ts';
import type { ProfileWeek } from './week.ts';
import { travelTo } from './workBreak.ts';
import { type Candidate, type ScoreTerm, type Term, TERMS } from './types.ts';

/**
 * Step 4, explain: one line per session, German and English, built from the two strongest scoring terms.
 * Plain templates (core has no i18n library); the app shows the text in the person's language.
 */

export const WEEKDAYS: I18nText[] = [
  { de: 'Montag', en: 'Monday' },
  { de: 'Dienstag', en: 'Tuesday' },
  { de: 'Mittwoch', en: 'Wednesday' },
  { de: 'Donnerstag', en: 'Thursday' },
  { de: 'Freitag', en: 'Friday' },
  { de: 'Samstag', en: 'Saturday' },
  { de: 'Sonntag', en: 'Sunday' },
];

const AREAS: Record<BodyArea, I18nText> = {
  neck: { de: 'Nacken', en: 'neck' },
  'hand-wrist': { de: 'Hände und Handgelenke', en: 'hands and wrists' },
  'low-back': { de: 'unteren Rücken', en: 'lower back' },
  knee: { de: 'Knie', en: 'knees' },
};

export const CATEGORIES: Record<ActivityCategory, I18nText> = {
  cycling: { de: 'Radfahren', en: 'cycling' },
  strength: { de: 'Krafttraining', en: 'strength training' },
  hiit: { de: 'HIIT', en: 'HIIT' },
  mobility: { de: 'Mobilität', en: 'mobility' },
  endurance: { de: 'Ausdauer', en: 'endurance' },
  swimming: { de: 'Schwimmen', en: 'swimming' },
  climbing: { de: 'Klettern', en: 'climbing' },
  combat: { de: 'Kampfsport', en: 'martial arts' },
  dance: { de: 'Tanzen', en: 'dancing' },
  ball: { de: 'Ballsport', en: 'ball sports' },
  snow: { de: 'Wintersport', en: 'winter sports' },
  water: { de: 'Wassersport', en: 'water sports' },
  other: { de: 'weitere Sportarten', en: 'other sports' },
};

const join = (parts: string[], and: string) =>
  parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;

/** Kilometres may have decimals, written the way the language does. */
export const amountText = (n: number): I18nText => ({ de: String(n).replace('.', ','), en: String(n) });

function goalPhrase(goal: WeeklyGoal, amount: number, name: I18nText | undefined): I18nText {
  const after = amountText(amount);
  const unit =
    goal.kind === 'minutes'
      ? { de: ' Min.', en: ' min' }
      : goal.kind === 'distance'
        ? { de: ' km', en: ' km' }
        : { de: '', en: '' };
  return {
    de: `zählt für dein Wochenziel (${name ? `${name.de}: ` : ''}${after.de} von ${goal.target}${unit.de})`,
    en: `counts toward your weekly goal (${name ? `${name.en}: ` : ''}${after.en} of ${goal.target}${unit.en})`,
  };
}

function complementPhrase(c: Candidate, ctx: ScoreContext): I18nText | undefined {
  const need = openNeeds(ctx).find((n) => n.candidates.some((a) => a.id === c.activity.id));
  const rule = need && ctx.rules.find((r) => r.id === need.ruleId);
  if (!need || rule?.part !== 'complement') return undefined;
  const doneIds = [...ctx.week.profile.hobbies, ...ctx.week.done.flatMap((d) => (d.activity ? [d.activity.id] : []))];
  const triggerId = rule.data.forActivityIds.find((id) => doneIds.includes(id));
  const trigger: ActivityType | undefined = ctx.catalogue.find((a) => a.id === triggerId);
  const name = trigger?.name ?? { de: 'deinem Training', en: 'your training' };
  if (need.need === 'bone-loading')
    return { de: `belastet die Knochen als Ausgleich zu ${name.de}`, en: `adds bone loading next to ${name.en}` };
  const areas = need.focusAreas;
  if (areas.length === 0) return { de: `Ausgleich zu ${name.de}`, en: `balances ${name.en}` };
  return {
    de: `Ausgleich zu ${name.de} für ${join(
      areas.map((a) => AREAS[a].de),
      'und',
    )}`,
    en: `balances ${name.en} for ${join(
      areas.map((a) => AREAS[a].en),
      'and',
    )}`,
  };
}

/** What the session does for the goal in front (#320), in the words of the page about it. */
function aimPhrase(part: AimPart, ctx: ScoreContext): I18nText {
  const own = ctx.week.profile.aim?.name;
  if (part.id === 'sport')
    return own
      ? { de: `für dein Ziel „${own}“`, en: `for your goal "${own}"` }
      : {
          de: 'bringt dich deinem Ziel näher',
          en: 'brings you closer to your goal',
        };
  if (!own && ctx.week.profile.aim?.kind === 'sport')
    return { de: 'bringt Kraft für dein Ziel', en: 'brings strength for your goal' };
  const what = { endurance: { de: 'Ausdauer', en: 'endurance' }, strength: { de: 'Kraft', en: 'strength' } }[part.id];
  return {
    de: `bringt ${what.de} für dein Ziel „${own ?? 'Fitter werden'}“`,
    en: `brings ${what.en} for your goal "${own ?? 'Get fitter'}"`,
  };
}

/** Why this one of the things the person likes: it waited longest, or simply that they like it. */
function likedPhrase(c: Candidate, ctx: ScoreContext): I18nText | undefined {
  const { profile, turns } = ctx.week;
  if (c.origin !== 'hobby' || !profile.hobbies.includes(c.activity.id)) return undefined;
  const others = profile.hobbies.some((h) => h !== c.activity.id && (turns.get(h) ?? 0) > 0);
  return others && !turns.get(c.activity.id)
    ? { de: 'war zuletzt nicht dran', en: 'has not had its turn lately' }
    : { de: 'gehört zu deinen Lieblingen', en: 'one of your favourites' };
}

function phrase(t: ScoreTerm, c: Candidate, ctx: ScoreContext, before: ProfileWeek): I18nText | undefined {
  switch (t.term) {
    case 'programme': {
      const p = c.programme;
      if (!p) return undefined;
      const n = before.done.filter((d) => d.programmeId === p.id).length + 1;
      return { de: `Tag ${n} von ${p.daysPerWeek} in „${p.name}“`, en: `day ${n} of ${p.daysPerWeek} in "${p.name}"` };
    }
    case 'path': {
      const f = ctx.pathFocus;
      if (!f) return undefined;
      return {
        de: `Schritt ${f.step} von ${f.steps} in „${f.pathName.de}“`,
        en: `step ${f.step} of ${f.steps} in "${f.pathName.en}"`,
      };
    }
    case 'together': {
      const names = (c.withProfileIds ?? []).map((id) => ctx.names?.get(id) ?? id);
      return { de: `zusammen mit ${join(names, 'und')}`, en: `together with ${join(names, 'and')}` };
    }
    case 'complement':
      return complementPhrase(c, ctx);
    case 'aim': {
      const part = fillsAim(c.activity, ctx);
      return part && aimPhrase(part, ctx);
    }
    case 'habit': {
      const day = WEEKDAYS[dayIndexOf(c.start)]!;
      return isHabit(ctx.week, c.activity.id, c.start)
        ? { de: `wie zuletzt am ${day.de}`, en: `on ${day.en} as before` }
        : undefined;
    }
    case 'goalFit': {
      const goal = unmetGoals(ctx.week).find((g) => counts(g, c.activity));
      if (!goal) return undefined;
      const after = roundAmount(progress(goal, before.done) + goalAmount(goal, c));
      return goalPhrase(goal, after, goalName(goal, ctx.catalogue, CATEGORIES));
    }
    case 'variety':
      return { de: 'bringt Abwechslung in die Woche', en: 'adds variety to your week' };
    case 'balance':
    case 'room':
      // Only ranks activities against each other; the other terms say what the session is good for.
      return undefined;
    case 'own':
      return likedPhrase(c, ctx);
    case 'membership':
      return { de: 'mit deiner Mitgliedschaft', en: 'covered by your membership' };
    case 'spread':
      return t.value === 1 ? { de: 'gut über die Woche verteilt', en: 'well spread over the week' } : undefined;
    case 'rhythm':
      // Only what suits the person is a reason; "not a bad time" is none.
      return t.value === 1 ? { de: 'klappt bei dir meistens', en: 'usually works for you' } : undefined;
    case 'distance':
      return travelTo(c.place, c.workBreak) === 0 ? { de: 'ohne Anfahrt', en: 'no travel' } : undefined;
  }
}

/** "Krafttag 1 von 2 (WHO)" while the week has fewer strength days than the WHO recommends. */
function strengthPhrase(ctx: ScoreContext, before: ProfileWeek): I18nText | undefined {
  const min = adultWeeklyTarget(ctx.rules)?.strengthDaysMin;
  const done = strengthDays(before, ctx.rules);
  if (min === undefined || done >= min) return undefined;
  return {
    de: `Krafttag ${done + 1} von ${min}, wie die WHO empfiehlt`,
    en: `strength day ${done + 1} of ${min}, as the WHO recommends`,
  };
}

/** True, but they say little: only when nothing better is left, the first ones first. */
const WEAK: readonly Term[] = ['own', 'variety', 'spread', 'membership', 'distance'];

/**
 * The "why" line. The reasons come from the week as it was when the session was picked (`ctx`), the counts ("2 of 3")
 * from the sessions before it in the whole week (`all`), so they go up from Monday to Sunday.
 */
export function explain(
  c: Candidate,
  terms: readonly ScoreTerm[],
  ctx: ScoreContext,
  all: ProfileWeek = ctx.week,
): I18nText {
  const before = { ...all, done: all.done.filter((d) => d.start < c.start) };
  // A goal in plain sessions stands on top of the week already, so counting toward it is the last thing worth saying.
  const goal = unmetGoals(ctx.week).find((g) => counts(g, c.activity));
  const plain = goal?.kind === 'sessions' && !isNamed(goal);
  const rank = ({ term }: ScoreTerm) =>
    term === 'aim' ? -2 : term === 'goalFit' ? (plain ? WEAK.length : -1) : WEAK.indexOf(term);
  const ranked = [...terms]
    .filter((t) => t.weighted > 0)
    .sort((a, b) => rank(a) - rank(b) || b.weighted - a.weighted || TERMS.indexOf(a.term) - TERMS.indexOf(b.term));
  const phrases: I18nText[] = [];
  for (const t of ranked) {
    const p = phrase(t, c, ctx, before);
    if (p) phrases.push(p);
    if (phrases.length === 2) break;
  }
  // A built-in workout names its template and, while the week lacks strength days, says which one this is.
  const strength = c.workout ? strengthPhrase(ctx, before) : undefined;
  const forAim = ranked[0]?.term === 'aim';
  if (strength) phrases.splice(forAim ? 1 : 0, phrases.length, ...[strength, ...phrases].slice(0, forAim ? 1 : 2));
  // In a work break, that it fits there says more than the second reason.
  if (c.workBreak) phrases.splice(1, 1, { de: 'passt in deine Arbeitspause', en: 'fits your work break' });
  const day = WEEKDAYS[dayIndexOf(c.start)]!;
  const name = c.planDay ? { de: c.planDay.name, en: c.planDay.name } : (c.workout?.template.name ?? c.activity.name);
  const de = phrases.map((p) => p.de).join(', ');
  const en = phrases.map((p) => p.en).join(', ');
  const step = c.workout?.step?.journeyName;
  const own = step
    ? { de: ` Beginnt mit deinem Schritt aus „${step.de}“.`, en: ` Starts with your step from "${step.en}".` }
    : { de: '', en: '' };
  const forGoal = c.workout?.forGoal;
  if (forGoal) {
    own.de += forGoal === 1 ? ' Eine Übung ist für dein Ziel.' : ` ${forGoal} Übungen sind für dein Ziel.`;
    own.en += forGoal === 1 ? ' One exercise is for your goal.' : ` ${forGoal} exercises are for your goal.`;
  }
  return {
    de: (de ? `${name.de} am ${day.de}: ${de}.` : `${name.de} am ${day.de}.`) + own.de,
    en: (en ? `${name.en} on ${day.en}: ${en}.` : `${name.en} on ${day.en}.`) + own.en,
  };
}

/** German dates as people write them (23.11.2026); English keeps ISO, which reads the same everywhere. */
export function formatDate(date: IsoDate): I18nText {
  const [y, m, d] = date.split('-');
  return { de: `${d}.${m}.${y}`, en: date };
}
