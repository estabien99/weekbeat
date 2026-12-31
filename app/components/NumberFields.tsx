import { useLiveQuery } from 'dexie-react-hooks';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ACTIVITY_CATEGORIES,
  amountThatFits,
  asksMore,
  numberPace,
  suggestCollect,
  type Id,
  type Lang,
  type Profile,
  type YearUnit,
} from '../../core/index.ts';
import { EXERCISE, NUMBER_SPANS, NUMBER_UNITS, numberOf, numberYear, type AimDraft } from '../aim.ts';
import { ACTIVITY, CATEGORY } from '../band.ts';
import { amountText, collectInput, numberExercises, yearActivities, yearFits } from '../collect.ts';
import { db } from '../db.ts';
import { paceText } from '../paceText.ts';
import { ActivityOptions } from './ActivityOptions.tsx';
import { Segmented } from './ui/Segmented.tsx';

/**
 * A number in the person's own size (#347): what counts, which sport, how much and until when. It offers what the last
 * weeks lead to and says what the amount means for a week; the person decides, and nothing else changes.
 */
export function NumberFields({
  value,
  onChange,
  likes,
  today,
  profile,
  bad,
  day,
}: {
  value: AimDraft;
  onChange: (draft: AimDraft) => void;
  likes: readonly Id[];
  today: string;
  /** Missing during the setup: then there is nothing to go by yet. */
  profile?: Profile | undefined;
  /** Marks the field that needs something. */
  bad: object;
  /** The field for the last day. */
  day: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const profileId = profile?.id;
  const data = useLiveQuery(async () => {
    if (!profileId) return undefined;
    const own = { profileId };
    const [logs, sets, blocks] = await Promise.all([
      db.loggedActivities.where(own).toArray(),
      db.practiceSets.where(own).toArray(),
      db.practiceBlocks.where(own).toArray(),
    ]);
    return { logs, sets, blocks };
  }, [profileId]);
  const counts = value.counts ?? NUMBER_UNITS[0]!;
  const unit = counts.startsWith(EXERCISE) ? undefined : (counts as YearUnit);
  const about = value.about ?? '';
  // A number of repetitions counts from a day on, never for a year.
  const spans = NUMBER_SPANS.filter((s) => unit || s !== 'year');
  const span = spans.find((s) => s === value.span) ?? 'open';
  const year = value.year ?? numberYear(today);
  const draft: AimDraft = { ...value, span, about };
  const input = profile && data && collectInput(profile, today, data);
  const old = profile?.collectGoals?.find((g) => g.id === profile.aim?.collectId);
  const goal = numberOf(draft, today, { id: old?.id ?? '', since: old && old.kind !== 'year' ? old.since : today });
  const suggested = input && goal.kind !== 'total' ? suggestCollect(goal, input) : undefined;
  const until = span === 'day' ? value.until : undefined;
  const pace = input && goal.target > 0 ? numberPace(goal, input, until) : undefined;
  const more = !!pace && asksMore(pace);
  const less = more ? amountThatFits(goal, pace) : undefined;
  const set = (change: Partial<AimDraft>) => onChange({ ...draft, ...change });
  const words = pace && paceText(t, lang, goal, pace);
  return (
    <>
      <div className="aim-number">
        <div className="field">
          <label htmlFor={`${id}-counts`}>{t('aim.which.counts')}</label>
          <select
            id={`${id}-counts`}
            value={counts}
            onChange={(e) => {
              const next = e.target.value;
              const fits = next.startsWith(EXERCISE) || (!!about && yearFits(next as YearUnit, about));
              set({ counts: next, ...(fits ? {} : { about: '' }) });
            }}
          >
            {NUMBER_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`collect.units.${u}`)}
              </option>
            ))}
            <optgroup label={t('collect.kinds.number')}>
              {numberExercises()
                .sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang))
                .map((e) => (
                  <option key={e.id} value={EXERCISE + e.id}>
                    {e.name[lang]}
                  </option>
                ))}
            </optgroup>
          </select>
        </div>
        {unit && (
          <div className="field">
            <label htmlFor={`${id}-about`}>{t('collect.about')}</label>
            <select id={`${id}-about`} value={about} onChange={(e) => set({ about: e.target.value })}>
              <option value="">{t('collect.all')}</option>
              <ActivityOptions activities={yearActivities(unit)} hobbies={likes} prefix={ACTIVITY} />
              <optgroup label={t('band.kinds')}>
                {ACTIVITY_CATEGORIES.filter((c) => yearFits(unit, CATEGORY + c)).map((c) => (
                  <option key={c} value={CATEGORY + c}>
                    {t(`activityCategories.${c}`)}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        )}
      </div>
      <Segmented
        label={t('aim.span.label')}
        options={spans.map((s) => ({ value: s, text: t(`aim.span.${s}`, { year }) }))}
        value={span}
        onChange={(s) => set({ span: s })}
      />
      {span === 'day' && day}
      <div className="field">
        <label htmlFor={`${id}-target`}>{t('aim.which.target')}</label>
        <input
          id={`${id}-target`}
          inputMode="numeric"
          autoComplete="off"
          value={value.target ?? ''}
          {...bad}
          onChange={(e) => set({ target: e.target.value })}
        />
      </div>
      {suggested !== undefined && suggested !== goal.target && less === undefined && (
        <p className="aim-offer">
          <span>{t('aim.offer.text')}</span>
          <button type="button" className="ghost" onClick={() => set({ target: String(suggested) })}>
            {t('aim.offer.take', { amount: amountText(suggested, lang) })}
          </button>
        </p>
      )}
      <div role="status" className="aim-pace">
        {words && (
          <p>
            {words.need} {words.lately}
          </p>
        )}
        {more && (
          <>
            <p>{t('aim.pace.more')}</p>
            <div className="actions">
              {less !== undefined && (
                <button type="button" className="ghost" onClick={() => set({ target: String(less) })}>
                  {t('aim.pace.less', { amount: amountText(less, lang) })}
                </button>
              )}
              <button type="button" className="ghost" onClick={() => set({ span: 'open' })}>
                {t('aim.pace.time')}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
