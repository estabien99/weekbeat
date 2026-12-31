import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MICRO_MINUTES, SNACK_PARTS, type Lang, type Profile } from '../../core/index.ts';
import type { useBreakDays } from '../useBreakDays.ts';
import type { WhenBreaks } from '../whenDays.ts';
import { WhenDays } from './WhenDays.tsx';

export function BreakDays({
  profile,
  when,
  state: { answer, setAnswer, value },
  choose = false,
}: {
  profile: Profile;
  when: WhenBreaks;
  state: ReturnType<typeof useBreakDays>;
  /** Opened to choose days. */
  choose?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const name = useId();
  return (
    <>
      {when.breaks.length > 1 && (
        <fieldset className="sport-amount">
          <legend>{t('when.which')}</legend>
          <div>
            {when.breaks.map((r) => (
              <label key={r.id}>
                <input
                  type="radio"
                  name={`${name}-which`}
                  checked={r.id === value?.routineId}
                  onChange={() => setAnswer({ ...answer, routineId: r.id })}
                />
                <span>{r.name[lang]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <WhenDays
        profile={profile}
        days={when.days}
        has={when.has}
        on={value?.on ?? []}
        onChange={(on) => setAnswer({ ...answer, on })}
        text={t('when.break', { min: MICRO_MINUTES.min, max: MICRO_MINUTES.max })}
        choose={choose}
        suggested={!answer.on && when.suggested.length > 0}
      >
        <div className="field">
          <label htmlFor={`${name}-part`}>{t('when.part')}</label>
          <select
            id={`${name}-part`}
            value={answer.part ?? ''}
            onChange={(e) => setAnswer({ ...answer, part: SNACK_PARTS.find((p) => p === e.target.value) })}
          >
            <option value="">{t('when.any')}</option>
            {SNACK_PARTS.map((p) => (
              <option key={p} value={p}>
                {t(`setup.times.parts.${p}`)}
              </option>
            ))}
          </select>
        </div>
      </WhenDays>
    </>
  );
}
