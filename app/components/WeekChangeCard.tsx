import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { isoWeekday, toIsoDate, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { SUNDAY_HASH, weekChange } from '../sunday.ts';

/**
 * The way into the week change (#191), on Sundays and on a Monday that has nothing planned yet. An offer only: it
 * counts nothing, reminds of nothing and gets quieter once the coming week stands.
 */
export function WeekChangeCard({ profile, now }: { profile: Profile; now: Date }) {
  const { t } = useTranslation();
  const weeks = weekChange(now);
  const coming = weeks?.coming;
  const planned = useLiveQuery(async () => {
    if (!coming) return 0;
    const monday = new Date(`${coming}T12:00`);
    const end = toIsoDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7));
    return db.plannedSessions
      .where('[profileId+start]')
      .between([profile.id, coming], [profile.id, end])
      .filter((s) => s.status === 'accepted' || s.status === 'done')
      .count();
  }, [profile.id, coming]);
  if (!coming || planned === undefined || (planned > 0 && isoWeekday(now) === 1)) return null;
  return (
    <section className="card" aria-labelledby="week-change">
      <h3 id="week-change">{t('sunday.title')}</h3>
      <p className="muted">{t(planned > 0 ? 'sunday.cardPlanned' : 'sunday.cardText')}</p>
      <div className="actions">
        <a className="btn" href={SUNDAY_HASH}>
          {t(planned > 0 ? 'sunday.again' : 'sunday.open')}
        </a>
      </div>
    </section>
  );
}
