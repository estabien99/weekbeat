import { useTranslation } from 'react-i18next';
import type { Lang } from '../../core/index.ts';
import { localeOf, weekdayNames } from '../format.ts';

/** "Am selben Tag aktiv: Montag und Mittwoch." Nothing without a shared day. */
export function SharedDays({ days }: { days: readonly number[] }) {
  const { t, i18n } = useTranslation();
  if (days.length === 0) return null;
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const names = weekdayNames(lang);
  const list = new Intl.ListFormat(localeOf(lang), { type: 'conjunction' }).format(days.map((d) => names[d]!));
  return <p className="shared-days">{t('season.together', { days: list })}</p>;
}
