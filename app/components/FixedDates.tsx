import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NAME_MAX, type FixedDate, type Id, type Lang, type Weekday } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { weekdayNames } from '../format.ts';
import { ActivityOptions } from './ActivityOptions.tsx';

const LENGTHS = [30, 45, 60, 75, 90, 105, 120, 150, 180];
const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * What has the same day and time every week (team training, a booked course). A new row is a complete date from the
 * start and every change counts at once, so there is nothing to forget to save.
 */
export function FixedDates({
  value,
  likes,
  names = false,
  onChange,
}: {
  value: readonly FixedDate[];
  /** What the person likes; sports with their own dates come first in a new row. */
  likes: readonly Id[];
  /** Also asks who is there; the setup keeps it short. */
  names?: boolean;
  onChange: (dates: FixedDate[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const add = useRef<HTMLButtonElement>(null);
  const days = weekdayNames(lang);
  const activities = [...activityCatalogue].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  const set = (i: number, next: Partial<FixedDate>) => onChange(value.map((f, j) => (j === i ? { ...f, ...next } : f)));
  const addRow = () => {
    const liked = activities.filter((a) => likes.includes(a.id));
    const free = (a: { id: Id }) => !value.some((f) => f.activityTypeId === a.id);
    const first = liked.find((a) => a.suggest === 'never' && free(a)) ?? liked.find(free) ?? liked[0] ?? activities[0]!;
    onChange([...value, { id: crypto.randomUUID(), activityTypeId: first.id, day: 2, time: '19:00', durationMin: 60 }]);
  };
  return (
    <div className="fixed-dates">
      {value.length > 0 && (
        <ul>
          {value.map((f, i) => {
            const name = activityCatalogue.find((a) => a.id === f.activityTypeId)?.name[lang] ?? f.activityTypeId;
            return (
              <li key={f.id} className="subcard" aria-label={t('fixed.row', { name, day: days[f.day - 1] })}>
                <div className="field">
                  <label htmlFor={`${id}-${f.id}-what`}>{t('fixed.what')}</label>
                  <select
                    id={`${id}-${f.id}-what`}
                    value={f.activityTypeId}
                    onChange={(e) => set(i, { activityTypeId: e.target.value })}
                  >
                    <ActivityOptions activities={activities} hobbies={likes} />
                  </select>
                </div>
                <div className="fixed-when">
                  <div className="field">
                    <label htmlFor={`${id}-${f.id}-day`}>{t('fixed.day')}</label>
                    <select
                      id={`${id}-${f.id}-day`}
                      value={f.day}
                      onChange={(e) => set(i, { day: Number(e.target.value) as Weekday })}
                    >
                      {DAYS.map((d) => (
                        <option key={d} value={d}>
                          {days[d - 1]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-${f.id}-time`}>{t('fixed.time')}</label>
                    <input
                      id={`${id}-${f.id}-time`}
                      type="time"
                      value={f.time}
                      onChange={(e) => e.target.value && set(i, { time: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-${f.id}-length`}>{t('fixed.length')}</label>
                    <select
                      id={`${id}-${f.id}-length`}
                      value={f.durationMin}
                      onChange={(e) => set(i, { durationMin: Number(e.target.value) })}
                    >
                      {LENGTHS.map((n) => (
                        <option key={n} value={n}>
                          {t('fixed.minutes', { count: n })}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {names && <WithWhom value={f.with ?? ''} onChange={(who) => set(i, { with: who })} />}
                <button
                  type="button"
                  className="ghost"
                  aria-label={t('fixed.removeLabel', { name, day: days[f.day - 1] })}
                  onClick={() => {
                    onChange(value.filter((x) => x.id !== f.id));
                    add.current?.focus();
                  }}
                >
                  {t('fixed.remove')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="ghost" ref={add} onClick={addRow}>
        {t('fixed.add')}
      </button>
    </div>
  );
}

/** Saved with every letter; the field keeps its own text, so the way through the database never moves the cursor. */
function WithWhom({ value, onChange }: { value: string; onChange: (who: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState(value);
  return (
    <div className="field">
      <label htmlFor={id}>{t('fixed.with')}</label>
      <input
        id={id}
        autoComplete="off"
        maxLength={NAME_MAX}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value);
        }}
      />
    </div>
  );
}
