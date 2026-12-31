import { useTranslation } from 'react-i18next';
import { ACTIVITY_CATEGORIES, type Id, type Lang } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';

const offered = activityCatalogue.filter((a) => a.suggest !== 'never');

/** What the person likes to do, by kind and folded, because the list is long; each kind says how many are picked. */
export function HobbyFields({
  value,
  onChange,
  describedBy,
}: {
  value: readonly Id[];
  onChange: (hobbies: Id[]) => void;
  describedBy: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <>
      {ACTIVITY_CATEGORIES.filter((c) => offered.some((a) => a.category === c)).map((c) => {
        const picked = activityCatalogue.filter((a) => a.category === c && value.includes(a.id)).length;
        return (
          <details key={c} className="hobby-kind">
            <summary>
              {t(`activityCategories.${c}`)}
              {picked > 0 && ` (${picked})`}
            </summary>
            <fieldset className="choices" aria-describedby={describedBy}>
              <legend className="sr-only">{t(`activityCategories.${c}`)}</legend>
              {offered
                .filter((a) => a.category === c)
                .sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang))
                .map((a) => (
                  <label key={a.id} className="choice">
                    <input
                      type="checkbox"
                      checked={value.includes(a.id)}
                      onChange={(e) => onChange(e.target.checked ? [...value, a.id] : value.filter((h) => h !== a.id))}
                    />
                    <span>{a.name[lang]}</span>
                  </label>
                ))}
            </fieldset>
          </details>
        );
      })}
    </>
  );
}
