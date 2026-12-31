import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { pathById, type LoggedActivity, type Profile } from '../../core/index.ts';
import { routineRecord } from '../crate.ts';
import { db } from '../db.ts';
import { recordHash } from '../weekNews.ts';

const PLAN = pathById('plan-walk-run')!;
/** What the plan leads to: whoever has done that already does not need it. */
const PLAN_MIN = 30;

/** A running goal without a half-hour run so far: there is a plan that leads there (#354). Only a pointer. */
export function RunPlanNote({ profile, logs }: { profile: Profile; logs: readonly LoggedActivity[] }) {
  const { t } = useTranslation();
  const known = useLiveQuery(
    () =>
      db.pathEnrollments
        .where('profileId')
        .equals(profile.id)
        .filter((e) => e.pathId === PLAN.id)
        .count(),
    [profile.id],
  );
  const said = profile.bigGoal?.activityTypeId === 'jogging' ? profile.bigGoal.from.durationMin : 0;
  const runs =
    said >= PLAN_MIN ||
    logs.some((l) => l.profileId === profile.id && l.activityTypeId === 'jogging' && l.durationMin >= PLAN_MIN);
  if (known !== 0 || runs) return null;
  return (
    <p>
      {t('aim.runPlan')} <a href={recordHash(routineRecord(PLAN))}>{t('aim.toRunPlan')}</a>
    </p>
  );
}
