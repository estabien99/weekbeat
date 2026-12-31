import { useTranslation } from 'react-i18next';
import type { Lang } from '../../core/index.ts';
import { kmText } from '../distance.ts';
import { meHash } from '../mePages.ts';

/** How far the free times reach on the way to a big day (#372), with the way to change them. */
export function FreeTimeNote({ km }: { km: number }) {
  const { t, i18n } = useTranslation();
  return (
    <p>
      {t('bigGoal.freeTime', { km: kmText(km, (i18n.resolvedLanguage ?? 'de') as Lang) })}{' '}
      <a href={meHash('times')}>{t('bigGoal.toTimes')}</a>
    </p>
  );
}
