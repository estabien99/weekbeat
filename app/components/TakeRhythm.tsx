import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, enrollPath, pathById, type Lang, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';

/** One tap takes the rhythm a journey needs (#177); with another one running it says that this switches. */
export function TakeRhythm({
  profile,
  today,
  pathId,
  switches,
}: {
  profile: Profile;
  today: string;
  pathId: string;
  switches: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [error, setError] = useState('');
  const take = async () => {
    setError('');
    try {
      await enrollPath(db, profile.id, pathId, today);
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };
  return (
    <>
      <button type="button" className="ghost" onClick={() => void take()}>
        {t(switches ? 'path.switchTo' : 'path.rhythm.take', { name: pathById(pathId)?.name[lang] })}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
