import type { TFunction } from 'i18next';
import {
  goalCovers,
  isMix,
  usualRound,
  type Id,
  type Lang,
  type LoggedActivity,
  type Profile,
  type WeeklyGoal,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { hasDistance, kmText } from './distance.ts';
import { optionalNumber } from './memberships.ts';

/** One member of "Deine Band" (#210) while it is edited: fields as typed. */
export interface Member {
  /** "" for the whole week, "category:<id>" or "activity:<id>". */
  about: string;
  kind: WeeklyGoal['kind'];
  target: string;
  lead: boolean;
  /** Usual round, asked for kilometre goals. */
  km: string;
  min: string;
}

export const CATEGORY = 'category:';
export const ACTIVITY = 'activity:';
const WHOLE_WEEK = '';

export const aboutOf = (g: WeeklyGoal): string =>
  g.activityTypeIds?.[0] !== undefined
    ? ACTIVITY + g.activityTypeIds[0]
    : g.categories?.[0] !== undefined
      ? CATEGORY + g.categories[0]
      : WHOLE_WEEK;

/** What a member stands for, as a goal's filter. */
const filterOf = (about: string): Pick<WeeklyGoal, 'categories' | 'activityTypeIds'> =>
  about.startsWith(ACTIVITY)
    ? { activityTypeIds: [about.slice(ACTIVITY.length)] }
    : about.startsWith(CATEGORY)
      ? { categories: [about.slice(CATEGORY.length)] }
      : {};

export const activitiesOf = (about: string) =>
  about === WHOLE_WEEK ? [] : activityCatalogue.filter((a) => goalCovers(filterOf(about), a));

/** Kilometres make sense where every activity of the member covers ground. */
export const mayCountKm = (about: string): boolean => {
  const of = activitiesOf(about);
  return of.length > 0 && of.every((a) => hasDistance(a.id));
};

export function memberOf(g: WeeklyGoal, lang: Lang): Member {
  return {
    about: aboutOf(g),
    kind: g.kind,
    target: String(g.target),
    lead: !!g.lead,
    km: g.usual ? kmText(g.usual.distanceKm, lang) : '',
    min: g.usual ? String(g.usual.durationMin) : '',
  };
}

export const newMember = (about: string): Member => ({
  about,
  kind: 'sessions',
  target: '1',
  lead: false,
  km: '',
  min: '',
});

/** The goals as the form states them; a goal set elsewhere with a wider filter keeps it while its member stays. */
export function goalsOf(members: readonly Member[], before: readonly WeeklyGoal[]): WeeklyGoal[] {
  return members.map((m) => {
    const old = before.find((g) => aboutOf(g) === m.about);
    const filter = old
      ? {
          ...(old.categories ? { categories: old.categories } : {}),
          ...(old.activityTypeIds ? { activityTypeIds: old.activityTypeIds } : {}),
        }
      : filterOf(m.about);
    const km = optionalNumber(m.km);
    const min = optionalNumber(m.min);
    return {
      kind: m.kind,
      target: optionalNumber(m.target) ?? Number.NaN,
      ...filter,
      ...(m.lead ? { lead: true as const } : {}),
      ...(m.kind === 'distance' && (km !== undefined || min !== undefined)
        ? { usual: { distanceKm: km ?? Number.NaN, durationMin: min ?? Number.NaN } }
        : {}),
    };
  });
}

/**
 * A first band from what the person already does, for them to change: one member per activity (strength as one), as many
 * sessions in total as their week has now, the rest of them with the first, which leads. Nothing counts before saving.
 */
export function firstBand(profile: Profile): Member[] {
  const amount = (id: Id) => profile.activityMix?.find((m) => m.activityTypeId === id)?.amount;
  const liked = activityCatalogue
    .filter((a) => profile.hobbies.includes(a.id) && amount(a.id) !== 'off')
    .sort((a, b) => Number(amount(b.id) === 'more') - Number(amount(a.id) === 'more'));
  const abouts = [...new Set(liked.map((a) => (a.category === 'strength' ? `${CATEGORY}strength` : ACTIVITY + a.id)))];
  const total = profile.goals.find((g) => g.kind === 'sessions')?.target ?? 3;
  const members = abouts.slice(0, Math.max(1, total)).map(newMember);
  if (members[0]) {
    members[0].lead = true;
    members[0].target = String(total - members.length + 1);
  }
  return members;
}

export const bandOf = (profile: Profile, lang: Lang): Member[] =>
  isMix(profile.goals) ? profile.goals.map((g) => memberOf(g, lang)) : firstBand(profile);

/** The usual round Weekbeat already knows from the person's own logs. */
export function knownRound(profileId: Id, about: string, logs: readonly LoggedActivity[]) {
  for (const a of activitiesOf(about)) {
    const round = usualRound(profileId, a.id, {}, logs);
    if (round)
      return { distanceKm: Math.round(round.distanceKm * 10) / 10, durationMin: Math.round(round.durationMin) };
  }
  return undefined;
}

/** What a goal is about, in the person's words; undefined for the whole week. */
export function goalTitle(t: TFunction, lang: Lang, goal: WeeklyGoal): string | undefined {
  const names = [
    ...(goal.categories ?? []).map((c) => t(`activityCategories.${c}`, { defaultValue: c })),
    ...(goal.activityTypeIds ?? []).map((id) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id),
  ];
  return names.length > 0 ? names.join(', ') : undefined;
}
