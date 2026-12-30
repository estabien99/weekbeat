import { useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import type { Profile } from '../../core/index.ts';
import { GoogleCalendarError } from '../../connectors/google-calendar/googleCalendar.ts';
import { newGoogleCalendar, sendOrSignIn, startGoogle, type GoogleStatus } from '../googleCalendar.ts';
import { meHash } from '../mePages.ts';
import { useGoogleStatus } from '../useGoogleStatus.ts';
import { AddToCalendar } from './AddToCalendar.tsx';

/** How the calendar stands to the plan, and the one tap that brings it up to date. */
export function GoogleSync({ profile, status }: { profile: Profile; status: GoogleStatus }) {
  const { t } = useTranslation();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const gone = status.state.auto === false;

  const run = async (what: () => Promise<void>) => {
    setError('');
    setWorking(true);
    try {
      await what();
    } catch (e) {
      setError(t(`google.errors.${e instanceof GoogleCalendarError ? e.reason : 'network'}`));
    } finally {
      setWorking(false);
    }
  };
  const send = () => run(() => sendOrSignIn(profile.id, new Date()));

  return (
    <>
      <p role="status">
        {t(gone ? 'google.gone' : status.waiting > 0 ? 'google.waiting' : 'google.upToDate', { count: status.waiting })}
      </p>
      {gone ? (
        <div className="actions">
          <button
            type="button"
            disabled={working}
            onClick={() =>
              void run(async () => {
                await newGoogleCalendar(profile.id);
                await sendOrSignIn(profile.id, new Date());
              })
            }
          >
            {t('google.newCalendar')}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={working}
            onClick={() => void run(() => startGoogle(profile.id, new Date(), { chooseAccount: true }))}
          >
            {t('google.otherAccount')}
          </button>
        </div>
      ) : (
        status.waiting > 0 && (
          <>
            <div className="actions">
              <button type="button" disabled={working} onClick={() => void send()}>
                {t(working ? 'google.sending' : 'google.send')}
              </button>
            </div>
            {!status.live && <p className="muted small">{t('google.signIn')}</p>}
          </>
        )
      )}
      {error && !gone && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** The state of the connection as a card of its own. `onlyWaiting`: only when it needs the person (Heute). */
export function GoogleCalendarNote({ profile, onlyWaiting = false }: { profile: Profile; onlyWaiting?: boolean }) {
  const { t } = useTranslation();
  const status = useGoogleStatus(profile);
  if (!status) return null;
  if (onlyWaiting && (status.live || (status.waiting === 0 && status.state.auto !== false))) return null;
  return (
    <section className="card" aria-labelledby="google-note">
      <h3 id="google-note">{t('google.title')}</h3>
      <GoogleSync profile={profile} status={status} />
      <p className="small">
        <a href={meHash('connect')}>{t('google.settings')}</a>
      </p>
    </section>
  );
}

/** Week and week change: the connected Google Calendar, or else the calendar file to add by hand. */
export function IntoCalendar({ profile, ...file }: { profile: Profile } & ComponentProps<typeof AddToCalendar>) {
  const status = useGoogleStatus(profile);
  if (status === undefined) return null;
  return status ? <GoogleCalendarNote profile={profile} /> : <AddToCalendar {...file} />;
}
