import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Id, Lang, Profile } from '../../core/index.ts';
import {
  NEW_LIST_LINK,
  homeAssistant,
  importLink,
  parseAddress,
} from '../../connectors/home-assistant/homeAssistant.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import {
  confirmHomeAssistant,
  disconnectHomeAssistant,
  haStateId,
  sendHaTest,
  startHomeAssistant,
  syncHomeAssistant,
} from '../homeAssistant.ts';

type Tested = 'no' | 'sent' | 'missing';

/**
 * Settings → reminders through Home Assistant (#318). First the address, then three steps in Home Assistant with a
 * test message at the end; only when the person says that it arrived does Weekbeat send sessions by itself.
 */
export function HomeAssistantCard({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [personId, setPersonId] = useState<Id | undefined>(profiles[0]?.id);
  const person = profiles.find((p) => p.id === personId) ?? profiles[0];
  // null when the person never started; undefined only while loading.
  const state = useLiveQuery(
    async () => (person ? ((await db.connectors.get(haStateId(person.id))) ?? null) : null),
    [person?.id],
  );
  const [typed, setTyped] = useState('');
  const [tested, setTested] = useState<Tested>('no');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!person || state === undefined) return null;
  const clear = () => {
    setError('');
    setMessage('');
  };
  const home = state?.address?.startsWith('http:') ?? false;

  const start = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    const r = parseAddress(typed);
    if ('error' in r) return setError(t(`homeAssistant.errors.${r.error}`));
    // The Android app opens no unencrypted addresses.
    if (r.home && import.meta.env.VITE_NATIVE === '1') return setError(t('homeAssistant.errors.app'));
    setTested('no');
    await startHomeAssistant(person.id, r.address, new Date());
  };
  const copy = async () => {
    clear();
    try {
      await navigator.clipboard.writeText(state!.hookId!);
      setMessage(t('homeAssistant.copied'));
    } catch {
      setError(t('homeAssistant.errors.copy'));
    }
  };
  const run = async (job: () => Promise<void>) => {
    clear();
    setWorking(true);
    try {
      await job();
    } finally {
      setWorking(false);
    }
  };
  const test = () =>
    run(async () => {
      if (await sendHaTest(person.id)) {
        setTested('sent');
        setMessage(t('homeAssistant.testSent'));
      } else {
        setTested('no');
        setError(t(home ? 'homeAssistant.errors.unreachableHome' : 'homeAssistant.errors.unreachable'));
      }
    });
  const confirm = () =>
    run(async () => {
      await confirmHomeAssistant(person.id, new Date());
      setTested('no');
      setMessage(t('homeAssistant.on'));
    });
  const resend = () => run(() => syncHomeAssistant(new Date(), { force: true }));
  const stop = () =>
    run(async () => {
      const connected = state?.auto === true;
      const emptied = await disconnectHomeAssistant(person.id);
      setTyped('');
      setTested('no');
      if (connected) setMessage(t(emptied ? 'homeAssistant.disconnected' : 'homeAssistant.disconnectedLocal'));
    });

  const testButton = (
    <button type="button" className={state?.auto ? 'ghost' : undefined} disabled={working} onClick={() => void test()}>
      {t('homeAssistant.test')}
    </button>
  );
  return (
    <div className="card ha-card">
      <h3>{t('homeAssistant.title')}</h3>
      <p>{t('homeAssistant.intro')}</p>
      {profiles.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-person`}>{t('homeAssistant.person')}</label>
          <select
            id={`${id}-person`}
            value={person.id}
            onChange={(e) => {
              setPersonId(e.target.value);
              setTyped('');
              setTested('no');
              clear();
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
      {!state?.address ? (
        <form className="stack" onSubmit={(e) => void start(e)}>
          <p>
            <strong>{t('homeAssistant.sendsTitle')}</strong> {homeAssistant.permissions[0]!.sends[lang]}{' '}
            {t('homeAssistant.sendsMore')}
          </p>
          <div className="field">
            <label htmlFor={`${id}-address`}>{homeAssistant.settings[0]!.label[lang]}</label>
            <p className="muted small" id={`${id}-hint`}>
              {t('homeAssistant.addressHint')}
            </p>
            <input
              id={`${id}-address`}
              value={typed}
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={`${id}-hint`}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <div className="actions">
            <button type="submit">{t('homeAssistant.next')}</button>
          </div>
        </form>
      ) : state.auto ? (
        <>
          <p>
            {state.syncedAt
              ? t('homeAssistant.lastSent', {
                  address: state.address,
                  when: new Intl.DateTimeFormat(localeOf(lang), {
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date(state.syncedAt)),
                })
              : t('homeAssistant.notYet', { address: state.address })}
          </p>
          {state.sendFailed && !working && <p className="error">{t('homeAssistant.failed')}</p>}
          <div className="actions">
            <button type="button" disabled={working} onClick={() => void resend()}>
              {t('homeAssistant.sendNow')}
            </button>
            {testButton}
            <button type="button" className="ghost" disabled={working} onClick={() => void stop()}>
              {t('homeAssistant.disconnect')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{t('homeAssistant.steps')}</p>
          <ol className="stack">
            <li>
              <a href={NEW_LIST_LINK} target="_blank" rel="noopener noreferrer">
                {t('homeAssistant.stepList')}
              </a>
              <br />
              <span className="muted small">{t('homeAssistant.stepListHint')}</span>
            </li>
            <li>
              <a href={importLink(lang)} target="_blank" rel="noopener noreferrer">
                {t('homeAssistant.stepImport')}
              </a>
              <br />
              <span className="muted small">{t('homeAssistant.stepImportHint')}</span>
            </li>
            <li>
              <div className="stack">
                <div className="field">
                  <label htmlFor={`${id}-key`}>{t('homeAssistant.stepKey')}</label>
                  <input id={`${id}-key`} readOnly value={state.hookId} onFocus={(e) => e.target.select()} />
                </div>
                <div className="actions">
                  <button type="button" className="ghost" onClick={() => void copy()}>
                    {t('homeAssistant.copy')}
                  </button>
                </div>
              </div>
            </li>
          </ol>
          {home && <p className="muted">{t('homeAssistant.homeOnly')}</p>}
          <div className="actions">
            {testButton}
            <button type="button" className="ghost" disabled={working} onClick={() => void stop()}>
              {t('homeAssistant.cancel')}
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="ok">
        {message}
      </p>
      {state && !state.auto && tested === 'sent' && (
        <div className="actions">
          <button type="button" disabled={working} onClick={() => void confirm()}>
            {t('homeAssistant.arrived')}
          </button>
          <button
            type="button"
            className="ghost"
            disabled={working}
            onClick={() => {
              clear();
              setTested('missing');
            }}
          >
            {t('homeAssistant.notArrived')}
          </button>
        </div>
      )}
      <div role="status">{state && !state.auto && tested === 'missing' && <p>{t('homeAssistant.help')}</p>}</div>
      <p className="muted small">{t('homeAssistant.kept')}</p>
    </div>
  );
}
