import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { ActivityMix, Id, Lang, MixAmount } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { oneOfEach, recordName, sameFamily } from '../families.ts';

const AMOUNTS = ['more', 'normal', 'less', 'off'] as const;

export interface Mix {
  activityMix: ActivityMix[];
  ridesInDark: boolean;
}

/** How much of each liked activity the person wants right now, and whether they ride after dark (#134). */
export function MixFields({
  hobbies,
  value,
  onChange,
  withOff = true,
}: {
  hobbies: readonly Id[];
  value: Mix;
  onChange: (m: Mix) => void;
  /** Setup leaves out "not right now": what was just picked is wanted. */
  withOff?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const liked = activityCatalogue.filter((a) => hobbies.includes(a.id));
  const activities = oneOfEach(liked);
  /** All variations of a sport the person picked have the same amount. */
  const family = (id: Id) => liked.flatMap((a) => (sameFamily(a.id, id) ? [a.id] : []));
  const rides = liked.some((a) => a.category === 'cycling' && a.setting === 'outdoor');
  const set = (activityTypeId: Id, amount: MixAmount | 'normal') =>
    onChange({
      ...value,
      activityMix: [
        ...value.activityMix.filter((m) => !sameFamily(m.activityTypeId, activityTypeId)),
        ...(amount === 'normal' ? [] : family(activityTypeId).map((x) => ({ activityTypeId: x, amount }))),
      ],
    });
  return (
    <>
      <ul className="mix">
        {activities.map((a) => (
          <li key={a.id}>
            <label htmlFor={`${id}-${a.id}`}>{recordName(a)[lang]}</label>
            <select
              id={`${id}-${a.id}`}
              value={value.activityMix.find((m) => m.activityTypeId === a.id)?.amount ?? 'normal'}
              onChange={(e) => set(a.id, e.target.value as MixAmount | 'normal')}
            >
              {AMOUNTS.filter((x) => withOff || x !== 'off').map((x) => (
                <option key={x} value={x}>
                  {t(`mix.${x}`)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {rides && (
        <label className="choice">
          <input
            type="checkbox"
            checked={value.ridesInDark}
            onChange={(e) => onChange({ ...value, ridesInDark: e.target.checked })}
          />
          <span>{t('mix.dark')}</span>
        </label>
      )}
    </>
  );
}
