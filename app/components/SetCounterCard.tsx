import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addMicroSet,
  familyOf,
  householdCounter,
  isPaused,
  ownTests,
  removePracticeSet,
  variantOfDay,
  weeklyCounter,
  type Exercise,
  type Id,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { localDateTime } from '../format.ts';
import { SetSegments } from './ui/SetSegments.tsx';

/** The family the counter offers for now (owner decision 01.12.2026: push-ups first). */
const FAMILY: Id = 'push-up';

/**
 * Weekly counter of micro sets with "Variante des Tages" (#107). The per-set cap comes from the person's own test,
 * the weekly goal from the sourced set rules; the count stops at the goal's maximum and nothing is lost on a
 * missed day. In a cooperative household it also shows the household's shared total, no per-person numbers.
 */
export function SetCounterCard({
  profile,
  today,
  exercises,
}: {
  profile: Profile;
  today: string;
  exercises: Exercise[];
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const repsId = useId();
  const [reps, setReps] = useState('');
  const [error, setError] = useState('');
  const [retesting, setRetesting] = useState(false);
  // Set number just added: marks that segment for a short, calm pulse (none with reduced motion) and a status line.
  const [added, setAdded] = useState<number | null>(null);
  const data = useLiveQuery(async () => {
    const household = await db.households.get(profile.householdId);
    const members = household?.memberIds ?? [profile.id];
    const [profiles, sets, blocks] = await Promise.all([
      db.profiles.bulkGet(members),
      db.practiceSets.where('profileId').anyOf(members).toArray(),
      db.practiceBlocks.where('profileId').anyOf(members).toArray(),
    ]);
    return { household, profiles: profiles.filter((p) => p !== undefined), sets, blocks };
  }, [profile.id, profile.householdId]);
  if (data === undefined) return null;
  if (isPaused(profile, today)) return null;

  const tests = ownTests(profile.id, data.sets, data.blocks);
  const started = tests.some((x) => familyOf(x.exerciseId, exercises) === FAMILY);
  const day = variantOfDay({ familyId: FAMILY, exercises, tests, rules: knowledgeRules, day: today });
  const counter = weeklyCounter({
    profile,
    familyId: FAMILY,
    sets: data.sets,
    exercises,
    rules: knowledgeRules,
    today,
  });
  if (!day || !counter) return null;
  const shared = data.household
    ? householdCounter({
        household: data.household,
        profiles: data.profiles,
        familyId: FAMILY,
        sets: data.sets,
        blocks: data.blocks,
        exercises,
        rules: knowledgeRules,
        today,
      })
    : undefined;
  const name = (id: Id) => exercises.find((e) => e.id === id)?.name[lang] ?? id;
  const doing = day.insteadId ?? day.exercise.id;
  const dose = day.insteadId ? undefined : day.dose;
  const needsTest = !day.dose || retesting;
  const mine = data.sets
    .filter(
      (s) =>
        s.profileId === profile.id &&
        !!s.exerciseId &&
        familyOf(s.exerciseId, exercises) === FAMILY &&
        !s.test &&
        s.at.startsWith(today),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = mine[mine.length - 1];

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
      return false;
    }
  };
  const saveTest = async () => {
    const n = Number(reps);
    if (!Number.isInteger(n) || n < 1) {
      setError(t('errors.reps'));
      return;
    }
    const ok = await run(() =>
      addMicroSet(db, {
        profileId: profile.id,
        exerciseId: day.exercise.id,
        at: localDateTime(new Date()),
        reps: n,
        test: true,
        source: 'tap',
      }),
    );
    if (ok) {
      setReps('');
      setRetesting(false);
    }
  };

  const testForm = (
    <div className="stack">
      <p className="muted small">{t('practice.testHint')}</p>
      <div className="field">
        <label htmlFor={repsId}>{t('counter.testReps', { name: name(day.exercise.id) })}</label>
        <input
          id={repsId}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={reps}
          onChange={(e) => setReps(e.target.value)}
        />
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={() => void saveTest()}>
          {t('counter.saveTest')}
        </button>
        {retesting && (
          <button type="button" className="ghost" onClick={() => setRetesting(false)}>
            {t('common.cancel')}
          </button>
        )}
      </div>
    </div>
  );

  if (!started) {
    return (
      <section className="card stack" aria-labelledby="counter-title">
        <details>
          <summary>
            <span id="counter-title">{t('counter.startTitle')}</span>
          </summary>
          <div className="stack">
            <p className="muted">{t('counter.startIntro')}</p>
            {testForm}
          </div>
        </details>
        <p role="alert" className="error">
          {error}
        </p>
      </section>
    );
  }

  const counted = t('counter.week', { count: counter.counted, min: counter.goal.min, max: counter.goal.max });
  return (
    <section className="card stack" aria-labelledby="counter-title">
      <p className="eyebrow">{t('counter.eyebrow')}</p>
      <h3 id="counter-title">{name(doing)}</h3>
      {day.insteadId && <p>{t('counter.instead', { name: name(day.exercise.id) })}</p>}
      {dose && !needsTest && (
        <p>
          {dose.reps.min === dose.reps.max
            ? t('practice.repsEach', { count: dose.reps.max })
            : t('practice.repsRange', { min: dose.reps.min, max: dose.reps.max })}
          <span className="muted"> · {t('practice.neverToFailure')}</span>
        </p>
      )}
      {needsTest ? (
        <>
          {!day.dose && <p>{t('counter.newVariant')}</p>}
          {testForm}
        </>
      ) : (
        <div className="actions">
          <button
            type="button"
            className="cta"
            onClick={() =>
              void run(() =>
                addMicroSet(db, {
                  profileId: profile.id,
                  exerciseId: doing,
                  at: localDateTime(new Date()),
                  source: 'tap',
                }),
              ).then((ok) => ok && setAdded(counter.counted + 1))
            }
          >
            {t('counter.addSet')}
          </button>
          {last && (
            <button
              type="button"
              className="ghost"
              onClick={() => void run(() => removePracticeSet(db, last.id)).then(() => setAdded(null))}
            >
              {t('practice.undo')}
            </button>
          )}
          <button type="button" className="ghost" onClick={() => setRetesting(true)}>
            {t('counter.retest')}
          </button>
        </div>
      )}
      <p>
        <strong>{counted}</strong>
      </p>
      <SetSegments
        done={counter.counted}
        target={counter.goal.max}
        label={counted}
        {...(added !== null && added === counter.counted ? { pulse: added } : {})}
      />
      <p role="status" className="ok small">
        {added !== null && added === counter.counted
          ? t(counter.reached ? 'counter.addedReached' : 'counter.added', { count: counter.counted })
          : ''}
      </p>
      <p className="muted small">{counter.reached ? t('counter.reached') : t('counter.noLoss')}</p>
      {shared && (
        <p className="muted">
          {t('counter.household', { count: shared.done, min: shared.goal.min, max: shared.goal.max })}
        </p>
      )}
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
