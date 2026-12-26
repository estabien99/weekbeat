import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HOME_GEAR, WORKOUT_TEMPLATES, getHousehold, setGear, type Equipment, type Lang } from '../../core/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import { JOURNEY_HASH } from '../pathPages.ts';

/** The journey each piece opens: its steps find the right level first. */
const JOURNEY_FOR: Partial<Record<Equipment, string>> = {
  band: 'band',
  dumbbell: 'dumbbells',
  kettlebell: 'kettlebell',
  pullUpBar: 'pull-up',
  dipBars: 'dip',
};

/** "Geräte zu Hause" under Ich: tapped once, saved at once; says right away what each piece opens up. */
export function GearCard() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const household = useLiveQuery(() => getHousehold(db), []);
  // Shown at once; the saved value follows through the live query.
  const [edited, setEdited] = useState<readonly Equipment[]>();
  if (!household) return null;
  const owned = edited ?? household.gear ?? [];
  const toggle = (g: Equipment) => {
    const next = owned.includes(g) ? owned.filter((x) => x !== g) : [...owned, g];
    setEdited(next);
    void setGear(db, next);
  };
  const workouts = WORKOUT_TEMPLATES.filter((w) => w.gear && owned.includes(w.gear));
  const paths = journeys.filter((j) => owned.some((g) => JOURNEY_FOR[g] === j.id));
  return (
    <section className="card stack" aria-labelledby="gear-title">
      <h3 id="gear-title">{t('gear.title')}</h3>
      <p className="muted">{t('gear.intro')}</p>
      <div className="gear-tiles" role="group" aria-label={t('gear.title')}>
        {HOME_GEAR.map((g) => (
          <button key={g} type="button" className="ghost" aria-pressed={owned.includes(g)} onClick={() => toggle(g)}>
            {t(`gear.names.${g}`)}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="stack">
        {owned.length === 0 && <p>{t('gear.none')}</p>}
        {workouts.length > 0 && (
          <>
            <h4>{t('gear.workouts')}</h4>
            <ul>
              {workouts.map((w) => (
                <li key={w.id}>
                  <strong>{w.name[lang]}</strong> <span className="muted">{w.summary[lang]}</span>
                </li>
              ))}
            </ul>
            <p className="muted small">{t('gear.planned')}</p>
          </>
        )}
        {paths.length > 0 && (
          <p>
            {t('gear.journey', { count: paths.length })}{' '}
            <a href={JOURNEY_HASH}>
              {new Intl.ListFormat(localeOf(lang), { type: 'conjunction' }).format(paths.map((j) => j.name[lang]))}
            </a>
            . <span className="muted small">{t('gear.journeyNote')}</span>
          </p>
        )}
      </div>
    </section>
  );
}
