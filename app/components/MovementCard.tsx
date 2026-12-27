import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { mergedSessions, toIsoDate, weekOf, type Profile } from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { weekSummary } from '../setupPlan.ts';
import { ProgressRing } from './ui/ProgressRing.tsx';

/**
 * The week against the WHO target (moved here from Heute, #220), counted from everything logged: merged sessions and
 * micro breaks (every bout counts, #107).
 */
export function MovementCard({ profile, now }: { profile: Profile; now: Date }) {
  const { t } = useTranslation();
  const days = weekOf(now);
  const from = toIsoDate(days[0]!);
  const to = toIsoDate(days[6]!);
  const logs = useLiveQuery(
    () =>
      db.loggedActivities
        .where('[profileId+start]')
        .between([profile.id, from], [profile.id, `${to}~`])
        .toArray(),
    [profile.id, from, to],
  );
  if (!logs) return null;
  const sum = weekSummary(
    [...mergedSessions(logs).map((m) => m.primary), ...logs.filter((l) => l.micro && !l.mergedIntoId)],
    activityCatalogue,
    knowledgeRules,
  );
  const minutes =
    sum.minutes >= sum.target
      ? t('movement.reached', { done: sum.minutes, target: sum.target })
      : t('movement.minutes', { done: sum.minutes, target: sum.target });
  const min = sum.strengthDaysMin;
  return (
    <section className="card progress-card" aria-labelledby="movement">
      <ProgressRing value={sum.minutes} max={sum.target} label={minutes} />
      <div>
        <h3 id="movement">{t('movement.title')}</h3>
        <p>{minutes}</p>
        {min !== undefined && (
          <p>
            {sum.strengthDays >= min
              ? t('movement.strengthReached', { count: sum.strengthDays })
              : t('movement.strength', { count: min, done: sum.strengthDays })}
          </p>
        )}
        <p className="muted small">{t('movement.hint')}</p>
      </div>
    </section>
  );
}
