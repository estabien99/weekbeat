import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Id, Lang, Profile } from '../../core/index.ts';
import { IcalError } from '../../connectors/ical/ical.ts';
import { calendarStatus, importCalendar, removeCalendar } from '../calendar.ts';
import { localeOf } from '../format.ts';
import { who } from '../person.ts';

/**
 * Settings → calendar (#124). Each person imports their own calendar (.ics file or pasted text); only busy times are
 * kept and the planner plans around them. Nothing is sent anywhere.
 */
export function CalendarCard({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [personId, setPersonId] = useState<Id | undefined>(profiles[0]?.id);
  const person = profiles.find((p) => p.id === personId) ?? profiles[0];
  // null without an import; undefined only while loading.
  const status = useLiveQuery(async () => (person ? await calendarStatus(person.id) : null), [person?.id]);
  const [text, setText] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  if (!person) return null;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  // `until` is the exclusive end (Monday 00:00); people read "up to" as the last day included.
  const lastDay = (iso: string) => date(new Date(Date.parse(iso) - 1).toISOString());

  const run = async (calendar: string) => {
    setError('');
    setMessage('');
    setWorking(true);
    try {
      const r = await importCalendar(person.id, calendar, new Date());
      setText('');
      setMessage(
        t('calendar.imported', { count: r.blocks, ...who(person), until: lastDay(r.until) }) +
          (r.truncated ? ` ${t('calendar.truncated')}` : ''),
      );
    } catch (e) {
      setError(t(`calendar.errors.${e instanceof IcalError ? e.reason : 'not-ical'}`));
    } finally {
      setWorking(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  const remove = async () => {
    await removeCalendar(person.id);
    setError('');
    setMessage(t('calendar.removed', who(person)));
  };

  return (
    <div className="card calendar-card">
      <h3>{t('calendar.title')}</h3>
      <p>{t('calendar.intro')}</p>
      {profiles.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-person`}>{t('calendar.person')}</label>
          <select
            id={`${id}-person`}
            value={person.id}
            onChange={(e) => {
              setPersonId(e.target.value);
              setMessage('');
              setError('');
            }}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {status && (
        <p>
          {status.state
            ? t('calendar.status', {
                count: status.blocks,
                until: lastDay(status.state.until ?? status.state.enabledAt),
                imported: date(status.state.importedAt ?? status.state.enabledAt),
              })
            : t('calendar.restored', { count: status.blocks, until: lastDay(status.lastEnd!) })}
        </p>
      )}
      <details className="calendar-how">
        <summary>{t('calendar.howTitle')}</summary>
        <p>{t('calendar.how')}</p>
        <p>{t('calendar.secret')}</p>
      </details>
      <div className="actions">
        <label className={`button${status ? ' ghost' : ''}`} aria-disabled={working || undefined}>
          {status ? t('calendar.reimport') : t('calendar.chooseFile')}
          <input
            ref={fileInput}
            type="file"
            accept=".ics,text/calendar"
            className="sr-only"
            disabled={working}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void f.text().then(run);
            }}
          />
        </label>
        {status && (
          <button type="button" className="ghost" onClick={() => void remove()}>
            {t('calendar.remove')}
          </button>
        )}
      </div>
      <details>
        <summary>{t('calendar.pasteTitle')}</summary>
        <div className="field">
          <label htmlFor={`${id}-text`}>{t('calendar.pasteLabel')}</label>
          <textarea
            id={`${id}-text`}
            rows={4}
            value={text}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <button type="button" disabled={working || !text.trim()} onClick={() => void run(text)}>
          {t('calendar.importText')}
        </button>
      </details>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      <p className="muted small">{t('calendar.kept')}</p>
    </div>
  );
}
