import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { isPaused, placeFits, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { aimNow, aimWeek, besideAim } from '../aimWeek.ts';
import { AIM_HASH, aimDue, aimTitle, aimWhen, leadingAim } from '../aim.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { loadJourneyData } from '../journeyData.ts';
import { mondayIso } from '../trackData.ts';
import { useDateText } from '../useDateText.ts';
import { AimParts } from './AimParts.tsx';

/** The goal in front, on top of "Heute", "Woche" and "Entdecken" (#288): one line, one tap to change it. */
export function AimLine({ profile, weekStart = mondayIso(new Date()) }: { profile: Profile; weekStart?: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const today = toIsoDate(new Date());
  const facts = useLiveQuery(
    async () => ({
      logs: await db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      ...(await loadJourneyData(profile.id)),
      snacks: await db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
      places: await db.places.toArray(),
    }),
    [profile.id],
  );
  const aim = leadingAim(profile);
  const none = !aim || aim.kind === 'open';
  const due = aim && facts && aimDue(aim, profile, today, facts);
  const when = aim ? aimWhen(aim, t, today, date).join(' · ') : '';
  const resting = isPaused(profile, today);
  const parts = facts && !resting ? aimWeek(profile, weekStart, today, facts.logs, facts.sessions) : [];
  const beside = facts ? besideAim(parts, profile, weekStart, today, facts.logs, facts.sessions) : [];
  const sport = activityCatalogue.find((a) => a.id === aim?.activityTypeId);
  const homeless = !!sport && !!facts && ![undefined, ...facts.places].some((p) => placeFits(sport, p));
  const now = facts && !resting ? aimNow(profile, weekStart, today, facts) : undefined;
  const stands =
    now?.kind === 'number'
      ? t('aim.number', { done: now.done.toLocaleString(lang), target: now.target.toLocaleString(lang) })
      : now
        ? [
            ...(now.done > 0 ? [t('aim.skill.done', { count: now.done })] : []),
            ...(now.ahead > 0 ? [t('aim.skill.ahead', { count: now.ahead })] : []),
          ].join(' · ') || t(now.rests ? 'aim.skill.rests' : 'aim.skill.none')
        : '';
  return (
    <div className="aim-box">
      <div className="aim-line">
        <p>
          <span className="small muted">{t('aim.yours')}</span>
          <strong>{none ? t('aim.open') : aimTitle(aim, profile, t, lang)}</strong>
          {(due ?? when) && <span className="small">{due ? t(`aim.due.${due}`) : when}</span>}
        </p>
        <a
          className={due ? 'btn' : undefined}
          href={AIM_HASH}
          aria-label={t(none ? 'aim.chooseLabel' : 'aim.changeLabel')}
        >
          {t(none ? 'aim.choose' : 'aim.change')}
        </a>
      </div>
      {!due && stands && <p className="small aim-stands">{stands}</p>}
      <AimParts parts={parts} beside={beside} homeless={homeless} profile={profile} />
    </div>
  );
}
