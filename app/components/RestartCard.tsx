import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isAppointment,
  breakSince,
  startRestart,
  toIsoDate,
  weekOf,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { db } from '../db.ts';
import { localIso, stillToCome } from '../otherWeek.ts';
import { beyondRestart, declineRestart, restartDeclined, restartSteps } from '../restart.ts';
import { TakeOutStep } from './TakeOutStep.tsx';

/**
 * Back after a break (#230): Heute offers to start small and get back to the usual week step by step. An offer only: it
 * says nothing about what was missed, and "as usual" makes it go away for this break.
 */
export function RestartCard({
  profile,
  now,
  onSaved,
}: {
  profile: Profile;
  now: Date;
  onSaved: (text: string) => void;
}) {
  const { t } = useTranslation();
  const today = toIsoDate(now);
  const days = weekOf(now);
  const monday = toIsoDate(days[0]!);
  const end = toIsoDate(new Date(days[6]!.getFullYear(), days[6]!.getMonth(), days[6]!.getDate() + 1));
  const logs = useLiveQuery(
    () => db.loggedActivities.where('[profileId+start]').between([profile.id, ''], [profile.id, '\uffff']).toArray(),
    [profile.id],
  );
  const [declined, setDeclined] = useState<string>();
  const [out, setOut] = useState<{ planned: PlannedSession[]; suggested: string[] }>();
  if (!logs) return null;

  if (out)
    return (
      <TakeOutStep
        id="restart-title"
        {...out}
        onDone={(text) => {
          setOut(undefined);
          onSaved(text);
        }}
      />
    );
  const since = breakSince(profile, logs, today);
  if (!since || since === declined || restartDeclined(profile.id, since)) return null;

  const { steps, usual } = restartSteps(profile, today);
  const nextMonday = end;
  const weekName = (week: string) =>
    week === monday ? t('restart.this') : week === nextMonday ? t('restart.next') : t('restart.afterNext');
  const amount = (n: number | undefined, words: string) =>
    n === undefined ? words : t('restart.sessions', { count: n });

  const start = async () => {
    const rows = await db.plannedSessions
      .where('[profileId+start]')
      .between([profile.id, monday], [profile.id, end])
      .toArray();
    const coming = stillToCome(rows, localIso(now));
    const suggested = beyondRestart(
      profile,
      today,
      logs.filter((l) => l.start >= monday),
      coming,
    );
    const planned = coming.filter((s) => !isAppointment(s));
    // Only a goal in sessions says how many are too many; with others the person looks through what is planned.
    const ask = suggested.length > 0 || (usual === undefined && planned.length > 0);
    if (ask) setOut({ planned, suggested });
    await startRestart(db, profile.id, today);
    if (!ask) onSaved(t('restart.saved'));
  };

  return (
    <section className="card restart" aria-labelledby="restart-title">
      <h3 id="restart-title">{t('restart.title')}</h3>
      <p>{t('restart.text')}</p>
      <ol className="restart-weeks">
        {steps.map((s) => (
          <li key={s.week}>
            <span>{weekName(s.week)}</span>
            <strong>{amount(s.sessions, t(s.lighter === true ? 'restart.half' : 'restart.some'))}</strong>
          </li>
        ))}
        <li>
          <span>{t('restart.then')}</span>
          <strong>{amount(usual, t('restart.usual'))}</strong>
        </li>
      </ol>
      <div className="actions">
        <button type="button" onClick={() => void start()}>
          {t('restart.start')}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            declineRestart(profile.id, since);
            setDeclined(since);
          }}
        >
          {t('restart.no')}
        </button>
      </div>
    </section>
  );
}
