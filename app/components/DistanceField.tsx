import { useTranslation } from 'react-i18next';

/** Kilometres of an outing, optional (#210). */
export function DistanceField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <label className="inline">
      <span>{t('distance.label')}</span>
      <input inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
