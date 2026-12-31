import { useTranslation } from 'react-i18next';
import { ACTIVITY_CATEGORIES, type ActivityType, type Id, type Lang } from '../../core/index.ts';

/** Options of an activity list: what the person likes first, the rest by kind, so the long list stays findable. */
export function ActivityOptions({
  activities,
  hobbies,
  prefix = '',
  name,
}: {
  /** In the order they should show within their group. */
  activities: readonly ActivityType[];
  hobbies: readonly Id[];
  /** Goes in front of each value. */
  prefix?: string;
  /** What an activity is called here; its own name without it. */
  name?: (activity: ActivityType) => string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const rest = activities.filter((a) => !hobbies.includes(a.id));
  const groups = [
    { label: t('activityGroups.liked'), of: activities.filter((a) => hobbies.includes(a.id)) },
    ...ACTIVITY_CATEGORIES.map((c) => ({
      label: t(`activityCategories.${c}`),
      of: rest.filter((a) => a.category === c),
    })),
  ];
  return groups
    .filter((g) => g.of.length > 0)
    .map((g) => (
      <optgroup key={g.label} label={g.label}>
        {g.of.map((a) => (
          <option key={a.id} value={prefix + a.id}>
            {name ? name(a) : a.name[lang]}
          </option>
        ))}
      </optgroup>
    ));
}
