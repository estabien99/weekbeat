import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, NewProfile } from '../../core/index.ts';

/** Name and language of a person; the parent owns the form and submit. */
export function ProfileFields({ value, onChange }: { value: NewProfile; onChange: (v: NewProfile) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('profile.name')}</label>
        <input
          id={`${id}-name`}
          value={value.name}
          required
          autoComplete="given-name"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-lang`}>{t('profile.lang')}</label>
        <select
          id={`${id}-lang`}
          value={value.lang}
          onChange={(e) => onChange({ ...value, lang: e.target.value as Lang })}
        >
          <option value="de">Deutsch</option>
          <option value="en">English</option>
        </select>
      </div>
    </>
  );
}
