import type { TFunction } from 'i18next';
import {
  fansOf,
  gameEnabled,
  gameState,
  mergedSessions,
  weekHistory,
  type Badge,
  type Fan,
  type FanId,
  type IsoDate,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../knowledge/index.ts';
import { badgesFrom, type BadgeData } from './badges.ts';
import { humourOf } from './humour.ts';
import { isPlain } from './plain.ts';

/** The audience (#395) is there unless somebody turned it off. */
export const hasAudience = (profile: Pick<Profile, 'audience'>): boolean => profile.audience !== false;
/** Fans speak in the person's tone and are silent with humour off. */
export const fansTalk = (profile: Pick<Profile, 'audience' | 'humour'>): boolean =>
  hasAudience(profile) && humourOf(profile) !== 'off';

/** Counts days, so that what takes turns never hangs on the weekday. */
export const dayNumber = (d: IsoDate): number => Math.round(Date.parse(`${d}T00:00Z`) / 86_400_000);

export const audienceOf = (profile: Profile, data: Pick<BadgeData, 'logs' | 'planned' | 'sets'>, today: IsoDate) =>
  fansOf({ profile, ...data, catalogue: activityCatalogue, today });

/** One line of a list; the same number always gives the same one. */
const turn = (t: TFunction, key: string, n: number, values: Record<string, unknown>): string => {
  const lines = t(key, { returnObjects: true, ...values }) as unknown as string[];
  return lines[n % lines.length]!;
};

/** "Körpergewichtstraining, moderat" as somebody would say it: without what stands behind a comma or in brackets. */
export const spoken = (name: string): string => name.replace(/\s*[,(].*$/u, '');

/** Who speaks after the `n`th session, and what: every fan has a turn before one speaks again, with another line. */
export function comment(
  t: TFunction,
  profile: Profile,
  fans: readonly Fan[],
  n: number,
  activity: string,
): { id: FanId; text: string } | undefined {
  if (!fansTalk(profile)) return undefined;
  const tone = humourOf(profile);
  const values = { activity: spoken(activity) };
  if (isPlain(profile)) return { id: 'gerda', text: turn(t, `fans.plain.${tone}`, n, values) };
  const { id } = fans[n % fans.length]!;
  return { id, text: turn(t, `fans.lines.${id}.${tone}`, Math.floor(n / fans.length), values) };
}

export interface News {
  /** The sessions so far, today's included. */
  count: number;
  /** The activity of the last session of today. */
  activityTypeId: string;
  /** Today's session brought the week's goal. */
  goal: boolean;
  fans: Fan[];
  /** Who came since the session before today. */
  arrived: Fan[];
  badges: Badge[];
}

/** What a day with a session brought; nothing on a day without one. In the plain mode neither fans nor badges. */
export function newsOfToday(profile: Profile, data: BadgeData, today: IsoDate): News | undefined {
  const own = data.logs.filter((l) => l.profileId === profile.id && l.start.slice(0, 10) <= today);
  const sessions = mergedSessions(own, data.planned);
  const last = sessions.at(-1);
  if (!last?.primary.start.startsWith(today)) return undefined;
  const before =
    sessions
      .filter((s) => s.primary.start < today)
      .at(-1)
      ?.primary.start.slice(0, 10) ?? '';
  const met = (logs: typeof own) =>
    weekHistory({
      profile,
      logs,
      planned: data.planned,
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      today,
    }).weeks.at(-1)!.status === 'met';
  const plain = isPlain(profile);
  const fans = hasAudience(profile) && !plain ? audienceOf(profile, data, today) : [];
  const state = gameEnabled(profile, data.gameMode)
    ? gameState({
        profile,
        gameMode: data.gameMode,
        logs: data.logs,
        planned: data.planned,
        catalogue: activityCatalogue,
        rules: knowledgeRules,
        today,
      })
    : null;
  return {
    count: sessions.length,
    activityTypeId: last.primary.activityTypeId,
    goal: met(own) && !met(own.filter((l) => !l.start.startsWith(today))),
    fans,
    arrived: fans.filter((f) => f.on && f.on > before),
    badges: state ? badgesFrom(profile, data, state, today).badges.filter((b) => b.earnedAt.startsWith(today)) : [],
  };
}
