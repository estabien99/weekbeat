import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  dropBooked,
  endSick,
  isAppointment,
  setMeet,
  sickRestDays,
  sickReturn,
  startSick,
  toIsoDate,
  undoSick,
  type Lang,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { localIso } from '../otherWeek.ts';
import { sessionName } from '../sessionName.ts';
import { shareText } from '../shareText.ts';
import { SICK_AHEAD, addDays, beyondReturn, mondayOf, returnWeeks, wellChoices } from '../sick.ts';
import { BookingLink } from './BookingDeadlines.tsx';
import { StepHeading, TakeOutStep } from './TakeOutStep.tsx';

const REST_DAYS = sickRestDays(knowledgeRules);
const REST_RULE = knowledgeRules.find((r) => r.id === 'sick-rest')!;

/** Heute: one tap, nothing is asked (#388). */
export function SickButton({ profile, today, onTap }: { profile: Profile; today: string; onTap: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="stack time-now">
      <button
        type="button"
        className="ghost"
        onClick={() => {
          onTap();
          void startSick(db, profile.id, today);
        }}
      >
        {t('sick.open')}
      </button>
    </div>
  );
}

/** Somebody waits for an answer: a booked class, a date, or a friend who was asked. */
const withOthers = (s: PlannedSession) => isAppointment(s) || !!s.meet;

const Mark = ({ good }: { good: boolean }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
    <path
      d={good ? 'M7 12.5l3.5 3.5L17 8.5' : 'M8 8l8 8M16 8l-8 8'}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Heute while somebody is sick (#388): what is on hold, what is good and what is better left alone, when to ask a
 * doctor. The same for everyone: no questions about symptoms and no judgement of them.
 */
export function SickDay({
  profile,
  now,
  head,
  onSaved,
}: {
  profile: Profile;
  now: Date;
  /** The top of the page with this title. */
  head: (title: string) => ReactNode;
  onSaved: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const today = toIsoDate(now);
  const nowIso = localIso(now);
  const since = profile.sickSince!;
  const end = addDays(today, SICK_AHEAD);
  const [well, setWell] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) title.current?.focus();
  }, [well]);
  const data = useLiveQuery(async () => {
    const [sessions, places] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between([profile.id, today], [profile.id, end]).toArray(),
      db.places.toArray(),
    ]);
    return { sessions, places };
  }, [profile.id, today, end]);
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const dayName = (iso: string) =>
    iso.startsWith(today) ? t('nav.today') : dayFmt.format(new Date(`${iso.slice(0, 10)}T12:00`));
  if (!data) return null;
  const go = (to: boolean) => {
    moved.current = true;
    setWell(to);
  };
  if (well)
    return (
      <>
        {head(t('sick.back.hello'))}
        <WellAgain profile={profile} now={now} dayName={dayName} onBack={() => go(false)} onSaved={onSaved} />
      </>
    );

  const open = data.sessions.filter((s) => s.status === 'accepted').sort((a, b) => a.start.localeCompare(b.start));
  const dates = open.filter((s) => withOthers(s) && s.start > nowIso);
  const onHold = open.filter((s) => !withOthers(s));
  return (
    <>
      {head(t('sick.title'))}
      <section className="card sick" aria-labelledby="sick-rests">
        <h3 id="sick-rests" ref={title} tabIndex={-1}>
          {t('sick.rests')}
        </h3>
        {onHold.length > 0 && (
          <ul className="sick-days">
            {onHold.map((s) => (
              <li key={s.id}>
                <strong>{dayName(s.start)}</strong>
                <span>{t('sick.onHold', { name: sessionName(s, lang) })}</span>
              </li>
            ))}
          </ul>
        )}
        <p>{t('sick.waits')}</p>
      </section>

      {dates.length > 0 && (
        <section className="card sick" aria-labelledby="sick-dates">
          <h3 id="sick-dates">{t('sick.dates')}</h3>
          {dates.map((s) => (
            <CancelDate
              key={s.id}
              s={s}
              when={t('meet.when', { day: dayName(s.start), time: s.start.slice(11, 16) })}
              place={data.places.find((p) => p.id === s.placeId)}
              onDone={onSaved}
            />
          ))}
        </section>
      )}

      <section className="card sick" aria-labelledby="sick-good">
        <h3 id="sick-good">{t('sick.good')}</h3>
        <ul className="sick-list">
          {(['rest', 'plan'] as const).map((k) => (
            <li key={k} className="good">
              <Mark good />
              {t(`sick.do.${k}`)}
            </li>
          ))}
        </ul>
      </section>

      <section className="card sick" aria-labelledby="sick-not">
        <h3 id="sick-not">{t('sick.not')}</h3>
        <ul className="sick-list">
          {(['training', 'fever', 'catchUp'] as const).map((k) => (
            <li key={k}>
              <Mark good={false} />
              {t(`sick.dont.${k}`)}
            </li>
          ))}
        </ul>
        <details>
          <summary>{t('sick.why')}</summary>
          <p>{REST_RULE.summary[lang]}</p>
          <p className="small">
            <a href={REST_RULE.source.url} target="_blank" rel="noreferrer">
              {t('sick.source')}
              <span className="sr-only"> {t('common.newTab')}</span>
            </a>
          </p>
        </details>
      </section>

      <section className="card sick" aria-labelledby="sick-doctor">
        <h3 id="sick-doctor">{t('sick.doctor.title')}</h3>
        <p>{t('sick.doctor.signs')}</p>
        <p className="muted small">{t('sick.doctor.more')}</p>
      </section>

      <div className="actions">
        <button type="button" onClick={() => go(true)}>
          {t('sick.well')}
        </button>
        {since === today && (
          <button
            type="button"
            className="ghost"
            onClick={() => void undoSick(db, profile.id).then(() => onSaved(t('sick.undone')))}
          >
            {t('sick.undo')}
          </button>
        )}
      </div>
    </>
  );
}

/** A booked class or a date with somebody: it stays until the person has cancelled it. The message gives no reason. */
function CancelDate({
  s,
  when,
  place,
  onDone,
}: {
  s: PlannedSession;
  when: string;
  place: Parameters<typeof BookingLink>[0]['place'];
  onDone: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const name = sessionName(s, (i18n.resolvedLanguage ?? 'de') as Lang);
  const [note, setNote] = useState('');
  const message = t('sick.message', { when, name });
  const write = async () => {
    try {
      const how = await shareText(message);
      if (how !== 'cancelled') setNote(t(how === 'copied' ? 'meet.copied' : 'meet.sent'));
    } catch {
      setNote(message);
    }
  };
  const cancelled = async () => {
    if (s.booking) await dropBooked(db, s.id, localIso(new Date()));
    else await setMeet(db, s.id, undefined);
    onDone(t('sick.cancelled', { name }));
  };
  return (
    <div className="sick-date">
      <p>
        <strong>{name}</strong>
        <br />
        {[when, s.meet?.with && t('meet.with', { name: s.meet.with })].filter(Boolean).join(' · ')}
      </p>
      <div className="actions">
        {s.booking && <BookingLink place={place} />}
        {s.meet && (
          <button type="button" aria-label={t('sick.writeLabel', { name })} onClick={() => void write()}>
            {t('sick.write')}
          </button>
        )}
        <button
          type="button"
          className="ghost"
          aria-label={t('booking.cancelledLabel', { name })}
          onClick={() => void cancelled()}
        >
          {t('booking.cancelled')}
        </button>
      </div>
      <p role="status" className="ok">
        {note}
      </p>
    </div>
  );
}

/** Since when, and the way back before it is taken: nothing changes until the person says so. */
function WellAgain({
  profile,
  now,
  dayName,
  onBack,
  onSaved,
}: {
  profile: Profile;
  now: Date;
  dayName: (iso: string) => string;
  onBack: () => void;
  onSaved: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const today = toIsoDate(now);
  const choices = wellChoices(profile.sickSince!, today, REST_DAYS);
  const [wellSince, setWellSince] = useState(today);
  const [out, setOut] = useState<{ planned: PlannedSession[]; suggested: string[] }>();
  const back = sickReturn(profile, today, wellSince, REST_DAYS);
  const last = addDays(mondayOf(back.first), 7 * Math.max(1, back.weeks.length));
  const data = useLiveQuery(async () => {
    const [sessions, logs] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between([profile.id, today], [profile.id, '9999']).toArray(),
      db.loggedActivities
        .where('[profileId+start]')
        .between([profile.id, mondayOf(today)], [profile.id, '9999'])
        .toArray(),
    ]);
    return { sessions, logs };
  }, [profile.id, today]);
  if (!data) return null;

  const coming = data.sessions
    .filter((s) => s.status === 'accepted' && s.start >= back.first && s.start > localIso(now) && s.start < last)
    .sort((a, b) => a.start.localeCompare(b.start));
  const weeks = returnWeeks(profile, back);
  const firstWeek = coming.filter((s) => s.start < addDays(mondayOf(back.first), 7));
  const weekName = (week: string) => {
    const n = [0, 7, 14].findIndex((d) => addDays(mondayOf(today), d) === week);
    return t(`restart.${(['this', 'next', 'afterNext'] as const)[n] ?? 'afterNext'}`);
  };
  const finish = async () => {
    await endSick(db, profile.id, today, back);
    onSaved(t('sick.taken'));
  };
  const take = async () => {
    const suggested = beyondReturn(profile, back, data.logs, coming);
    // What falls out is settled first: once the sick mode ends, this card is gone.
    if (suggested.length > 0) setOut({ planned: coming.filter((s) => !isAppointment(s)), suggested });
    else await finish();
  };
  if (out) return <TakeOutStep id={`${id}-out`} {...out} onDone={() => void finish()} />;

  return (
    <>
      <section className="card sick" aria-labelledby={`${id}-since`}>
        <StepHeading id={`${id}-since`} text={t('sick.since.title')} />
        <fieldset className="choices">
          <legend className="sr-only">{t('sick.since.title')}</legend>
          {choices.map((d, n) => (
            <label key={d} className="choice">
              <input type="radio" name={id} checked={wellSince === d} onChange={() => setWellSince(d)} />
              <span>
                {n === REST_DAYS
                  ? t('sick.since.days', { count: n })
                  : t(n === 0 ? 'sick.since.today' : 'sick.since.yesterday')}
              </span>
            </label>
          ))}
        </fieldset>
      </section>
      <section className="card sick" aria-labelledby={`${id}-plan`}>
        <h3 id={`${id}-plan`}>{t('sick.back.title')}</h3>
        <ul className="sick-days">
          {back.first > today && (
            <li>
              <strong>
                {addDays(back.first, -1) === today
                  ? t('nav.today')
                  : t('sick.back.until', { day: dayName(addDays(back.first, -1)) })}
              </strong>
              <span>{t('sick.back.rest')}</span>
            </li>
          )}
          {firstWeek.map((s) => (
            <li key={s.id}>
              <strong>{dayName(s.start)}</strong>
              <span>{t('sick.back.easy', { name: sessionName(s, lang) })}</span>
            </li>
          ))}
          {weeks.map((w) => (
            <li key={w.week}>
              <strong>{weekName(w.week)}</strong>
              <span>
                {w.sessions === undefined
                  ? t('sick.back.less')
                  : t('sick.back.sessions', { count: w.sessions, usual: w.usual })}
              </span>
            </li>
          ))}
          <li>
            <strong>{t('restart.then')}</strong>
            <span>{t('sick.back.usual')}</span>
          </li>
        </ul>
        <p className="muted small">{t('sick.back.doctor')}</p>
        <div className="actions">
          <button type="button" onClick={() => void take()}>
            {t('sick.back.take')}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void endSick(db, profile.id, today).then(() => onSaved(t('sick.back.ownSaved')))}
          >
            {t('sick.back.own')}
          </button>
          <button type="button" className="ghost" onClick={onBack}>
            {t('common.back')}
          </button>
        </div>
      </section>
    </>
  );
}
