import type { TFunction } from 'i18next';
import { isMix, type ConnectorState, type Lang, type Profile, type TimeWindow } from '../core/index.ts';
import { GOOGLE_CALENDAR_ID } from '../connectors/google-calendar/googleCalendar.ts';
import { HA_ID } from '../connectors/home-assistant/homeAssistant.ts';
import { ICAL_ID } from '../connectors/ical/ical.ts';
import { INTERVALS_ID } from '../connectors/intervals-icu/intervalsIcu.ts';
import { OPEN_METEO_ID } from '../connectors/open-meteo/openMeteo.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { oneOfEach, recordName } from './families.ts';
import { localeOf, weekdayNames } from './format.ts';
import { shortName } from './shortName.ts';

/** What stands behind each row of the settings, in the person's words, so nobody has to open a page to see it. */

/** Names shown before "and 2 more". */
const SHOWN = 3;

function cutList(t: TFunction, names: readonly string[]): string[] {
  // One name more says as much as "and 1 more".
  const cut = names.length > SHOWN + 1 ? SHOWN : names.length;
  return [...names.slice(0, cut), ...(cut < names.length ? [t('me.value.more', { count: names.length - cut })] : [])];
}

export const listText = (t: TFunction, lang: Lang, names: readonly string[]): string =>
  new Intl.ListFormat(localeOf(lang), { type: 'conjunction' }).format(cutList(t, names));

export const goalText = (t: TFunction, { goals }: Pick<Profile, 'goals'>): string =>
  isMix(goals)
    ? t('band.summary', { count: goals.length })
    : goals[0]
      ? t('profile.goalSummary', { count: goals[0].target, kind: t(`profile.goalKinds.${goals[0].kind}`) })
      : t('aim.open');

/** What the person does, what they want more of first; what rests right now is left out. */
export function sportsText(t: TFunction, lang: Lang, profile: Pick<Profile, 'hobbies' | 'activityMix'>): string {
  const amount = (id: string) => profile.activityMix?.find((m) => m.activityTypeId === id)?.amount;
  const names = oneOfEach(activityCatalogue.filter((a) => profile.hobbies.includes(a.id) && amount(a.id) !== 'off'))
    .sort((a, b) => Number(amount(b.id) === 'more') - Number(amount(a.id) === 'more'))
    .map((a) => shortName(recordName(a)[lang]));
  // Some names have a comma of their own ("Bahnenschwimmen, locker").
  return names.length > 0 ? cutList(t, names).join(' · ') : t('me.value.noSports');
}

export function timesText(
  t: TFunction,
  lang: Lang,
  windows: readonly Pick<TimeWindow, 'day'>[],
  fixedDates: number,
): string {
  const names = weekdayNames(lang, 'short');
  const days = [...new Set(windows.map((w) => w.day))].sort((a, b) => a - b).map((d) => names[d - 1]!);
  return [
    days.length === 7 ? t('me.value.everyDay') : days.length > 0 ? days.join(', ') : t('me.value.noTimes'),
    ...(fixedDates > 0 ? [t('me.value.fixed', { count: fixedDates })] : []),
  ].join(' · ');
}

export const sessionsText = (t: TFunction, p: Pick<Profile, 'level' | 'preferredSessionMin' | 'autoPlan'>): string =>
  [
    t(`profile.levels.${p.level}`),
    p.preferredSessionMin !== undefined
      ? t('profile.sessionMinSummary', { count: p.preferredSessionMin })
      : t('profile.sessionMinAuto'),
    ...(p.autoPlan ? [t('profile.autoPlanOn')] : []),
  ].join(' · ');

const CONNECTIONS = [
  [INTERVALS_ID, 'garmin'],
  [GOOGLE_CALENDAR_ID, 'google'],
  [ICAL_ID, 'calendar'],
  [OPEN_METEO_ID, 'weather'],
  [HA_ID, 'home'],
] as const;

/** What this person has connected; the weather is for the whole household. */
export function connectedText(
  t: TFunction,
  lang: Lang,
  states: readonly Pick<ConnectorState, 'id' | 'accessToken' | 'tokenUntil'>[],
  profileId: string,
): string {
  const names = CONNECTIONS.filter(([id, name]) =>
    states.some(
      (s) =>
        (s.id === id || s.id === `${id}:${profileId}`) &&
        // These two keep a row after the access was withdrawn or while it is still being set up.
        (name === 'garmin' ? !!s.accessToken : name === 'google' ? !!s.tokenUntil : true),
    ),
  ).map(([, name]) => t(`me.value.connected.${name}`));
  return names.length > 0 ? listText(t, lang, names) : t('me.value.notConnected');
}
