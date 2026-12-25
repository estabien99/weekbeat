import type { TFunction } from 'i18next';
import type { DayPart, Lang } from '../core/index.ts';
import { weekdayNames } from './format.ts';

export const PATTERNS_HASH = '#/muster';
export const REMIX_HASH = '#/remix';

/** "Dienstagabend", "Tuesday evening". */
export const slotName = (t: TFunction, lang: Lang, day: number, part: DayPart) =>
  t('patterns.slot', { day: weekdayNames(lang)[day], part: t(`patterns.parts.${part}`) });
