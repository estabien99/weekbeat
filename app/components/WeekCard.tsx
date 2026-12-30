import { useTranslation } from 'react-i18next';
import { weekTrack, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { isPlain } from '../plain.ts';
import { restingCheck } from '../resting.ts';
import { OTHER_HASH } from '../sunday.ts';
import { useTrackData } from '../trackData.ts';
import { stripNotes, weekSum, weekSumText } from '../weekSum.ts';
import { WeekStrip } from './WeekStrip.tsx';

/** The week on Heute (#220, #288): the same line and the same seven days as on the other pages. */
export function WeekCard({
  profile,
  today,
  weekStart,
  different,
}: {
  profile: Profile;
  today: string;
  weekStart: string;
  /** Offers "This week is different" (#230); not while the plan rests. */
  different: boolean;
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
  return (
    <section className="card week-card" aria-labelledby="week-card">
      <h3 id="week-card">{t('stage.week')}</h3>
      <p className="week-sum">{weekSumText(t, weekSum(profile, weekStart, today, logs, planned))}</p>
      <WeekStrip weekStart={weekStart} today={today} notes={notes} plain={isPlain(profile)} />
      {different && (
        <a className="small" href={OTHER_HASH}>
          {t('other.title')}
        </a>
      )}
    </section>
  );
}
