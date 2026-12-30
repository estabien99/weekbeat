import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { instrumentOf, type Instrument, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import type { AimPartWeek, WeekEntry } from '../aimWeek.ts';
import { weekdayNames } from '../format.ts';
import { isPlain } from '../plain.ts';
import { sessionName } from '../sessionName.ts';
import { shortName } from '../shortName.ts';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

/** Sessions named per part; the week below has them all. */
const SHOWN = 3;
const PLACE = { endurance: 'bass', strength: 'drums' } as const satisfies Record<string, Instrument>;

/** What the goal asks of this week, and which sessions bring it (#320). What is missing is open, never late. */
export function AimParts({
  parts,
  beside,
  homeless,
  profile,
}: {
  parts: readonly AimPartWeek[];
  /** What else the week has. */
  beside: readonly WeekEntry[];
  /** The sport the goal is about has no place yet, so it can't be planned. */
  homeless: boolean;
  profile: Profile;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  if (parts.length === 0) return null;
  const activity = (id: string) => activityCatalogue.find((a) => a.id === id)!;
  const nameOf = (e: WeekEntry) =>
    shortName(e.session ? sessionName(e.session, lang) : activity(e.activityTypeId).name[lang]);
  /** One entry per sport: how often it is done and the days that are ahead. */
  const names = (list: readonly WeekEntry[], own?: string) => {
    const all = [...new Set(list.map(nameOf))].map((name) => {
      const es = list.filter((e) => nameOf(e) === name);
      const done = es.filter((e) => e.done).length;
      const days = es.filter((e) => !e.done).map((e) => short[(new Date(`${e.on}T12:00`).getDay() + 6) % 7]!);
      const when = [...(done > 0 ? [t('aim.part.did', { count: done })] : []), ...days].join(', ');
      return name === own ? when : `${name} (${when})`;
    });
    return [...all.slice(0, SHOWN), ...(all.length > SHOWN ? [`+${all.length - SHOWN}`] : [])];
  };
  const line = (key: string, place: Instrument, label: string, says: readonly ReactNode[]) => (
    <li key={key}>
      <InstrumentIcon place={place} plain={isPlain(profile)} />
      <span>
        <strong>{label}</strong> <span>{says.flatMap((x, i) => (i > 0 ? [', ', x] : [x]))}</span>
      </span>
    </li>
  );
  return (
    <ul className="aim-parts" aria-label={t('aim.week')}>
      {parts.map((p) => {
        const sport = p.activityTypeId ? activity(p.activityTypeId) : undefined;
        const own = sport && shortName(sport.name[lang]);
        const open = p.done + p.planned < p.target;
        return line(p.id, p.id === 'sport' ? instrumentOf(sport!) : PLACE[p.id], own ?? t(`aim.part.${p.id}`), [
          ...names(p.by, own),
          ...(!open
            ? []
            : sport && homeless
              ? [
                  <a key="place" href="#/orte">
                    {t('aim.part.place')}
                  </a>,
                ]
              : p.full && p.by.length > 0
                ? []
                : [t(p.full ? 'aim.part.full' : p.by.length > 0 ? 'aim.part.more' : 'aim.part.open')]),
        ]);
      })}
      {beside.length > 0 &&
        line('beside', instrumentOf(activity(beside[0]!.activityTypeId)), t('aim.part.beside'), names(beside))}
    </ul>
  );
}
