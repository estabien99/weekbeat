import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Lang, Profile } from '../core/index.ts';
import { GOOGLE_CLIENT_ID, googleStatus } from './googleCalendar.ts';

/** The person's Google Calendar connection; null without one, undefined only while loading. */
export function useGoogleStatus(profile: Profile | undefined) {
  const { i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return useLiveQuery(
    async () => (profile && GOOGLE_CLIENT_ID ? await googleStatus(profile.id, new Date(), lang) : null),
    [profile?.id, lang],
  );
}
