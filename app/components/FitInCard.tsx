import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyReplan,
  correctLog,
  correctable,
  editSession,
  fitIn,
  setSessionStatus,
  toIsoDate,
  weekOf,
  type FitOffer,
  type Id,
  type Lang,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { stepOf } from '../aimWeek.ts';
import { helpsGoal, weekBars } from '../brings.ts';
import { db } from '../db.ts';
import { sameFamily } from '../families.ts';
import { endTime, localeOf } from '../format.ts';
import { modeOf } from '../mode.ts';
import { loadPlanInput } from '../planInput.ts';
import { sessionName } from '../sessionName.ts';
import { useStartEnd } from '../useStartEnd.ts';
import { StartEnd } from './StartEnd.tsx';

/**
 * Something spontaneous was planned or logged: what of the week could make room. Simple asks one question, smart shows
 * the best offer with its reason and the others, and by hand nothing is asked until the person wants to adjust. Only a
 * tap changes the week, and it can be undone.
 */
export function FitInCard({
  profile,
  addedId,
  nowIso,
  recordedBy,
  quiet: onlyIfUseful = false,
  onTaken,
  onUndoAdd,
  onClose,
}: {
  profile: Profile;
  addedId: Id;
  nowIso: string;
  /** The device that recorded it, as it has to be named. */
  recordedBy?: string;
  /** Shows nothing while there is nothing worth changing (the person is not waiting for an answer). */
  quiet?: boolean;
  /** One of the offers was taken. */
  onTaken?: () => void;
  /** Takes the session itself out again; without it, that is not offered. */
  onUndoAdd?: () => Promise<void>;
  /** `answered` when the person said what should make room, or that nothing should. */
  onClose: (answered: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const mode = modeOf(profile);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<{ text: string; before: PlannedSession[]; added: Id[]; safe: boolean }>();
  const [undone, setUndone] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const found = useLiveQuery(async () => {
    const log = await db.loggedActivities.get(addedId);
    // Merged with a recording of the same outing, that one stands for both.
    const added =
      (await db.plannedSessions.get(addedId)) ??
      (log?.mergedIntoId ? await db.loggedActivities.get(log.mergedIntoId) : log);
    if (!added) return undefined;
    const weekStart = toIsoDate(weekOf(new Date(`${added.start.slice(0, 10)}T12:00`))[0]!);
    const input = await loadPlanInput(weekStart, nowIso);
    const bars = weekBars(profile, weekStart, nowIso.slice(0, 10), { logs: input.logs, sessions: input.anchors });
    const fit = fitIn(input, {
      profileId: profile.id,
      addedId: added.id,
      now: nowIso,
      same: sameFamily,
      helps: (s) =>
        helpsGoal(profile, bars, s.activityTypeId) ||
        (profile.aim?.kind === 'skill' && !!s.workout?.exerciseIds.some(stepOf(profile.aim.journeyId))),
    });
    return fit && { added, fit };
  }, [addedId, nowIso, profile]);
  const ready = !!found;
  useEffect(() => {
    // An answer to what the person just did takes the focus; a card that turned up by itself does not.
    if (ready && !recordedBy) heading.current?.focus();
  }, [ready, recordedBy]);
  if (!found) return null;
  const { added, fit } = found;

  const day = (iso: string) =>
    new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(new Date(`${iso.slice(0, 10)}T12:00`));
  const name = sessionName(added, lang);
  const take = async (o: FitOffer) => {
    const before = [o.session, ...(o.kind === 'swap' ? [o.drops] : [])];
    if (o.kind === 'swap') await setSessionStatus(db, o.drops.id, 'skipped');
    await applyReplan(db, { replaces: o.session.id, ...(o.kind === 'instead' ? {} : { session: o.to }) }, 'moved');
    const gone = { name: sessionName(o.session, lang), day: day(o.session.start) };
    onTaken?.();
    setDone({
      before,
      safe: !(o.kind === 'instead' && o.costs),
      added: o.kind === 'instead' ? [] : [o.to.id],
      text:
        o.kind === 'instead'
          ? t('fit.did.instead', gone)
          : t('fit.did.move', { ...gone, day: day(o.to.start), time: o.to.start.slice(11, 16) }),
    });
  };
  const undo = async () => {
    if (!done) return;
    await db.transaction('rw', db.plannedSessions, async () => {
      await db.plannedSessions.bulkDelete(done.added);
      await db.plannedSessions.bulkPut(done.before);
    });
    setDone(undefined);
    setUndone(true);
  };
  const why = (o: FitOffer): string => {
    const other = { added: name };
    // The week can't do without it, so it only moves.
    if (o.kind === 'move' && fit.sessions > fit.goal && !fit.offers.some((x) => x.kind === 'instead'))
      return t('fit.why.needed');
    if (o.kind !== 'instead') return t(`fit.why.${o.kind}`, other);
    if (o.costs) return t('fit.why.costs');
    return o.part && o.reason !== 'same' && o.reason !== 'twin'
      ? t(`fit.why.part.${o.part}`, other)
      : t(`fit.why.${o.reason}`);
  };
  const title = (o: FitOffer) => {
    const what = { name: sessionName(o.session, lang), day: day(o.session.start) };
    return t(
      `fit.option.${o.kind}`,
      o.kind === 'instead' ? what : { ...what, day: day(o.to.start), time: o.to.start.slice(11, 16) },
    );
  };
  const ask = (o: FitOffer) =>
    t(`fit.ask.${o.kind}`, {
      name: sessionName(o.session, lang),
      day: day(o.kind === 'move' ? o.to.start : o.session.start),
      to: o.kind === 'swap' ? day(o.to.start) : '',
    });

  const best = fit.suggest ? fit.offers[0] : undefined;
  const quiet = fit.usual || !best;
  const over = fit.sessions > fit.goal;
  if (onlyIfUseful && !done && !undone && (mode === 'hand' ? !over || fit.offers.length === 0 : quiet)) return null;
  const planned = 'status' in added;
  const head = planned
    ? t('fit.saved', { name, day: day(added.start) })
    : recordedBy
      ? t('fit.recorded', { name, day: day(added.start) })
      : t('fit.logged', { name });
  const count = over && <p>{t('fit.count', { count: fit.sessions, goal: fit.goal })}</p>;
  const offers = fit.offers.slice(0, 3);
  const keep = (
    <button type="button" className="ghost" onClick={() => onClose(true)}>
      {t('fit.keep')}
    </button>
  );
  const list = (
    <ul className="offers">
      {offers.map((o) => (
        <li key={`${o.kind} ${o.session.id}`}>
          <button
            type="button"
            className={o === best && mode === 'smart' ? undefined : 'ghost'}
            onClick={() => void take(o)}
          >
            <span className="offer-title">{title(o)}</span>
            <span className="offer-detail">
              {why(o)}
              {o === best && mode === 'smart' && !!profile.aim && ` ${t('fit.keepsGoal')}`}
            </span>
          </button>
        </li>
      ))}
      <li>{keep}</li>
    </ul>
  );

  return (
    <section className="card fit-card" aria-labelledby="fit-title">
      <h3 id="fit-title" ref={heading} tabIndex={-1}>
        {head}
      </h3>
      {recordedBy && <p className="muted small">{recordedBy}</p>}
      {onUndoAdd && !done && (
        <AddedTimes key={`${added.start} ${added.durationMin}`} added={added} nowIso={nowIso} onRemove={onUndoAdd} />
      )}
      {done || undone ? (
        <>
          <p role="status">{done ? done.text : t('fit.undone')}</p>
          {done && mode === 'smart' && !!profile.aim && done.safe && (
            <p className="muted small">{t('fit.keepsGoal')}</p>
          )}
          <div className="actions">
            {done && (
              <button type="button" className="ghost" onClick={() => void undo()}>
                {t('fit.undo')}
              </button>
            )}
            <button type="button" onClick={() => onClose(true)}>
              {t('fit.ok')}
            </button>
          </div>
        </>
      ) : open ? (
        <>
          <p>{t('fit.choose')}</p>
          {list}
        </>
      ) : mode === 'hand' || quiet ? (
        <>
          {mode === 'hand' ? count : null}
          <p>{t(over ? 'fit.ontop' : 'fit.fits')}</p>
          <div className="actions">
            <button type="button" onClick={() => onClose(false)}>
              {t('fit.ok')}
            </button>
            {mode !== 'simple' && offers.length > 0 && (
              <button type="button" className="ghost" onClick={() => setOpen(true)}>
                {t('fit.adjust')}
              </button>
            )}
          </div>
        </>
      ) : mode === 'simple' ? (
        <>
          {count}
          <p>
            <strong>{ask(best)}</strong> {why(best)}
          </p>
          <div className="actions">
            <button type="button" onClick={() => void take(best)}>
              {t(best.kind === 'instead' ? 'fit.yes' : best.kind === 'move' ? 'fit.yesMove' : 'fit.yesSwap')}
            </button>
            {keep}
          </div>
        </>
      ) : (
        <>
          {count}
          <p>{t('fit.choose')}</p>
          {list}
        </>
      )}
    </section>
  );
}

/** When it is, with the usual time and length filled in by Weekbeat: both can be changed, or all of it taken out. */
function AddedTimes({
  added,
  nowIso,
  onRemove,
}: {
  added: PlannedSession | LoggedActivity;
  nowIso: string;
  onRemove: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState('');
  const from = added.start.slice(11, 16);
  const times = useStartEnd(from, added.durationMin);
  const planned = 'status' in added;
  const save = async () => {
    const start = `${added.start.slice(0, 10)}T${times.time}`;
    if (times.problem || (!planned && start > nowIso)) {
      setError(t(times.problem ?? 'errors.future'));
      return;
    }
    const change = { activityTypeId: added.activityTypeId, start, durationMin: times.duration! };
    await (planned ? editSession(db, added.id, change) : correctLog(db, added.id, change));
    setChanging(false);
  };
  // A recording it was merged with stays as the watch saw it.
  const fixed = !planned && !correctable(added);
  return (
    <>
      <p>{t('fit.at', { from, to: endTime(added.start, added.durationMin), count: added.durationMin })}</p>
      {changing && <StartEnd times={times} onChange={() => setError('')} />}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions fit-times">
        {!fixed && (
          <button
            type="button"
            className={changing ? undefined : 'quiet'}
            onClick={() => (changing ? void save() : setChanging(true))}
          >
            {t(changing ? 'common.save' : 'fit.time')}
          </button>
        )}
        <button type="button" className="quiet" onClick={() => void onRemove()}>
          {t('fit.out')}
        </button>
      </div>
    </>
  );
}
