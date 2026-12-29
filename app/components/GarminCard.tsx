import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Id, Lang, Profile } from '../../core/index.ts';
import { IntervalsError, intervalsIcu } from '../../connectors/intervals-icu/intervalsIcu.ts';
import {
  CLIENT_ID,
  allowDistance,
  deleteGarminActivities,
  disconnectGarmin,
  garminStatus,
  peekRedirect,
  clearRedirect,
  startConnect,
  setAutoSync,
  syncGarmin,
  type SyncSummary,
} from '../garmin.ts';
import { localeOf } from '../format.ts';
import { ConfirmRemove } from './ConfirmRemove.tsx';
import { UnsortedCard } from './UnsortedCard.tsx';
import { who } from '../person.ts';

/**
 * Settings → Garmin activities via intervals.icu (#128). Each person connects their own intervals.icu account after
 * agreeing to the health-data processing; synced activities count like logged sessions and merge with check-ins.
 */
export function GarminCard({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const redirect = peekRedirect();
  const [personId, setPersonId] = useState<Id | undefined>(
    redirect?.kind === 'connected' ? redirect.profileId : profiles[0]?.id,
  );
  const person = profiles.find((p) => p.id === personId) ?? profiles[0];
  // null when the person never connected; undefined only while loading.
  const status = useLiveQuery(async () => (person ? await garminStatus(person.id) : null), [person?.id]);
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(redirect?.kind === 'error' ? t(`garmin.errors.${redirect.reason}`) : '');
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const autoSynced = useRef(false);

  const describe = (s: SyncSummary) => {
    const parts = [t('garmin.synced', { count: s.added })];
    if (s.unsorted > 0) parts.push(t('garmin.unsorted', { count: s.unsorted }));
    if (s.unavailable > 0) parts.push(t('garmin.unavailable', { count: s.unavailable }));
    return parts.join(' ');
  };

  const sync = async (profileId: Id) => {
    setError('');
    setMessage('');
    setWorking(true);
    try {
      setMessage(describe(await syncGarmin(profileId, new Date())));
    } catch (e) {
      setError(t(`garmin.errors.${e instanceof IntervalsError ? e.reason : 'network'}`));
    } finally {
      setWorking(false);
    }
  };

  // Back from intervals.icu: show the card and fetch the activities once.
  useEffect(() => {
    if (!redirect) return;
    card.current?.scrollIntoView({ block: 'start' });
    clearRedirect();
    if (redirect.kind === 'connected' && !autoSynced.current) {
      autoSynced.current = true;
      void sync(redirect.profileId);
    }
    // Runs once for the redirect it was mounted with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!person) return null;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(localeOf(lang), {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  const connected = Boolean(status?.state.accessToken);
  const permission = intervalsIcu.permissions[0]!;

  const connect = async () => {
    setError('');
    setWorking(true);
    try {
      await startConnect(person.id, new Date());
    } catch (e) {
      setError(t(`garmin.errors.${e instanceof IntervalsError ? e.reason : 'network'}`));
      setWorking(false);
    }
  };
  const addDistance = async () => {
    await allowDistance(person.id, new Date());
    await sync(person.id);
  };
  const disconnect = async () => {
    setError('');
    const r = await disconnectGarmin(person.id, false);
    setConsent(false);
    setMessage(t(r.revoked ? 'garmin.disconnected' : 'garmin.disconnectedLocal', { ...who(person) }));
  };
  // Recordings that wait for an answer are on the device too (#259).
  const stored = (status?.activities ?? 0) + (status?.state.unsorted?.length ?? 0);
  const removeActivities = async () => {
    const n = await deleteGarminActivities(person.id);
    setConfirmDelete(false);
    setMessage(t('garmin.deleted', { count: n, ...who(person) }));
  };

  return (
    <div className="card garmin-card" ref={card}>
      <h3>{t('garmin.title')}</h3>
      <p>{t('garmin.intro')}</p>
      {profiles.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-person`}>{t('garmin.person')}</label>
          <select
            id={`${id}-person`}
            value={person.id}
            onChange={(e) => {
              setPersonId(e.target.value);
              setConsent(false);
              setConfirmDelete(false);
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
      {connected && status ? (
        <>
          <p>
            {t('garmin.connectedAs', { athlete: status.state.athleteName || '–' })}{' '}
            {status.state.syncedAt
              ? t('garmin.lastSync', { when: date(status.state.syncedAt), count: status.activities })
              : ''}
          </p>
          {!status.state.distance && (
            <div className="subcard">
              <p>{t('garmin.distanceConsent', { ...who(person) })}</p>
              <button type="button" disabled={working} onClick={() => void addDistance()}>
                {t('garmin.addDistance')}
              </button>
            </div>
          )}
          <label className="choice">
            <input
              type="checkbox"
              checked={status.state.auto === true}
              onChange={(e) => void setAutoSync(person.id, e.target.checked, new Date())}
            />
            <span>{t('garmin.auto')}</span>
          </label>
          <div className="actions">
            <button type="button" disabled={working} onClick={() => void sync(person.id)}>
              {working ? t('garmin.syncing') : t('garmin.syncNow')}
            </button>
            <button type="button" className="ghost" disabled={working} onClick={() => void disconnect()}>
              {t('garmin.disconnect')}
            </button>
          </div>
        </>
      ) : !CLIENT_ID ? (
        <p className="muted">{t('garmin.notAvailable')}</p>
      ) : (
        <>
          <details className="garmin-how">
            <summary>{t('garmin.howTitle')}</summary>
            <p>{t('garmin.how')}</p>
          </details>
          <div className="consent">
            <p>
              <strong>{t('garmin.sendsTitle')}</strong> {permission.sends[lang]}
            </p>
            <label className="choice">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>{t('garmin.consent', { ...who(person) })}</span>
            </label>
          </div>
          <div className="actions">
            <button type="button" disabled={!consent || working} onClick={() => void connect()}>
              {t('garmin.connect')}
            </button>
          </div>
        </>
      )}
      {status?.state.unsorted?.[0] && (
        <UnsortedCard
          key={status.state.unsorted[0].sourceRef}
          profile={person}
          recording={status.state.unsorted[0]}
          onDone={setMessage}
        />
      )}
      {stored > 0 && !confirmDelete && (
        <div className="actions">
          <button type="button" className="ghost" onClick={() => setConfirmDelete(true)}>
            {t('garmin.delete', { count: stored })}
          </button>
        </div>
      )}
      {confirmDelete && (
        <ConfirmRemove
          text={t('garmin.deleteConfirm', { count: stored, ...who(person) })}
          onYes={removeActivities}
          onNo={() => setConfirmDelete(false)}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      <p className="muted small">{t('garmin.kept')}</p>
    </div>
  );
}
