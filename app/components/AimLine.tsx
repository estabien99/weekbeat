import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { AIM_HASH, aimDue, aimTitle, aimWhen, leadingAim } from '../aim.ts';
import { db } from '../db.ts';
import { loadJourneyData } from '../journeyData.ts';
import { useDateText } from '../useDateText.ts';

/** The goal in front, on top of "Heute", "Woche" and "Entdecken" (#288): one line, one tap to change it. */
export function AimLine({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const today = toIsoDate(new Date());
  const facts = useLiveQuery(
    async () => ({
      logs: await db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      ...(await loadJourneyData(profile.id)),
    }),
    [profile.id],
  );
  const aim = leadingAim(profile);
  const none = !aim || aim.kind === 'open';
  const due = aim && facts && aimDue(aim, profile, today, facts);
  const when = aim ? aimWhen(aim, t, today, date).join(' · ') : '';
  return (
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
  );
}
