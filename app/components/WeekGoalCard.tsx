import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, setGoals, toIsoDate, type Profile, type WeeklyGoal } from '../../core/index.ts';
import { db } from '../db.ts';

/** The one goal for the whole week (#210), for everyone who wants it simple. */
export function WeekGoalCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const id = useId();
  const [target, setTarget] = useState(String(profile.goals[0]?.target ?? 3));
  const [kind, setKind] = useState<WeeklyGoal['kind']>(profile.goals[0]?.kind ?? 'sessions');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const goal: WeeklyGoal = { kind, target: target.trim() === '' ? Number.NaN : Number(target) };
      await setGoals(db, profile.id, [goal, ...profile.goals.slice(1)], toIsoDate(new Date()));
      setError(null);
      setMessage(t('band.saved'));
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };
  return (
    <form className="card" aria-labelledby={`${id}-title`} onSubmit={(e) => void submit(e)} noValidate>
      <h3 id={`${id}-title`}>{t('profile.goal')}</h3>
      <div className="row">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          aria-label={t('profile.goalTarget')}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <select
          aria-label={t('profile.goalKind')}
          value={kind}
          onChange={(e) => setKind(e.target.value as WeeklyGoal['kind'])}
        >
          <option value="sessions">{t('profile.goalKinds.sessions')}</option>
          <option value="minutes">{t('profile.goalKinds.minutes')}</option>
        </select>
        <span className="muted">{t('profile.perWeek')}</span>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('common.save')}</button>
      </div>
      <p role="status" className="ok">
        {message}
      </p>
    </form>
  );
}
