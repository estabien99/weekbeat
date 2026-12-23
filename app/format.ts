import { toIsoDate, type Lang } from '../core/index.ts';

export const LOCALE: Record<Lang, string> = { de: 'de-DE', en: 'en-GB' };

export function localeOf(lang: string | undefined): string {
  return lang === 'en' ? LOCALE.en : LOCALE.de;
}

/** Monday-first weekday names in the UI language. */
export function weekdayNames(lang: string | undefined, style: 'long' | 'short' = 'long'): string[] {
  const fmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: style });
  // 5 Jan 2026 is a Monday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 0, 5 + i)));
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** End time ("HH:mm") of something that starts at `start` (ISO date-time) and lasts `durationMin` minutes. */
export function endTime(start: string, durationMin: number): string {
  const [h = 0, m = 0] = start.slice(11, 16).split(':').map(Number);
  const end = h * 60 + m + durationMin;
  return `${pad2(Math.floor(end / 60) % 24)}:${pad2(end % 60)}`;
}

/** Local date and time as stored: YYYY-MM-DDTHH:mm. */
export function localDateTime(d: Date): string {
  return `${toIsoDate(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
