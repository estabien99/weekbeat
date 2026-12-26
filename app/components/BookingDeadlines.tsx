import { useTranslation } from 'react-i18next';
import type { Id, Lang, Place, PlannedSession } from '../../core/index.ts';
import { localeOf } from '../format.ts';
import { sessionName } from '../sessionName.ts';

/** When a class starts or can still be cancelled: "Do., 12:30". */
function useWhen() {
  const { i18n } = useTranslation();
  const fmt = new Intl.DateTimeFormat(localeOf((i18n.resolvedLanguage ?? 'de') as Lang), { weekday: 'short' });
  return (iso: string) => `${fmt.format(new Date(`${iso.slice(0, 10)}T12:00`))}, ${iso.slice(11, 16)}`;
}

/** What a booked class says about itself: until when it can be cancelled, as long as that is possible (#203). */
export function BookingLine({ s, nowIso }: { s: PlannedSession; nowIso: string }) {
  const { t } = useTranslation();
  const when = useWhen();
  const until = s.booking?.cancelBy;
  if (!until || until < nowIso || s.status !== 'accepted') return null;
  return <p className="small">{t('booking.until', { when: when(until) })}</p>;
}

/** The way to the place's own booking page; Weekbeat books and cancels nothing. */
export function BookingLink({ place }: { place: Place | undefined }) {
  const { t } = useTranslation();
  if (!place?.bookingUrl) return null;
  return (
    <a className="btn" href={place.bookingUrl} target="_blank" rel="noopener noreferrer">
      {t('booking.page', { name: place.name })}
    </a>
  );
}

/** Heute, on the day the deadline of a booked class ends: until when, where to cancel, and that coming needs nothing. */
export function BookingDeadlines({
  sessions,
  places,
  nowIso,
  onCancelled,
}: {
  sessions: readonly PlannedSession[];
  places: readonly Place[];
  nowIso: string;
  onCancelled: (id: Id) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const when = useWhen();
  const due = sessions
    .filter((s) => s.status === 'accepted' && s.booking?.cancelBy)
    .filter((s) => s.booking!.cancelBy!.startsWith(nowIso.slice(0, 10)) && s.booking!.cancelBy! >= nowIso)
    .sort((a, b) => a.booking!.cancelBy!.localeCompare(b.booking!.cancelBy!));
  return due.map((s) => {
    const place = places.find((p) => p.id === s.placeId);
    const name = sessionName(s, lang);
    return (
      <section key={s.id} className="card" aria-labelledby={`deadline-${s.id}`}>
        <h3 id={`deadline-${s.id}`}>{t('booking.today', { time: s.booking!.cancelBy!.slice(11, 16) })}</h3>
        <p>{[name, when(s.start), place?.name].filter(Boolean).join(' · ')}</p>
        <p className="muted small">{t('booking.todayHint')}</p>
        <div className="actions">
          <BookingLink place={place} />
          <button
            type="button"
            className="ghost"
            aria-label={t('booking.cancelledLabel', { name })}
            onClick={() => onCancelled(s.id)}
          >
            {t('booking.cancelled')}
          </button>
        </div>
      </section>
    );
  });
}
