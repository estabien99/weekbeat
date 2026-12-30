import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, Lang, PlannedSession } from '../../core/index.ts';
import { writeCalendar, type CalendarEntry } from '../../connectors/ical/icalWrite.ts';
import { saveTextFile } from '../saveFile.ts';
import { sessionName } from '../sessionName.ts';
import { REMIND } from '../remind.ts';
import { GOOGLE_CLIENT_ID } from '../googleCalendar.ts';
import { meHash } from '../mePages.ts';

const KEY = 'weekbeat.remind';

function storedRemind(): number {
  try {
    const n = Number(localStorage.getItem(KEY) ?? 60);
    return REMIND.some((r) => r === n) ? n : 60;
  } catch {
    return 60;
  }
}

/**
 * Puts planned sessions into the person's own calendar (#197) as a file, with a reminder each. The app sends nothing
 * and does not know what happens to the file, so it says that later changes don't follow.
 */
export function AddToCalendar({
  sessions,
  short = [],
  placeName,
}: {
  /** What still lies ahead; without any there is nothing to offer. */
  sessions: readonly PlannedSession[];
  /** Short breaks and exercises planned for a day (#288). */
  short?: readonly CalendarEntry[];
  placeName: (id?: Id) => string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [remind, setRemind] = useState(storedRemind);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  if (sessions.length + short.length === 0) return null;

  const choose = (min: number) => {
    setRemind(min);
    setStatus(null);
    try {
      localStorage.setItem(KEY, String(min));
    } catch {
      // Without storage the choice lasts until the page is left.
    }
  };
  const save = async () => {
    const entries = [
      ...sessions.map((s) => ({
        id: s.id,
        title: sessionName(s, lang),
        start: s.start.slice(0, 16),
        durationMin: s.durationMin,
        place: placeName(s.placeId),
      })),
      ...short,
    ].sort((a, b) => a.start.localeCompare(b.start));
    const text = writeCalendar(entries, { now: new Date(), ...(remind > 0 ? { remindMin: remind } : {}) });
    try {
      const result = await saveTextFile(`weekbeat-${entries[0]!.start.slice(0, 10)}.ics`, text, 'text/calendar');
      setStatus(result === 'saved' ? { ok: true, text: t('toCalendar.saved') } : null);
    } catch {
      setStatus({ ok: false, text: t('toCalendar.failed') });
    }
  };
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t('toCalendar.title')}</h3>
      {sessions.length > 0 && <p className="muted">{t('toCalendar.text', { count: sessions.length })}</p>}
      {short.length > 0 && <p className="muted">{t('toCalendar.short', { count: short.length })}</p>}
      <div className="field">
        <label htmlFor={`${id}-remind`}>{t('toCalendar.remind')}</label>
        <select id={`${id}-remind`} value={remind} onChange={(e) => choose(Number(e.target.value))}>
          {REMIND.map((min) => (
            <option key={min} value={min}>
              {t(`toCalendar.before.${min}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="actions">
        <button type="button" className="ghost" onClick={() => void save()}>
          {t('toCalendar.save')}
        </button>
      </div>
      <p role={status && !status.ok ? 'alert' : 'status'} className={status && !status.ok ? 'error' : 'ok'}>
        {status?.text}
      </p>
      <p className="muted small">{t('toCalendar.hint')}</p>
      {GOOGLE_CLIENT_ID && (
        <p className="small">
          <a href={meHash('connect')}>{t('google.offer')}</a>
        </p>
      )}
    </section>
  );
}
