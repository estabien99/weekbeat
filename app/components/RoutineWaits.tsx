import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { leavePath, type IsoDate, type Lang, type Profile } from '../../core/index.ts';
import { routineRecord } from '../crate.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { usePathWorld, type PathWorld } from '../practiceData.ts';
import { routineWaits, runningRoutine, type Running } from '../routineDays.ts';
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
}: {
  profile: Profile;
  today: IsoDate;
  onTaken?: ((text: string) => void) | undefined;
  /** Below its own title on the stage, where the person looks at it: only the days and the yes. */
  onStage?: boolean;
}) {
  const world = usePathWorld(profile);
  const running = world && runningRoutine(world, profile, today);
  if (!world || !running || !routineWaits(world, profile, running)) return null;
  return (
    <Waits
      key={`${running.enrollment.id} ${today}`}
      profile={profile}
      today={today}
      world={world}
      running={running}
      onTaken={onTaken}
      onStage={onStage}
    />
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
  const state = useRoutineDays(profile, today, running.goal, world);
  const name = running.path.name[lang];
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
        <p>{t('routine.waits')}</p>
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
          <p>{t('routine.waits')}</p>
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
