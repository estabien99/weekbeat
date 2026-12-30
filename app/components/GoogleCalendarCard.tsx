import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, Lang, Profile } from '../../core/index.ts';
import { GoogleCalendarError, googleCalendar } from '../../connectors/google-calendar/googleCalendar.ts';
import {
  DEFAULT_REMIND,
  GOOGLE_CLIENT_ID,
  clearGoogleRedirect,
  disconnectGoogle,
  peekGoogleRedirect,
  setGoogleRemind,
  startGoogle,
} from '../googleCalendar.ts';
import { who } from '../person.ts';
import { REMIND } from '../remind.ts';
import { ConfirmRemove } from './ConfirmRemove.tsx';
import { useGoogleStatus } from '../useGoogleStatus.ts';
import { GoogleSync } from './GoogleCalendarNote.tsx';

/**
 * Settings → Google Calendar (#317). Each person connects their own Google account after agreeing to what is sent; from
 * then on the plan's sessions stand in a calendar of their own there. Not shown in builds without a client id.
 */
export function GoogleCalendarCard({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [redirect] = useState(peekGoogleRedirect);
  const [personId, setPersonId] = useState<Id | undefined>(redirect?.profileId ?? profiles[0]?.id);
  const person = profiles.find((p) => p.id === personId) ?? profiles[0];
  const status = useGoogleStatus(person);
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(redirect?.kind === 'error' ? t(`google.errors.${redirect.reason}`) : '');
  const card = useRef<HTMLDivElement>(null);

  // Back from Google: show the card once.
  useEffect(() => {
    if (!redirect) return;
    card.current?.scrollIntoView({ block: 'start' });
    clearGoogleRedirect();
  }, [redirect]);

  if (!GOOGLE_CLIENT_ID || !person) return null;

  const run = async (what: () => Promise<void>) => {
    setError('');
    setMessage('');
    setWorking(true);
    try {
      await what();
    } catch (e) {
      setError(t(`google.errors.${e instanceof GoogleCalendarError ? e.reason : 'network'}`));
    } finally {
      setWorking(false);
    }
  };
  const disconnect = (withCalendar: boolean) =>
    run(async () => {
      setConfirm(false);
      const { revoked } = await disconnectGoogle(person.id, withCalendar);
      setConsent(false);
      setMessage(
        t(withCalendar ? 'google.disconnectedAll' : revoked ? 'google.disconnected' : 'google.disconnectedLocal'),
      );
    });

  return (
    <div className="card google-card" ref={card}>
      <h3>{t('google.title')}</h3>
      {!status && <p>{t('google.intro')}</p>}
      {profiles.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-person`}>{t('google.person')}</label>
          <select
            id={`${id}-person`}
            value={person.id}
            onChange={(e) => {
              setPersonId(e.target.value);
              setConsent(false);
              setConfirm(false);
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
      <details>
        <summary>{t('google.howTitle')}</summary>
        <p>{t('google.how')}</p>
      </details>
      {status ? (
        <>
          <GoogleSync key={person.id} profile={person} status={status} />
          <div className="field">
            <label htmlFor={`${id}-remind`}>{t('toCalendar.remind')}</label>
            <select
              id={`${id}-remind`}
              value={status.state.remindMin ?? DEFAULT_REMIND}
              onChange={(e) => void setGoogleRemind(person.id, Number(e.target.value))}
            >
              {REMIND.map((min) => (
                <option key={min} value={min}>
                  {t(`toCalendar.before.${min}`)}
                </option>
              ))}
            </select>
          </div>
          {confirm ? (
            <ConfirmRemove
              text={t('google.deleteConfirm')}
              onYes={() => disconnect(true)}
              onNo={() => setConfirm(false)}
            />
          ) : (
            <div className="actions">
              <button type="button" className="ghost" disabled={working} onClick={() => void disconnect(false)}>
                {t('google.disconnect')}
              </button>
              {/* Deleting the calendar needs a key that still works. */}
              {status.live && status.state.calendarId && (
                <button type="button" className="ghost" disabled={working} onClick={() => setConfirm(true)}>
                  {t('google.disconnectAll')}
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        status === null && (
          <>
            <div className="consent">
              <p>
                <strong>{t('google.sendsTitle')}</strong> {googleCalendar.permissions[0]!.sends[lang]}
              </p>
              <label className="choice">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{t('google.consent', { ...who(person) })}</span>
              </label>
            </div>
            <div className="actions">
              <button
                type="button"
                disabled={!consent || working}
                onClick={() => void run(() => startGoogle(person.id, new Date(), { consent: true }))}
              >
                {t('google.connect')}
              </button>
            </div>
          </>
        )
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      <p className="muted small">{t('google.kept')}</p>
    </div>
  );
}
