import { useTranslation } from 'react-i18next';
import { clearHealthHold, healthHold, toIsoDate, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { SUGGEST_HASH } from '../sunday.ts';
import { useDateText } from '../useDateText.ts';

/**
 * Says that the plan rests, and how many planned sessions rest with it. After a yes in the health check the doctor's
 * OK can be confirmed right here (#230); the week is proposed at once, so nobody has to look for the next step.
 */
export function RestBanner({ profile, now, resting }: { profile: Profile; now: Date; resting: number }) {
  const { t } = useTranslation();
  const dateText = useDateText();
  const today = toIsoDate(now);
  const held = healthHold(profile);
  const pausedUntil = profile.pausedUntil && profile.pausedUntil >= today ? profile.pausedUntil : undefined;
  if (!held && profile.sickSince)
    return (
      <div className="card pause-banner">
        <p>{t('sick.banner')}</p>
        <a href="#/">{t('sick.toToday')}</a>
      </div>
    );
  if (!held && !pausedUntil) return null;
  const allowed = async () => {
    await clearHealthHold(db, profile.id, today);
    window.location.hash = SUGGEST_HASH;
  };
  return (
    <div className="card pause-banner">
      <p>
        {held ? t('health.banner.held') : t('health.banner.paused', { date: dateText(pausedUntil!) })}
        {resting > 0 && ` ${t('health.banner.resting', { count: resting })}`}
      </p>
      {held && (
        <button type="button" onClick={() => void allowed()}>
          {t('health.doctorOk')}
        </button>
      )}
    </div>
  );
}
