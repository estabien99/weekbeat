import { useTranslation } from 'react-i18next';
import { instrumentOf, type Instrument, type Lang, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { type AimPartWeek } from '../aimWeek.ts';
import { weekdayNames } from '../format.ts';
import { isPlain } from '../plain.ts';
import { sessionName } from '../sessionName.ts';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

/** Sessions named per part; the week below has them all. */
const SHOWN = 3;
const PLACE = { endurance: 'bass', strength: 'drums' } as const satisfies Record<string, Instrument>;

/** What the goal asks of this week, and which sessions bring it (#320). What is missing is open, never late. */
export function AimParts({ parts, profile }: { parts: readonly AimPartWeek[]; profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  if (parts.length === 0) return null;
  const day = (iso: string) => short[(new Date(`${iso}T12:00`).getDay() + 6) % 7];
  return (
    <ul className="aim-parts" aria-label={t('aim.week')}>
      {parts.map((p) => {
        const sport = activityCatalogue.find((a) => a.id === p.activityTypeId);
        const place = p.id === 'sport' ? instrumentOf(sport!) : PLACE[p.id];
        const met = p.done >= p.target;
        const open = p.done + p.planned < p.target;
        const name = (b: AimPartWeek['by'][number]) =>
          b.session
            ? sessionName(b.session, lang)
            : activityCatalogue.find((a) => a.id === b.activityTypeId)!.name[lang];
        const says = [
          ...p.by
            .slice(0, SHOWN)
            .map((b) => t(b.done ? 'aim.part.did' : 'aim.part.on', { name: name(b), day: day(b.on) })),
          ...(p.by.length > SHOWN ? [`+${p.by.length - SHOWN}`] : []),
          ...(open ? [t(p.by.length > 0 ? 'aim.part.more' : 'aim.part.open')] : []),
        ];
        return (
          <li key={p.id} className={met ? 'met' : open ? 'open' : undefined}>
            <InstrumentIcon place={place} plain={isPlain(profile)} />
            <span>
              <strong>{sport?.name[lang] ?? t(`aim.part.${p.id}`)}</strong> <span>{says.join(', ')}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
