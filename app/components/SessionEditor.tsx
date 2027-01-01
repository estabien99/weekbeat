import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  EFFORTS,
  WORKOUT_TEMPLATES,
  hasRideKinds,
  getHousehold,
  intervalMinutes,
  intervalsOf,
  roundsOf,
  addOwnSession,
  buildWorkout,
  editSession,
  putOffBy,
  recentWorkouts,
  removeSession,
  startWorkoutWith,
  workoutOf,
  workoutTemplate,
  type Effort,
  type Exercise,
  type Id,
  type IsoDate,
  type Lang,
  type PlannedSession,
  type Profile,
  type WorkoutTemplate,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { goalFocus } from '../goalFocus.ts';
import { gearAt } from '../gearAt.ts';
import { historyFor } from '../workoutHistory.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { localeOf } from '../format.ts';
import { ConfirmRemove } from './ConfirmRemove.tsx';
import { ActivityOptions } from './ActivityOptions.tsx';
import { StartEnd } from './StartEnd.tsx';
import { usualLength } from '../usualLength.ts';
import { useStartEnd } from '../useStartEnd.ts';

const WORKOUT = 'workout:';
const ACTIVITY = 'activity:';
/** The day of the person's own plan the session is (#230), as it stands. */
const PLAN_DAY = 'plan-day';

/**
 * Adds an own session to a day, or changes a planned one: what (a built-in workout or any activity), day, start and
 * end; a planned session can also be removed. Days run from today to the end of the shown week: past days are
 * logged, not planned. Saved on this device only.
 */
export function SessionEditor({
  profile,
  days,
  day,
  defaultTime,
  session,
  workoutId,
  startWith,
  own,
  activityId,
  onDone,
  onCancel,
}: {
  profile: Profile;
  /** Days that can be picked (today or later in the shown week). */
  days: readonly IsoDate[];
  /** The day the editor opened on. */
  day: IsoDate;
  /** Start time offered for a new session (the day's first free window, if any). */
  defaultTime: string;
  /** The session to change; none adds a new one. */
  session?: PlannedSession;
  /** Built-in workout offered first for a new session. */
  workoutId?: Id;
  /** Exercise a built-in workout starts with where it fits (a journey's step). */
  startWith?: Exercise;
  /** Starts with the person's own activities, not with a workout (something to do with a friend). */
  own?: boolean;
  /** The activity offered first for a new session. */
  activityId?: Id;
  /** `added` is the new session, none after a change. */
  onDone: (text: string, added?: Id) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const exercises = useExercises(lang);
  const past = useLiveQuery(async () => {
    const [sessions, logs, sets] = await Promise.all([
      db.plannedSessions.toArray(),
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.workoutSets.where('profileId').equals(profile.id).toArray(),
    ]);
    return { sessions, logs, putOff: putOffBy(profile.id, sessions, sets) };
  }, [profile.id]);
  const recent = past && recentWorkouts(past.sessions, profile.id, session?.id);
  const gear = useLiveQuery(async () => (await getHousehold(db))?.gear, []);
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'short' });
  const activities = [...activityCatalogue].sort(
    (a, b) =>
      Number(profile.hobbies.includes(b.id)) - Number(profile.hobbies.includes(a.id)) ||
      a.name[lang].localeCompare(b.name[lang], lang),
  );
  const [what, setWhat] = useState(() =>
    session
      ? session.planDay
        ? PLAN_DAY
        : session.workout
          ? WORKOUT + session.workout.templateId
          : ACTIVITY + session.activityTypeId
      : activityId
        ? ACTIVITY + activityId
        : !own && (workoutId ?? WORKOUT_TEMPLATES[0]?.id)
          ? WORKOUT + (workoutId ?? WORKOUT_TEMPLATES[0]?.id)
          : ACTIVITY + (activities[0]?.id ?? ''),
  );
  const [date, setDate] = useState(session ? session.start.slice(0, 10) : day);
  const times = useStartEnd(
    session ? session.start.slice(11, 16) : defaultTime,
    session?.durationMin ?? profile.preferredSessionMin ?? usualLength(profile, activityId ?? '', [], []),
  );
  const [effort, setEffort] = useState<Effort | ''>(session?.effort ?? '');
  const [booked, setBooked] = useState(!!session?.booking);
  const [className, setClassName] = useState(session?.booking?.name ?? '');
  const [placeId, setPlaceId] = useState(session?.placeId ?? '');
  const [cancelBy, setCancelBy] = useState(session?.booking?.cancelBy?.slice(0, 16) ?? '');
  const places = useLiveQuery(() => db.places.toArray(), []);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => heading.current?.focus(), []);

  const owned = gearAt({ start: date, placeId }, gear, places ?? [], profile);
  // Built-in workouts with at least one usable exercise (the library always has some; own packs may add more).
  const build = (tpl: WorkoutTemplate) => {
    if (!exercises || !past || !recent) return undefined;
    const start = `${date}T${times.time}`;
    const plain = buildWorkout(tpl, exercises, knowledgeRules, recent, {
      level: profile.level,
      owned,
      history: historyFor(
        { ...(session ? { id: session.id } : {}), profileId: profile.id, start },
        past,
        exercises,
      )(tpl),
      goal: goalFocus(profile),
    });
    return startWith ? startWorkoutWith(plain, tpl, startWith, exercises, knowledgeRules, owned) : plain;
  };
  // A run of a plan stays one, though nobody can pick it here (#354).
  const planRun = session?.workout?.run && workoutTemplate(session.workout.templateId);
  const workouts = [...(planRun ? [planRun] : []), ...WORKOUT_TEMPLATES]
    .map((tpl) => ({
      tpl,
      // The session keeps its own exercises as long as the workout stays the same.
      built: session?.workout?.templateId === tpl.id ? session.workout : build(tpl),
    }))
    .filter((w) => w.tpl === planRun || !exercises || !recent || (w.built?.exerciseIds.length ?? 0) > 0);

  // The clock decides how long a timed workout takes.
  const timedMin = (value: string) => {
    const tpl = WORKOUT_TEMPLATES.find((x) => WORKOUT + x.id === value);
    const times = tpl && intervalsOf(tpl, knowledgeRules);
    return times && intervalMinutes(times);
  };
  const pick = (value: string) => {
    setWhat(value);
    const tpl = WORKOUT_TEMPLATES.find((x) => WORKOUT + x.id === value);
    const min = timedMin(value) ?? (tpl && roundsOf(tpl, knowledgeRules)?.usual);
    if (min) times.setDuration(min);
  };

  const activity = what.startsWith(ACTIVITY)
    ? activityCatalogue.find((a) => a.id === what.slice(ACTIVITY.length))
    : undefined;
  const ride = !booked && hasRideKinds(activity);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (times.problem) {
      setError(t(times.problem));
      return;
    }
    let change;
    if (what === PLAN_DAY && session) {
      change = {
        activityTypeId: session.activityTypeId,
        ...(session.workout ? { workout: session.workout } : {}),
      };
    } else if (what.startsWith(WORKOUT)) {
      const w = workouts.find((x) => x.tpl.id === what.slice(WORKOUT.length));
      if (!w?.built) return; // still loading
      change = {
        activityTypeId: w.tpl.activityTypeId,
        workout: workoutOf({ ...w.built, templateId: w.tpl.id }),
      };
    } else {
      change = { activityTypeId: what.slice(ACTIVITY.length) };
    }
    const full = {
      ...change,
      start: `${date}T${times.time}`,
      durationMin: times.duration ?? Number.NaN,
      ...(ride ? { effort: effort || null } : {}),
      ...(booked
        ? { booking: { name: className, ...(cancelBy ? { cancelBy } : {}) }, ...(placeId ? { placeId } : {}) }
        : {}),
    };
    try {
      const added = session ? undefined : await addOwnSession(db, profile.id, full);
      if (session) await editSession(db, session.id, full);
      onDone(t(session ? 'editor.changed' : 'editor.added'), added?.id);
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };

  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t(session ? 'editor.editTitle' : 'editor.addTitle')}
      </h4>
      {!startWith && (
        <label className="choice">
          <input
            type="checkbox"
            checked={booked}
            onChange={(e) => {
              setBooked(e.target.checked);
              // A class is an activity, never one of Weekbeat's workouts.
              if (e.target.checked && !what.startsWith(ACTIVITY)) setWhat(ACTIVITY + (activities[0]?.id ?? ''));
            }}
          />
          <span>{t('booking.is')}</span>
        </label>
      )}
      <div className="field">
        <label htmlFor={`${id}-what`}>{t('editor.what')}</label>
        <select id={`${id}-what`} value={what} onChange={(e) => pick(e.target.value)}>
          {!booked && session?.planDay && <option value={PLAN_DAY}>{session.planDay.name}</option>}
          {!booked && (
            <optgroup label={t('editor.workouts')}>
              {workouts.map(({ tpl }) => (
                <option key={tpl.id} value={WORKOUT + tpl.id}>
                  {tpl.name[lang]}
                </option>
              ))}
            </optgroup>
          )}
          <ActivityOptions activities={activities} hobbies={profile.hobbies} prefix={ACTIVITY} />
        </select>
      </div>
      {ride && (
        <div className="field">
          <label htmlFor={`${id}-kind`}>{t('editor.ride')}</label>
          <select
            id={`${id}-kind`}
            value={effort}
            aria-describedby={effort ? `${id}-kind-hint` : undefined}
            onChange={(e) => setEffort(e.target.value as Effort | '')}
          >
            <option value="">{t('editor.rideAny')}</option>
            {EFFORTS.map((e) => (
              <option key={e} value={e}>
                {t(`bigGoal.effort.${e}`)}
              </option>
            ))}
          </select>
          {effort && (
            <p id={`${id}-kind-hint`} className="muted small">
              {t(`editor.rideHint.${effort}`)}
            </p>
          )}
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-day`}>{t('manualLog.day')}</label>
        <select id={`${id}-day`} value={date} onChange={(e) => setDate(e.target.value)}>
          {(days.includes(date) ? days : [date, ...days]).map((d) => (
            <option key={d} value={d}>
              {dayFmt.format(new Date(`${d}T12:00`))}
            </option>
          ))}
        </select>
      </div>
      <StartEnd times={times} fixedLength={timedMin(what) !== undefined} onChange={() => setError(null)} />
      {booked && (
        <>
          <div className="field">
            <label htmlFor={`${id}-class`}>{t('booking.name')}</label>
            <input
              id={`${id}-class`}
              autoComplete="off"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-place`}>{t('booking.place')}</label>
            <select id={`${id}-place`} value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
              <option value="">{t('booking.noPlace')}</option>
              {[...(places ?? [])]
                .sort((a, b) => a.name.localeCompare(b.name, lang))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-cancel`}>{t('booking.cancelBy')}</label>
            <input
              id={`${id}-cancel`}
              type="datetime-local"
              value={cancelBy}
              max={`${date}T${times.time}`}
              aria-describedby={`${id}-cancel-hint`}
              onChange={(e) => setCancelBy(e.target.value)}
            />
            <p id={`${id}-cancel-hint`} className="muted small">
              {t('booking.cancelByHint')}
            </p>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {removing && session ? (
        <ConfirmRemove
          text={t('editor.removeQuestion')}
          onYes={async () => {
            await removeSession(db, session.id);
            onDone(t('editor.removed'));
          }}
          onNo={() => setRemoving(false)}
        />
      ) : (
        <>
          <div className="actions">
            <button type="submit">{t('common.save')}</button>
            <button type="button" className="ghost" onClick={onCancel}>
              {t('common.cancel')}
            </button>
          </div>
          {session && (
            <button type="button" className="quiet" onClick={() => setRemoving(true)}>
              {t('editor.remove')}
            </button>
          )}
        </>
      )}
    </form>
  );
}
