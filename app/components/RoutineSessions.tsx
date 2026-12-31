import { useTranslation } from 'react-i18next';
import type { IsoDate, Lang, Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { localeOf } from '../format.ts';
import { shortName } from '../shortName.ts';
import { templateOf } from '../planTurn.ts';
import type { SportDay } from '../sportDays.ts';
import type { RoutineDays } from '../useRoutineDays.ts';
import { nextDays } from '../whenDays.ts';
import { WhenDays } from './WhenDays.tsx';

/** The sessions a routine brings: what, when and how long, before anything is saved (#345). */
export function RoutineSessions({ profile, today, state }: { profile: Profile; today: IsoDate; state: RoutineDays }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const activity = activityCatalogue.find((a) => a.id === state.activityTypeId);
  if (!activity) return null;
  const name = shortName(activity.name[lang]);
  // A plan says which workout it is (#351).
  const nameOf = (d: SportDay) => templateOf(d.plan?.workout.templateId)?.name[lang] ?? name;
  return (
    <WhenDays
      profile={profile}
      days={nextDays(today)}
      on={state.on}
      onChange={state.pick}
      text={t('when.sport')}
      suggested={state.suggested}
    >
      <div role="status">
        {state.days.map((d) => (
          <p key={d.on}>
            {t('routine.day', {
              name: nameOf(d),
              day: day.format(new Date(`${d.on}T12:00`)),
              time: d.time,
              count: d.durationMin,
            })}
          </p>
        ))}
        {!state.busy && state.on.length === 0 && <p>{t('routine.noDay')}</p>}
        {state.days.some((d) => d.goalMet) && <p className="small">{t('now.goalMetDay')}</p>}
      </div>
    </WhenDays>
  );
}
