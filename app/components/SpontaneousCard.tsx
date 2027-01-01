import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { startOn, toIsoDate, weekOf, type Id, type Lang, type PlannedSession, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { loadPlanInput } from '../planInput.ts';
import { sessionName } from '../sessionName.ts';
import { justEnded, notOver, plannedThat, putIn, quickSports, tickOff, type PutIn, type When } from '../spontaneous.ts';
import { usualLength } from '../usualLength.ts';
import { ActivityOptions } from './ActivityOptions.tsx';
import { FitInCard } from './FitInCard.tsx';
import { Segmented } from './ui/Segmented.tsx';

/** Stays the same function, so that only the first render moves the focus. */
const focusOnce = (el: HTMLElement | null) => el?.focus();

/**
 * Heute: "Spontan etwas vor?" (#381). One tap on a sport puts it in, with the usual time and length; both can be
 * changed on the card that follows, where the week may make room for it.
 */
export function SpontaneousCard({
  profile,
  nowIso,
  onAdded,
  onAnswered,
}: {
  profile: Profile;
  nowIso: string;
  /** What was just put in, while its card is open. */
  onAdded: (id: Id | undefined) => void;
  /** The person said what it means for the plan. */
  onAnswered: (id: Id) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState<When>('today');
  const [sport, setSport] = useState<Id>('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<PutIn & { name: string }>();
  const [already, setAlready] = useState<PlannedSession>();
  const [note, setNote] = useState('');
  const logs = useLiveQuery(() => db.loggedActivities.where('profileId').equals(profile.id).toArray(), [profile.id]);
  const sessions = useLiveQuery(() => db.plannedSessions.where('profileId').equals(profile.id).toArray(), [profile.id]);
  const now = new Date(nowIso);
  const nameOf = (id: Id) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id;

  const close = (text = '') => {
    flushSync(() => {
      setOpen(false);
      setWhen('today');
      setSport('');
      setAdded(undefined);
      setAlready(undefined);
      setNote(text);
    });
    onAdded(undefined);
    opener.current?.focus();
  };
  const undo = async () => {
    await added?.undo();
    close(t('fit.gone'));
  };

  if (added?.ticked)
    return (
      <section className="card fit-card" aria-labelledby="fit-title">
        <h3 id="fit-title" ref={focusOnce} tabIndex={-1}>
          {t('fit.ticked', { name: added.name })}
        </h3>
        <div className="actions">
          <button type="button" onClick={() => close()}>
            {t('fit.ok')}
          </button>
          <button type="button" className="ghost" onClick={() => void undo()}>
            {t('fit.undo')}
          </button>
        </div>
      </section>
    );
  if (added)
    return (
      <FitInCard
        profile={profile}
        addedId={added.id}
        nowIso={nowIso}
        onUndoAdd={undo}
        onClose={(answered) => {
          if (answered) onAnswered(added.id);
          close();
        }}
      />
    );
  if (!open)
    return (
      <div className="stack time-now">
        <button
          type="button"
          ref={opener}
          className="ghost"
          onClick={() => {
            flushSync(() => {
              setNote('');
              setOpen(true);
            });
            heading.current?.focus();
          }}
        >
          {t('fit.open')}
        </button>
        {note && (
          <p role="status" className="muted">
            {note}
          </p>
        )}
      </div>
    );
  if (!logs || !sessions) return null;

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const date = toIsoDate(when === 'tomorrow' ? tomorrow : now);
  const take = async (id: Id, again = false) => {
    // A second tap while the first is being saved would put it in twice.
    if (busy || !id) return;
    setBusy(true);
    try {
      const there = again ? undefined : plannedThat(sessions, id, date);
      if (there && when !== 'done') {
        setSport(id);
        setAlready(there);
        return;
      }
      let result: PutIn;
      if (there) result = await tickOff(db, there, now);
      else {
        const durationMin = usualLength(profile, id, logs, sessions);
        let start = justEnded(now, durationMin);
        if (when !== 'done') {
          const weekStart = toIsoDate(weekOf(new Date(`${date}T12:00`))[0]!);
          const time = startOn(await loadPlanInput(weekStart, nowIso), { profileId: profile.id, date, now: nowIso });
          start = `${date}T${when === 'today' ? notOver(time, now) : time}`;
        }
        result = await putIn(db, profile.id, { activityTypeId: id, start, durationMin }, when === 'done');
      }
      onAdded(result.id);
      setAdded({ ...result, name: there ? sessionName(there, lang) : nameOf(id) });
    } finally {
      setBusy(false);
    }
  };
  const all = [...activityCatalogue].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));

  return (
    <section className="card fit-card" aria-labelledby="spontaneous-title">
      <h3 id="spontaneous-title" ref={heading} tabIndex={-1}>
        {t('fit.title')}
      </h3>
      <Segmented
        label={t('fit.when')}
        options={(['today', 'tomorrow', 'done'] as const).map((value) => ({ value, text: t(`fit.${value}`) }))}
        value={when}
        onChange={(w) => {
          setWhen(w);
          setAlready(undefined);
        }}
      />
      {already ? (
        <>
          <p role="status">
            {t('fit.already', {
              name: sessionName(already, lang),
              when: t(`fit.${when}`).toLocaleLowerCase(lang),
              time: already.start.slice(11, 16),
            })}
          </p>
          <div className="actions">
            <button type="button" onClick={() => close()}>
              {t('fit.ok')}
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={() => void take(sport, true)}>
              {t('fit.again')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">{t(when === 'done' ? 'fit.tapDone' : 'fit.tap')}</p>
          <div className="actions" role="group" aria-label={t('fit.pick')}>
            {quickSports(profile, logs, sessions).map((id) => (
              <button key={id} type="button" disabled={busy} onClick={() => void take(id)}>
                {nameOf(id)}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor="spontaneous-sport">{t('fit.other')}</label>
            <select id="spontaneous-sport" value={sport} onChange={(e) => setSport(e.target.value)}>
              <option value="">{t('fit.pick')}</option>
              <ActivityOptions activities={all} hobbies={profile.hobbies} />
            </select>
          </div>
          <div className="actions">
            {sport && (
              <button type="button" disabled={busy} onClick={() => void take(sport)}>
                {t('fit.save')}
              </button>
            )}
            <button type="button" className="quiet" onClick={() => close()}>
              {t('common.cancel')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
