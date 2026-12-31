import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { startOn, takeNow, timeNow, type Lang, type NowOffer, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { endTime, localeOf } from '../format.ts';
import { loadPlanInput } from '../planInput.ts';
import { sameFamily } from '../families.ts';
import { readyWorkout, type ReadyWorkout } from '../readyWorkout.ts';
import { workoutHash } from '../workout.ts';
import { sessionName } from '../sessionName.ts';
import { Segmented } from './ui/Segmented.tsx';

const MINUTES = [10, 15, 20, 30, 45, 60, 90];

/**
 * Heute: "Ich habe jetzt Zeit" (#230). Two taps: the minutes, then one of a few sessions that fit. With `date` the same
 * for a day of the week (#286), whatever the usual times are; the start can be changed.
 */
export function TimeNowCard({
  profile,
  weekStart,
  nowIso,
  date,
  placeName,
  onTaken,
}: {
  profile: Profile;
  weekStart: string;
  nowIso: string;
  /** A day to plan, today or later in the week; without it the time is now. */
  date?: string;
  placeName: (id?: string) => string | undefined;
  onTaken: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const Title = date ? 'h4' : 'h3';
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ minutes: number; offers: NowOffer[]; goalMet: boolean; ready?: ReadyWorkout }>();
  const [time, setTime] = useState('');
  // Only the answer to the last question counts.
  const asked = useRef(0);
  const close = () => {
    asked.current++;
    setOpen(false);
    setFound(undefined);
  };
  const show = async () => {
    onTaken('');
    if (date) {
      const input = await loadPlanInput(weekStart, nowIso);
      setTime(startOn(input, { profileId: profile.id, date, now: nowIso }));
    }
    // Drawn at once: after loading, a frame can come before the card does, and the focus would get lost.
    flushSync(() => setOpen(true));
    heading.current?.focus();
  };
  if (!open)
    return (
      <button type="button" className="ghost time-now" ref={opener} onClick={() => void show()}>
        {t(date ? 'now.openDay' : 'now.open')}
      </button>
    );

  const look = async (minutes: number, at = time) => {
    const turn = ++asked.current;
    if (date && !at) {
      setFound(undefined);
      return;
    }
    const input = await loadPlanInput(weekStart, nowIso);
    if (turn !== asked.current) return;
    // Nothing starts in the past, whatever time was typed in.
    const from = date && `${date}T${at}` > nowIso ? `${date}T${at}` : nowIso;
    const req = { profileId: profile.id, now: from, minutes, ...(date ? { plan: true as const } : {}) };
    // Right now a workout stands ready too (#357): what is planned already comes first, then this one.
    const ready = date ? undefined : readyWorkout(input, profile, nowIso, minutes);
    const all = timeNow(input, req);
    const offers = all.offers.filter(
      (o) => o.moves || !ready || !sameFamily(o.session.activityTypeId, ready.offer.session.activityTypeId),
    );
    setFound({ minutes, ...all, offers, ...(ready ? { ready } : {}) });
  };
  const take = async (o: NowOffer) => {
    await takeNow(db, o);
    close();
    onTaken(t(date ? 'now.takenDay' : 'now.taken', { name: sessionName(o.session, lang) }));
  };
  const start = async ({ offer }: ReadyWorkout) => {
    location.hash = workoutHash(await takeNow(db, offer));
  };
  const day = (iso: string) =>
    new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(new Date(`${iso.slice(0, 10)}T12:00`));
  const detail = (o: NowOffer) => {
    const { start, durationMin } = o.session;
    const text = [
      o.moves &&
        (o.moves.start.slice(0, 10) === nowIso.slice(0, 10)
          ? t('now.movesToday', { time: o.moves.start.slice(11, 16), count: o.moves.durationMin })
          : t('now.moves', { day: day(o.moves.start), count: o.moves.durationMin })),
      o.travelMin > 0 && t('now.way', { place: placeName(o.session.placeId), count: o.travelMin }),
    ]
      .filter(Boolean)
      .join(' ');
    const time = date && t('plan.time', { from: start.slice(11, 16), to: endTime(start, durationMin) });
    return [time, text].filter(Boolean).join(' · ');
  };

  const count = found ? found.offers.length + (found.ready ? 1 : 0) : 0;
  const row = (o: NowOffer) => (
    <li key={o.session.id}>
      <button type="button" className="ghost" onClick={() => void take(o)}>
        <span className="offer-title">
          {t('now.titleOf', { name: sessionName(o.session, lang), count: o.session.durationMin })}
        </span>
        {detail(o) && <span className="offer-detail">{detail(o)}</span>}
      </button>
    </li>
  );

  return (
    <section className={date ? 'subcard' : 'card'} aria-labelledby="now-title">
      <Title id="now-title" ref={heading} tabIndex={-1}>
        {t('now.ask')}
      </Title>
      <Segmented
        label={t('now.ask')}
        options={MINUTES.map((value) => ({ value, text: t('now.min', { count: value }) }))}
        value={found?.minutes ?? 0}
        onChange={(m) => void look(m)}
      />
      {date && (
        <div className="field">
          <label htmlFor={`${id}-time`}>{t('now.from')}</label>
          <input
            id={`${id}-time`}
            type="time"
            value={time}
            onChange={(e) => {
              setTime(e.target.value);
              if (found) void look(found.minutes, e.target.value);
            }}
          />
        </div>
      )}
      <div role="status">
        {found && <p>{count > 0 ? t('now.pick') : t(date ? 'now.noneDay' : 'now.none')}</p>}
        {found?.goalMet && count > 0 && <p className="muted small">{t(date ? 'now.goalMetDay' : 'now.goalMet')}</p>}
      </div>
      {found && count > 0 && (
        <ul className="offers">
          {found.offers.filter((o) => o.moves).map(row)}
          {found.ready && (
            <li>
              <button type="button" className="ghost" onClick={() => void start(found.ready!)}>
                <span className="offer-title">
                  {t('now.ready', { name: found.ready.name[lang], count: found.ready.offer.session.durationMin })}
                </span>
                <span className="offer-detail">{found.ready.exercises.map((e) => e.name[lang]).join(', ')}</span>
              </button>
            </li>
          )}
          {found.offers.filter((o) => !o.moves).map(row)}
        </ul>
      )}
      <div className="actions">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            close();
            requestAnimationFrame(() => opener.current?.focus());
          }}
        >
          {t('common.cancel')}
        </button>
      </div>
    </section>
  );
}
