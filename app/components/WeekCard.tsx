import { useTranslation } from 'react-i18next';
import { weekTrack, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { isPlain } from '../plain.ts';
import { restingCheck } from '../resting.ts';
import { OTHER_HASH } from '../sunday.ts';
import { useTrackData } from '../trackData.ts';
import { stripNotes, weekSum, weekSumText } from '../weekSum.ts';
import { WeekStrip } from './WeekStrip.tsx';

/** The week on Heute (#220, #341): how far it is, and the way into it; `strip` shows its seven days instead. */
export function WeekCard({
  profile,
  today,
  weekStart,
  different,
  strip = false,
}: {
  profile: Profile;
  today: string;
  weekStart: string;
  /** Offers "This week is different" (#230); not while the plan rests. */
  different: boolean;
  strip?: boolean;
}) {
  const { t } = useTranslation();
  const data = useTrackData(profile, weekStart);
  if (!data) return null;
  const { logs, planned, sets, snacks } = data;
  const rests = restingCheck(profile, today);
  const track = weekTrack({
    weekStart,
    profileIds: [profile.id],
    logs,
    planned: planned.filter((s) => !rests(s)),
    sets,
    snacks,
    catalogue: activityCatalogue,
  });
  const notes = stripNotes(track, today);
  // An empty week says so further up.
  if (notes.length === 0) return null;
  if (strip)
    return (
      <div className="today-strip">
        <WeekStrip weekStart={weekStart} today={today} notes={notes} plain={isPlain(profile)} />
      </div>
    );
  return (
    <section className="week-card" aria-labelledby="week-card">
      <h3 id="week-card" className="sr-only">
        {t('stage.week')}
      </h3>
      <p className="week-sum">{weekSumText(t, weekSum(profile, weekStart, today, logs, planned))}</p>
      <a href="#/woche">{t('stage.openWeek')}</a>
      {different && <a href={OTHER_HASH}>{t('other.title')}</a>}
    </section>
  );
}
