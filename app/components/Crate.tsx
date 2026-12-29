import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { focusRun, getHousehold, isPaused, type Lang, type Profile } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { MOODS, crateOf, goalOffers, recordText, type Mood } from '../crate.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { loadJourneyData } from '../journeyData.ts';
import { JOURNEY_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { plugIn, plugNotes, pluggable } from '../plugIn.ts';
import { usePathWorld } from '../practiceData.ts';
import { RecordCover } from './ui/RecordCover.tsx';

/** Covers shown at once: fewer for those who like it simple. */
const COVERS = { few: 2, many: 4 };

/** The record crate below the mixer: flick through what else there is, each with what it asks, feeds and opens. */
export function Crate({
  profile,
  today,
  onPlugged,
}: {
  profile: Profile;
  today: string;
  /** A record went onto the mixer as this pad. */
  onPlugged: (pad: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [mood, setMood] = useState<Mood>('you');
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<string>();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(
    async () => ({
      ...(await loadJourneyData(profile.id)),
      gear: (await getHousehold(db))?.gear,
    }),
    [profile.id],
  );
  if (!world || !data) return null;

  const crate = crateOf({ profile, today, world, ...data });
  const moods = MOODS.filter((m) => crate[m].length > 0);
  const now = moods.includes(mood) ? mood : 'you';
  const size = profile.style === 'personal' ? COVERS.many : COVERS.few;
  const pages = Math.ceil(crate[now].length / size);
  const from = (page % pages) * size;
  const covers = crate[now].slice(from, from + size);
  const record = covers.find((r) => r.id === picked) ?? covers[0]!;
  const shown = recordText(record, t, lang);
  const learning = focusRun({ journeys, ...data, exercises: exerciseLibrary })?.journey;
  const plug = pluggable(record) && !isPaused(profile, today) ? record : undefined;
  const notes = plug ? plugNotes(plug, { t, lang, profile, world, runs: data.runs, learning }) : [];
  const goal = goalOffers(profile, today).some((r) => r.id === record.id);
  const turn = (to: Mood, n: number) => {
    setMood(to);
    setPage(n);
    setPicked(undefined);
  };

  return (
    <section className="card crate" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t('crate.title')}</h3>
      <p className="muted" id={`${id}-mood`}>
        {t('crate.intro')}
      </p>
      <div className="crate-moods" role="group" aria-labelledby={`${id}-mood`}>
        {moods.map((m) => (
          <button key={m} type="button" className="ghost" aria-pressed={m === now} onClick={() => turn(m, 0)}>
            {t(`crate.moods.${m}`)}
          </button>
        ))}
      </div>
      <ul className="crate-covers">
        {covers.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className="crate-cover"
              aria-pressed={r.id === record.id}
              onClick={() => setPicked(r.id)}
            >
              <RecordCover record={r} />
              <span>{recordText(r, t, lang).title}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mixer-lcd" role="status">
        <p className="mixer-name">{shown.title}</p>
        <dl>
          {(['does', 'feeds', 'opens'] as const).map((k) => (
            <div key={k}>
              <dt>{t(`crate.${k}`)}</dt>
              <dd>{shown[k]}</dd>
            </div>
          ))}
        </dl>
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
      <div className="actions">
        {plug && (
          <button
            type="button"
            className="cta"
            onClick={async () => {
              setError('');
              try {
                onPlugged(await plugIn(plug, profile.id, today));
              } catch (e) {
                setError(errorText(t, e));
              }
            }}
          >
            {t('mixer.plugIn')}
          </button>
        )}
        <a className={plug ? 'btn' : 'btn cta'} href={record.href}>
          {goal ? t('mixer.setUp') : t('crate.look', { name: shown.title })}
        </a>
        {pages > 1 && (
          <button type="button" className="ghost" onClick={() => turn(now, page + 1)}>
            {t('crate.more')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(now === 'short' || now === 'big') && (
        <p>
          <a href={now === 'short' ? JOURNEY_HASH : RHYTHM_HASH}>
            {t(now === 'short' ? 'crate.all' : 'crate.allRoutines')}
          </a>
        </p>
      )}
    </section>
  );
}
