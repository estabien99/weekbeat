import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { takeNow, timeNow, type Lang, type NowOffer, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { loadPlanInput } from '../planInput.ts';
import { sessionName } from '../sessionName.ts';
import { Segmented } from './ui/Segmented.tsx';

const MINUTES = [10, 20, 30, 45, 60, 90];

/** Heute: "Ich habe jetzt Zeit" (#230). Two taps: the minutes, then one of a few sessions that fit. */
export function TimeNowCard({
  profile,
  weekStart,
  nowIso,
  placeName,
  onTaken,
}: {
  profile: Profile;
  weekStart: string;
  nowIso: string;
  placeName: (id?: string) => string | undefined;
  onTaken: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ minutes: number; offers: NowOffer[]; goalMet: boolean }>();
  const close = () => {
    setOpen(false);
    setFound(undefined);
  };
  if (!open)
    return (
      <button
        type="button"
        className="ghost time-now"
        ref={opener}
        onClick={() => {
          onTaken('');
          setOpen(true);
          requestAnimationFrame(() => heading.current?.focus());
        }}
      >
        {t('now.open')}
      </button>
    );

  const look = async (minutes: number) => {
    const input = await loadPlanInput(weekStart, nowIso);
    setFound({ minutes, ...timeNow(input, { profileId: profile.id, now: nowIso, minutes }) });
  };
  const take = async (o: NowOffer) => {
    await takeNow(db, o);
    close();
    onTaken(t('now.taken', { name: sessionName(o.session, lang) }));
  };
  const day = (iso: string) =>
    new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(new Date(`${iso.slice(0, 10)}T12:00`));
  const detail = (o: NowOffer) =>
    [
      o.moves &&
        (o.moves.start.slice(0, 10) === nowIso.slice(0, 10)
          ? t('now.movesToday', { time: o.moves.start.slice(11, 16), count: o.moves.durationMin })
          : t('now.moves', { day: day(o.moves.start), count: o.moves.durationMin })),
      o.travelMin > 0 && t('now.way', { place: placeName(o.session.placeId), count: o.travelMin }),
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <section className="card" aria-labelledby="now-title">
      <h3 id="now-title" ref={heading} tabIndex={-1}>
        {t('now.ask')}
      </h3>
      <Segmented
        label={t('now.ask')}
        options={MINUTES.map((value) => ({ value, text: t('now.min', { count: value }) }))}
        value={found?.minutes ?? 0}
        onChange={(m) => void look(m)}
      />
      <div role="status">
        {found && <p>{found.offers.length > 0 ? t('now.pick') : t('now.none')}</p>}
        {found?.goalMet && found.offers.length > 0 && <p className="muted small">{t('now.goalMet')}</p>}
      </div>
      {found && found.offers.length > 0 && (
        <ul className="offers">
          {found.offers.map((o) => (
            <li key={o.session.id}>
              <button type="button" className="ghost" onClick={() => void take(o)}>
                <span className="offer-title">
                  {t('now.titleOf', { name: sessionName(o.session, lang), count: o.session.durationMin })}
                </span>
                {detail(o) && <span className="offer-detail">{detail(o)}</span>}
              </button>
            </li>
          ))}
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
