import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAvailability,
  isoWeekday,
  toIsoDate,
  weekOf,
  windowsOfWeek,
  type IsoDate,
  type Journey,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { SessionEditor } from './SessionEditor.tsx';

/** Before the first step in the water (#230): learn with someone, where a lifeguard is, and where the steps come from. */
export function PoolNote({ journey }: { journey: Journey }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <>
      <p>{t('journey.pool.tip')}</p>
      <p>
        <strong>{t('journey.pool.safe')}</strong>
      </p>
      <details className="journey-choose">
        <summary>{t('journey.pool.sources')}</summary>
        <ul>
          {knowledgeRules
            .filter((r) => journey.ruleIds.includes(r.id))
            .map((r) => (
              <li key={r.id}>
                {r.summary[lang]}{' '}
                <a href={r.source.url} target="_blank" rel="noopener noreferrer">
                  {t('journey.pool.source')}
                  <span className="sr-only">
                    : {r.source.title} {t('common.newTab')}
                  </span>
                </a>
              </li>
            ))}
        </ul>
      </details>
    </>
  );
}

/** A day in the water is a session like any other; it opens the editor with swimming chosen. */
export function PoolWeek({ profile, today }: { profile: Profile; today: IsoDate }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const availability = useLiveQuery(() => getAvailability(db, profile.id), [profile.id]);
  const days = weekOf(new Date(`${today}T12:00`))
    .map(toIsoDate)
    .filter((d) => d >= today);
  const day = days[1] ?? today;
  const monday = toIsoDate(weekOf(new Date(`${day}T12:00`))[0]!);
  const free = windowsOfWeek(profile, availability?.windows ?? [], monday).find(
    (w) => w.day === isoWeekday(new Date(`${day}T12:00`)),
  );
  return (
    <div className="journey-week">
      <p className="muted">{t('journey.pool.planText')}</p>
      {open ? (
        <SessionEditor
          profile={profile}
          days={days}
          day={day}
          defaultTime={free?.from ?? '18:00'}
          activityId="swimming-laps"
          onCancel={() => setOpen(false)}
          onDone={(text) => {
            setOpen(false);
            setMessage(text);
          }}
        />
      ) : (
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setMessage('');
              setOpen(true);
            }}
          >
            {t('journey.pool.plan')}
          </button>
        </div>
      )}
      <p role="status" className="ok">
        {message}
      </p>
    </div>
  );
}
