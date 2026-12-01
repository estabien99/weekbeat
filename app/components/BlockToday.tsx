import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addPracticeSet,
  blockProgress,
  isPaused,
  practiceDose,
  removePracticeSet,
  type Exercise,
  type Lang,
  type PracticeBlock,
  type PracticeSet,
  type Profile,
} from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { SetSegments } from './ui/SetSegments.tsx';

const pad = (n: number) => String(n).padStart(2, '0');
const nowIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Today's part of a running Übungsblock: the day target, the sets as segments, "Satz erledigt" and undo.
 * Never to failure: the target is the tested maximum minus the repetitions kept in reserve.
 */
export function BlockToday({
  profile,
  block,
  exercise,
  sets,
  today,
  headingLevel = 3,
}: {
  profile: Profile;
  block: PracticeBlock;
  exercise?: Exercise;
  sets: PracticeSet[];
  today: string;
  headingLevel?: 2 | 3;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [error, setError] = useState('');
  const progress = blockProgress(block, sets, profile, today);
  const dose = exercise ? practiceDose(exercise, block.test.reps, knowledgeRules) : undefined;
  const resting = isPaused(profile, today);
  const todays = sets
    .filter((s) => s.blockId === block.id && s.at.startsWith(today))
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = todays[todays.length - 1];
  const done = todays.length;
  const Heading = `h${headingLevel}` as 'h2' | 'h3';
  const name = exercise?.name[lang] ?? t('practice.unknownExercise');

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  return (
    <div className="stack practice-today">
      <Heading>{t('practice.blockTitle', { name })}</Heading>
      <p className="muted">{t('practice.daysDone', { done: progress.doneDays, count: progress.plannedDays })}</p>
      {resting ? (
        <p>{t('practice.resting')}</p>
      ) : progress.today ? (
        <>
          <p>
            <strong>{t('practice.todaySets', { done, count: block.setsPerDay })}</strong>
            {dose && !dose.tooHard && (
              <>
                {' · '}
                {dose.reps.min === dose.reps.max
                  ? t('practice.repsEach', { count: dose.reps.max })
                  : t('practice.repsRange', { min: dose.reps.min, max: dose.reps.max })}
              </>
            )}
          </p>
          <SetSegments
            done={done}
            target={block.setsPerDay}
            label={t('practice.todaySets', { done, count: block.setsPerDay })}
          />
          <p className="muted small">{t('practice.neverToFailure')}</p>
          <div className="actions">
            <button
              type="button"
              className="cta"
              onClick={() => void run(() => addPracticeSet(db, { blockId: block.id, at: nowIso(), source: 'tap' }))}
            >
              {t('practice.setDone')}
            </button>
            {last && (
              <button type="button" className="ghost" onClick={() => void run(() => removePracticeSet(db, last.id))}>
                {t('practice.undo')}
              </button>
            )}
          </div>
        </>
      ) : (
        <p>{progress.retestDue ? t('practice.retestDueShort') : t('practice.restDay')}</p>
      )}
      <p role="alert" className="error">
        {error}
      </p>
    </div>
  );
}
