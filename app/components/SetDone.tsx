import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { JourneyProgress, Lang, PracticeSet } from '../../core/index.ts';
import { errorText } from '../errorText.ts';
import { markText, stepGoal } from '../journeyText.ts';
import { nameAmount, setStep } from '../setDone.ts';
import { useDateText } from '../useDateText.ts';

/**
 * After a set of the skill (#288): it asks how many it were, where more opens the next step, and says what is missing
 * or what has just opened. The set is in already, so the question can be left alone.
 */
export function SetDone({
  progress,
  set,
  today,
  acts = 'actions',
}: {
  progress: JourneyProgress | undefined;
  /** The last set of today. */
  set: PracticeSet;
  today: string;
  /** Class of a row of buttons where it stands. */
  acts?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const id = useId();
  const [value, setValue] = useState<string>();
  const [answered, setAnswered] = useState<string>();
  const [error, setError] = useState('');
  const step = set.exerciseId ? setStep(progress, set.exerciseId, today) : undefined;
  if (!step) return null;

  const { exercise, now, opened, mark, first } = step;
  const saved = exercise.hold ? set.seconds : set.reps;
  const text = value ?? String(saved ?? '');
  const by = (n: number) => setValue(String(Math.max(1, (Number(text) || 0) + n)));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const count = Number(text);
    if (!Number.isInteger(count) || count < 1) {
      setError(t(exercise.hold ? 'errors.seconds' : 'errors.reps'));
      return;
    }
    try {
      setAnswered(count === saved ? set.id : await nameAmount(set, exercise, count));
      setError('');
      setValue(undefined);
    } catch (err) {
      setError(errorText(t, err));
    }
  };

  return (
    <>
      <div role="status" className="set-done">
        {opened && (
          <p>
            <strong>
              {t('setDone.can', { name: exercise.name[lang] })}
              {opened.next && ` ${t('setDone.opened', { name: opened.next.name[lang] })}`}
            </strong>
          </p>
        )}
        {first && (
          <p>
            <strong>{t('setDone.first', { name: exercise.name[lang] })}</strong>
          </p>
        )}
        {now && <p>{stepGoal(t, dateText, now, exercise)}</p>}
        {mark && <p>{markText(t, mark, exercise)}</p>}
      </div>
      {step.counts && answered !== set.id && (
        <form className="how-many" noValidate onSubmit={(e) => void save(e)}>
          <label htmlFor={id}>{t(exercise.hold ? 'setDone.seconds' : 'setDone.reps')}</label>
          <div className={acts}>
            <button type="button" className="ghost" aria-label={t('setDone.less')} onClick={() => by(-1)}>
              −
            </button>
            <input
              id={id}
              type="number"
              inputMode="numeric"
              min={1}
              value={text}
              aria-describedby={`${id}-hint`}
              onChange={(e) => setValue(e.target.value)}
            />
            <button type="button" className="ghost" aria-label={t('setDone.more')} onClick={() => by(1)}>
              +
            </button>
            <button type="submit">{t('common.save')}</button>
          </div>
          <p className="small" id={`${id}-hint`}>
            {t('setDone.hint')}
            {exercise.sides === 'each' && ` ${t('journey.weakerSide')}`}
          </p>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
