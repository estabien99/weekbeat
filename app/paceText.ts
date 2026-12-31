import type { TFunction } from 'i18next';
import { roundPace, type CollectGoal, type Lang, type NumberPace } from '../core/index.ts';
import type { AimNow } from './aimWeek.ts';
import { localeOf } from './format.ts';

const WEEKS_A_MONTH = 365.25 / 12 / 7;

/** "6 km", "2 Einheiten", "40 Wiederholungen". */
export function weekAmount(t: TFunction, lang: Lang, goal: CollectGoal, amount: number): string {
  const n = roundPace(amount);
  const text = new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: 1 }).format(n);
  return t(`aim.pace.${goal.kind === 'number' ? 'reps' : goal.unit}`, { count: n, n: text });
}

/** What an amount means for a week, next to what the last weeks brought. A session every other week is told by month. */
export function paceText(
  t: TFunction,
  lang: Lang,
  goal: CollectGoal,
  { perWeek, lately }: NumberPace,
  /** On the goal's line it says what is enough; in the form it only says what the amount means. */
  enough = false,
): { need: string; lately: string } {
  const whole = goal.kind === 'number' || goal.unit !== 'km';
  const monthly = whole && perWeek !== undefined && perWeek < 1;
  const tell = (n: number) => weekAmount(t, lang, goal, whole ? Math.max(1, Math.round(n)) : n);
  return {
    need:
      perWeek === undefined
        ? t('aim.pace.open')
        : t(`aim.pace.${enough ? (monthly ? 'enoughMonth' : 'enoughWeek') : monthly ? 'month' : 'week'}`, {
            amount: tell(monthly ? perWeek * WEEKS_A_MONTH : perWeek),
          }),
    lately: lately > 0 ? t('aim.pace.lately', { amount: weekAmount(t, lang, goal, lately) }) : t('aim.pace.unknown'),
  };
}

/** What this week brought and what is enough: nothing is ever called late. Empty without an end, and once it is reached. */
export function weekText(t: TFunction, lang: Lang, now: Extract<AimNow, { kind: 'number' }>): string {
  const { goal, done, week, perWeek } = now;
  if (perWeek === undefined || done >= goal.target) return '';
  const { need } = paceText(t, lang, goal, { left: 0, perWeek, lately: 0 }, true);
  if (week <= 0) return need;
  const did = weekAmount(t, lang, goal, week);
  return roundPace(week) >= roundPace(perWeek) ? t('aim.pace.full', { did }) : `${t('aim.pace.did', { did })} ${need}`;
}
