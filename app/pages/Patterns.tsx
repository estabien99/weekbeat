import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DAY_PARTS,
  PATTERN_TUNING,
  TOGETHER_PATTERN,
  followedPatterns,
  forgetPattern,
  patternsOf,
  slotKey,
  type DayPart,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { PatternCard } from '../components/PatternCard.tsx';
import { db } from '../db.ts';
import { weekdayNames } from '../format.ts';
import { slotName } from '../patternText.ts';
import { TRACK_HASH, mondayIso } from '../trackData.ts';

/** What works for the person (#138): patterns in their own weeks, each with one change to make and "not true". */
export function Patterns({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const now = new Date();
  const weekStart = mondayIso(now);
  const status = useRef<HTMLParagraphElement>(null);
  const [message, setMessage] = useState({ text: '' });
  // The card with the button is gone after an answer, so the message takes the focus (once it is there: empty it is hidden).
  useEffect(() => {
    if (message.text) status.current?.focus();
  }, [message]);
  const rows = useLiveQuery(async () => {
    const [planned, logs] = await Promise.all([
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
    ]);
    return { planned, logs };
  }, [profile.id]);
  if (!rows) return null;
  const { patterns, slots, sessions } = patternsOf({ profile, weekStart, ...rows });
  const days = weekdayNames(lang);

  const say = (text: string) => setMessage({ text });

  // Times and company are only a wish to the planner and are listed here; length and mix live under "Ich".
  const followed = [...followedPatterns(profile)].flatMap((id) => {
    if (id === TOGETHER_PATTERN) return [{ id, text: t('patterns.together.follow') }];
    const [kind, day, part] = id.split(':');
    if (kind !== 'slot-good' && kind !== 'slot-bad') return [];
    return [{ id, text: t(`patterns.${kind}.follow`, { slot: slotName(t, lang, Number(day), part as DayPart) }) }];
  });

  return (
    <section aria-labelledby="patterns-title" className="stack">
      <p>
        <a href={TRACK_HASH}>‹ {t('patterns.back')}</a>
      </p>
      <div className="page-head">
        <h2 id="patterns-title">{t('patterns.title')}</h2>
        <p className="muted">{t('patterns.intro', { weeks: PATTERN_TUNING.weeks })}</p>
      </div>
      <p role="status" className="ok" ref={status} tabIndex={-1}>
        {message.text}
      </p>
      {patterns.length === 0 && (
        <div className="card">
          <p>{t(sessions < PATTERN_TUNING.minSessions * 2 ? 'patterns.early' : 'patterns.none')}</p>
          <p className="muted small">{t('patterns.when', { count: PATTERN_TUNING.minSessions })}</p>
        </div>
      )}
      {patterns.map((p) => (
        <PatternCard key={p.id} profile={profile} pattern={p} now={now} onAnswer={say} />
      ))}
      {followed.length > 0 && (
        <section className="card" aria-labelledby="patterns-followed">
          <h3 id="patterns-followed">{t('patterns.followed')}</h3>
          <ul className="track-notes">
            {followed.map((f) => (
              <li key={f.id}>
                <span className="track-note">{f.text}</span>
                <button
                  type="button"
                  className="ghost"
                  aria-label={t('patterns.undoLabel', { text: f.text })}
                  onClick={() => void forgetPattern(db, profile.id, f.id).then(() => say(t('patterns.undone')))}
                >
                  {t('patterns.undo')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {slots.size > 0 && (
        <section className="card" aria-labelledby="patterns-table">
          <h3 id="patterns-table">{t('patterns.tableTitle')}</h3>
          <p className="muted small">{t('patterns.tableHint')}</p>
          <table className="slot-table">
            <thead>
              <tr>
                <td />
                {DAY_PARTS.map((part) => (
                  <th key={part} scope="col">
                    {t(`patterns.columns.${part}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weekdayNames(lang, 'short').map((name, day) => (
                <tr key={name}>
                  <th scope="row">
                    <abbr title={days[day]}>{name}</abbr>
                  </th>
                  {DAY_PARTS.map((part) => {
                    const s = slots.get(slotKey(day, part));
                    return (
                      <td key={part} data-share={s ? Math.round((s.hit / s.of) * 4) : undefined}>
                        {s ? t('patterns.cell', { hit: s.hit, of: s.of }) : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="muted small">{t('patterns.private')}</p>
    </section>
  );
}
