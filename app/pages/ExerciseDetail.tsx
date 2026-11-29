import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteCustomExercise, type Exercise, type Id, type Lang } from '../../core/index.ts';
import { OwnExerciseForm } from '../components/OwnExerciseForm.tsx';
import { Chips } from '../components/ui/Chips.tsx';
import { db } from '../db.ts';
import {
  EXERCISES_HASH,
  LICENCE_URL,
  SOURCES_HASH,
  exerciseHash,
  licenceName,
  setFlash,
  useExercises,
} from '../exerciseLibrary.ts';

/** One exercise: steps, muscles, equipment, variants and where the text comes from. Never a dose. */
export function ExerciseDetail({ exerciseId, activeId }: { exerciseId: Id; activeId?: Id }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view');
  const [status, setStatus] = useState('');
  const exercise = exercises?.find((e) => e.id === exerciseId);
  const name = exercise?.name[lang];

  // Each exercise (also via the easier/harder links) starts at its heading and names the browser tab.
  const loaded = exercises !== undefined;
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);
  useEffect(() => {
    document.title = t('app.pageTitle', { page: name ?? t('exercises.title') });
  }, [name, t]);

  if (!exercises) return null;
  const back = (
    <p>
      <a href={EXERCISES_HASH}>‹ {t('exercises.back')}</a>
    </p>
  );
  if (!exercise) {
    return (
      <section aria-labelledby="exercise-title" className="stack">
        {back}
        <h2 id="exercise-title" ref={heading} tabIndex={-1}>
          {t('exercises.title')}
        </h2>
        <p>{t('exercises.notFound')}</p>
      </section>
    );
  }
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const easier = exercise.easierId ? byId.get(exercise.easierId) : undefined;
  const harder = exercise.harderId ? byId.get(exercise.harderId) : undefined;
  const steps = exercise.steps[lang];
  const facts = [t(`exerciseCategories.${exercise.category}`)];
  if (exercise.sides) facts.push(t(`exercises.sides.${exercise.sides}`));

  return (
    <article aria-labelledby="exercise-title" className="stack exercise">
      {back}
      <h2 id="exercise-title" ref={heading} tabIndex={-1}>
        {exercise.name[lang]}
      </h2>
      <p className="muted">{facts.join(' · ')}</p>
      <p role="status" className="ok">
        {status}
      </p>

      {mode === 'edit' && exercise.source.kind === 'own' ? (
        <div className="card">
          <OwnExerciseForm
            existing={exercise}
            createdBy={activeId}
            onSaved={() => {
              setMode('view');
              setStatus(t('common.saved'));
              heading.current?.focus();
            }}
            onCancel={() => {
              setMode('view');
              heading.current?.focus();
            }}
          />
        </div>
      ) : (
        <>
          <section className="card" aria-labelledby="exercise-steps">
            <h3 id="exercise-steps">{t('exercises.howTo')}</h3>
            {steps.length ? (
              <ol className="steps">
                {steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            ) : (
              <p className="muted">{t('exercises.noSteps')}</p>
            )}
            {exercise.note && (
              <>
                <h4>{t('exercises.note')}</h4>
                <p className="pre-line">{exercise.note}</p>
              </>
            )}
          </section>

          <section className="card stack" aria-labelledby="exercise-muscles">
            <h3 id="exercise-muscles">{t('exercises.muscles')}</h3>
            {exercise.primary.length + exercise.secondary.length === 0 ? (
              <p className="muted">{exercise.source.kind === 'own' ? '–' : t('exercises.noMuscles')}</p>
            ) : (
              <dl className="muscle-facts">
                {exercise.primary.length > 0 && (
                  <div>
                    <dt>{t('exercises.primary')}</dt>
                    <dd>
                      <Chips items={exercise.primary.map((m) => ({ text: t(`muscleGroups.${m}`) }))} />
                    </dd>
                  </div>
                )}
                {exercise.secondary.length > 0 && (
                  <div>
                    <dt>{t('exercises.secondary')}</dt>
                    <dd>
                      <Chips items={exercise.secondary.map((m) => ({ text: t(`muscleGroups.${m}`) }))} />
                    </dd>
                  </div>
                )}
              </dl>
            )}
            <h3>{t('exercises.equipment')}</h3>
            <p>{exercise.equipment.map((x) => t(`equipment.${x}`)).join(', ')}</p>
          </section>

          {(easier || harder) && (
            <section className="card" aria-labelledby="exercise-variants">
              <h3 id="exercise-variants">{t('exercises.variants')}</h3>
              <ul className="link-list">
                {easier && (
                  <li>
                    <a href={exerciseHash(easier.id)}>{t('exercises.easier', { name: easier.name[lang] })}</a>
                  </li>
                )}
                {harder && (
                  <li>
                    <a href={exerciseHash(harder.id)}>{t('exercises.harder', { name: harder.name[lang] })}</a>
                  </li>
                )}
              </ul>
            </section>
          )}

          <Attribution exercise={exercise} />

          {exercise.source.kind === 'own' && (
            <div className="card">
              {mode === 'confirm' ? (
                <ConfirmRemove
                  name={exercise.name[lang]}
                  onYes={async () => {
                    await deleteCustomExercise(db, exercise.id);
                    setFlash(t('common.removed', { name: exercise.name[lang] }));
                    location.hash = EXERCISES_HASH;
                  }}
                  onNo={() => setMode('view')}
                />
              ) : (
                <div className="actions">
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setStatus('');
                      setMode('edit');
                    }}
                  >
                    {t('common.editNamed', { name: exercise.name[lang] })}
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setStatus('');
                      setMode('confirm');
                    }}
                  >
                    {t('common.removeNamed', { name: exercise.name[lang] })}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

/** Attribution as CC BY-SA asks: who wrote the original, its licence, the link, and that we changed it. */
function Attribution({ exercise }: { exercise: Exercise }) {
  const { t } = useTranslation();
  const s = exercise.source;
  return (
    <section className="card stack" aria-labelledby="exercise-source">
      <h3 id="exercise-source">{t('exercises.source')}</h3>
      {s.kind === 'own' ? (
        <p>{t('exercises.ownSource')}</p>
      ) : (
        <>
          <p>
            {s.kind === 'wger' ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {t('exercises.fromWger', { id: s.wgerId })}
                <span className="sr-only"> {t('common.newTab')}</span>
              </a>
            ) : s.url ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {t('exercises.fromPack', { pack: s.pack })}
                <span className="sr-only"> {t('common.newTab')}</span>
              </a>
            ) : (
              t('exercises.fromPack', { pack: s.pack })
            )}
          </p>
          <p>{t('exercises.authors', { list: s.authors.join(', ') })}</p>
          <p>
            {t('exercises.licence')}{' '}
            <a href={LICENCE_URL[s.licence]} target="_blank" rel="noopener noreferrer">
              {licenceName(s.licence)}
              <span className="sr-only"> {t('common.newTab')}</span>
            </a>
          </p>
          <p>{t(`exercises.changes.${s.changes}`)}</p>
          {s.kind === 'wger' && <p>{t('exercises.sharedAs')}</p>}
          <p>
            <a href={SOURCES_HASH}>{t('exercises.sourcesLink')}</a>
          </p>
        </>
      )}
    </section>
  );
}

function ConfirmRemove({ name, onYes, onNo }: { name: string; onYes: () => Promise<void>; onNo: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="confirm">
      <p ref={ref} tabIndex={-1}>
        {t('exercises.removeConfirm', { name })}
      </p>
      <div className="actions">
        <button type="button" className="danger" onClick={() => void onYes()}>
          {t('common.removeConfirm')}
        </button>
        <button type="button" className="ghost" onClick={onNo}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
