import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DAY_PARTS,
  PATTERN_TUNING,
  TOGETHER_PATTERN,
  answerPattern,
  followedPatterns,
  forgetPattern,
  isoWeek,
  patternsOf,
  slotKey,
  type DayPart,
  type Lang,
  type Pattern,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { Joke } from '../components/ui/Joke.tsx';
import { db } from '../db.ts';
import { weekdayNames } from '../format.ts';
import { joke } from '../humour.ts';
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
  const activityName = (id: string) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id;

  const valuesOf = (p: Pattern) => ({
    slot: p.kind === 'slot-good' || p.kind === 'slot-bad' ? slotName(t, lang, p.day, p.part) : '',
    day: p.kind === 'slot-good' || p.kind === 'slot-bad' ? days[p.day] : '',
    min: p.kind === 'length' ? p.maxMin : 0,
    activity: p.kind === 'activity' ? activityName(p.activityTypeId) : '',
    hit: p.tally.hit,
    of: p.tally.of,
    otherHit: p.other.hit,
    otherOf: p.other.of,
  });
  const say = (text: string) => setMessage({ text });
  const use = async (p: Pattern) => {
    await answerPattern(db, profile.id, p.id, 'use', {
      sessionMin: p.kind === 'length' ? p.maxMin : undefined,
      moreOf: p.kind === 'activity' ? p.activityTypeId : undefined,
    });
    say(t(`patterns.${p.kind}.used`, valuesOf(p)));
  };
  const reject = async (p: Pattern) => {
    await answerPattern(db, profile.id, p.id, 'no');
    say(t('patterns.rejected'));
  };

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
      {patterns.map((p) => {
        const values = valuesOf(p);
        return (
          <article key={p.id} className="card" aria-labelledby={`p-${p.id}`}>
            <h3 id={`p-${p.id}`}>{t(`patterns.${p.kind}.title`, values)}</h3>
            <p>{t(`patterns.${p.kind}.text`, values)}</p>
            <Joke text={joke(t, profile, p.kind, isoWeek(now).week, values)} />
            <div className="actions">
              <button type="button" onClick={() => void use(p)}>
                {t(`patterns.${p.kind}.action`, values)}
              </button>
              <button
                type="button"
                className="ghost"
                aria-label={t('patterns.notTrueLabel', { title: t(`patterns.${p.kind}.title`, values) })}
                onClick={() => void reject(p)}
              >
                {t('patterns.notTrue')}
              </button>
            </div>
          </article>
        );
      })}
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
