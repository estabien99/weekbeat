import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { leavePath, type IsoDate, type Lang, type PathKind, type Profile } from '../../core/index.ts';
import { routineRecord } from '../crate.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { usePathWorld, type PathWorld } from '../practiceData.ts';
import { PATH_HASH } from '../pathPages.ts';
import { planLength, planWeek } from '../planTurn.ts';
import { routineWaits, runningAll, type Running } from '../routineDays.ts';
import { putSessions } from '../sportDays.ts';
import { useRoutineDays } from '../useRoutineDays.ts';
import { RecordCover } from './ui/RecordCover.tsx';
import { RoutineSessions } from './RoutineSessions.tsx';

/**
 * A routine that was plugged in but has no session yet waits here for its first days (#345), in the week and on
 * "Heute", so that it can be followed from the stage into the calendar. Nothing is planned before the yes.
 */
export function RoutineWaits({
  profile,
  today,
  onTaken,
  onStage = false,
  kind,
}: {
  profile: Profile;
  today: IsoDate;
  onTaken?: ((text: string) => void) | undefined;
  /** Below its own title on the stage, where the person looks at it: only the days and the yes. */
  onStage?: boolean;
  /** Only the routine or only the plan (#351); both without it. */
  kind?: PathKind;
}) {
  const world = usePathWorld(profile);
  if (!world) return null;
  const waits = runningAll(world, profile, today).filter(
    (r) =>
      (!kind || (r.path.kind ?? 'long') === kind) &&
      ((r.path.kind === 'plan' && r.progress.finished) || routineWaits(world, profile, r, today)),
  );
  return waits.map((running) =>
    running.path.kind === 'plan' && running.progress.finished ? (
      <PlanOver key={running.enrollment.id} {...{ running, today, onTaken, onStage }} />
    ) : (
      <Waits key={`${running.enrollment.id} ${today}`} {...{ profile, today, world, running, onTaken, onStage }} />
    ),
  );
}

/** The end of a plan (#351): it says so once and is put away with one tap. */
function PlanOver({
  running,
  today,
  onTaken,
  onStage,
}: {
  running: Running;
  today: IsoDate;
  onTaken: ((text: string) => void) | undefined;
  onStage: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const name = running.path.name[lang];
  if (onStage) return <p>{t('plans.overText')}</p>;
  return (
    <section className="gap-card routine-waits" aria-labelledby={id}>
      <div className="gap-idea">
        <RecordCover record={routineRecord(running.path)} />
        <div>
          <h3 id={id}>{t('plans.overTitle', { name })}</h3>
          <p>{t('plans.overText')}</p>
        </div>
      </div>
      <div className="actions">
        <a className="button" href={PATH_HASH}>
          {t('plans.more')}
        </a>
        <button
          type="button"
          className="ghost"
          onClick={() =>
            void leavePath(db, running.enrollment.id, today).then(() => onTaken?.(t('mixer.unplugged', { name })))
          }
        >
          {t('plans.away')}
        </button>
      </div>
    </section>
  );
}

function Waits({
  profile,
  today,
  world,
  running,
  onTaken,
  onStage,
}: {
  profile: Profile;
  today: IsoDate;
  world: PathWorld;
  running: Running;
  onTaken: ((text: string) => void) | undefined;
  onStage: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [error, setError] = useState('');
  const state = useRoutineDays(profile, today, running.goal, world, running.turn);
  const name = running.path.name[lang];
  const week = running.turn && planWeek(running.progress);
  // The first days of anything are still missing; a plan says each week which one it is.
  const text = week
    ? t('plans.next', { n: week, count: planLength(running.path), title: running.turn!.step.title[lang] })
    : t('routine.waits');
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError('');
    try {
      await fn();
      onTaken?.(done);
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const take = () =>
    run(
      () => putSessions(profile.id, state.activityTypeId!, state.days),
      t('plan.accepted', { count: state.days.length }),
    );
  const yes = (
    <button
      type="button"
      disabled={state.busy || state.days.length === 0}
      aria-label={t('week.lane.takeLabel', { name })}
      onClick={() => void take()}
    >
      {t('week.lane.take')}
    </button>
  );
  const alert = error && <p role="alert">{error}</p>;
  if (onStage)
    return (
      <>
        <p>{text}</p>
        <RoutineSessions profile={profile} today={today} state={state} />
        <div className="mixer-acts">{yes}</div>
        {alert}
      </>
    );
  return (
    <section className="gap-card routine-waits" aria-labelledby={id}>
      <div className="gap-idea">
        <RecordCover record={routineRecord(running.path)} />
        <div>
          <h3 id={id}>{name}</h3>
          <p>{text}</p>
        </div>
      </div>
      <RoutineSessions profile={profile} today={today} state={state} />
      <div className="actions">
        {yes}
        <button
          type="button"
          className="ghost"
          onClick={() => void run(() => leavePath(db, running.enrollment.id, today), t('mixer.unplugged', { name }))}
        >
          {t('mixer.unplug')}
        </button>
      </div>
      {alert}
    </section>
  );
}
