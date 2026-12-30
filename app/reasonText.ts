import type { I18nText, Lang } from '../core/index.ts';

/** "Bouldern am Dienstag: war zuletzt nicht dran." without the name and day that stand right above it (#320). */
export function reasonText(why: I18nText, lang: Lang): string | undefined {
  const text = why[lang].replace(/^[^:.]+ (?:am|on) \p{L}+(?:: |\.\s*)/u, '');
  return text ? text[0]!.toLocaleUpperCase(lang) + text.slice(1) : undefined;
}
