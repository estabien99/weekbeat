import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ValidationError, removeStepPicture, setStepPicture, type StepPicture as Picture } from '../../core/index.ts';
import { db } from '../db.ts';
import { shrinkPicture } from '../picture.ts';

/** An own picture for a journey's step (#139): add, change or remove. It never leaves the device. */
export function StepPicture({
  profileId,
  journeyId,
  stepId,
  name,
  picture,
}: {
  profileId: string;
  journeyId: string;
  stepId: string;
  /** The step's exercise, for labels. */
  name: string;
  picture?: Picture;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const add = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    let image: string;
    try {
      image = await shrinkPicture(file);
    } catch {
      setError(t('errors.picture'));
      return;
    }
    try {
      await setStepPicture(db, { profileId, journeyId, stepId, image });
    } catch (e) {
      // Not a wrong picture: most likely the device has no room left.
      setError(t(e instanceof ValidationError ? `errors.${e.field}` : 'finale.pictureFailed'));
    }
  };
  return (
    <div className="step-picture">
      {picture && <img src={picture.image} alt={t('finale.pictureAlt', { name })} />}
      <div className="actions">
        <label className="button ghost">
          {t(picture ? 'finale.pictureChange' : 'finale.pictureAdd')}
          <span className="sr-only"> ({name})</span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void add(file);
            }}
          />
        </label>
        {picture && (
          <button
            type="button"
            className="ghost"
            aria-label={t('finale.pictureRemoveLabel', { name })}
            onClick={() => void removeStepPicture(db, picture.id)}
          >
            {t('finale.pictureRemove')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
