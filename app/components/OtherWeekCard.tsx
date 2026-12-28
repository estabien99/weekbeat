import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isAppointment,
  gameGoals,
  getAvailability,
  isMix,
  isoWeekday,
  lessOf,
  otherWeekOf,
  quieterTarget,
  remixOf,
  setOtherWeek,
  toIsoDate,
  weekOf,
  type Lang,
  type PlannedSession,
  type Profile,
  type Weekday,
} from '../../core/index.ts';
import { db } from '../db.ts';
import { weekdayNames } from '../format.ts';
import { meHash } from '../mePages.ts';
import { changeOf, draftOf, localIso, misfits, stillToCome, type OtherWeekDraft } from '../otherWeek.ts';
import { DAYS, PART_IDS, partsOfWindow, slotOf, type Slot } from '../setupPlan.ts';
import { SlotRow } from './SlotRow.tsx';
import { StepHeading, TakeOutStep } from './TakeOutStep.tsx';

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * "This week is different" (#230): other times, days away or less to do, for one week. What is planned already is never
 * changed silently: the person ticks what falls out, and the plan suggests something for the time that is left.
 */
export function OtherWeekCard({
  profile,
  weekStart,
  now,
  startOpen = false,
  onSaved,
}: {
  profile: Profile;
  /** Monday of a week that is not over. */
  weekStart: string;
  now: Date;
  /** Asked for on Heute already, so the form is open. */
  startOpen?: boolean;
  /** Everything is saved, and the plan can follow. */
  onSaved: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  const usual = useLiveQuery(async () => (await getAvailability(db, profile.id))?.windows ?? [], [profile.id]);
  const [step, setStep] = useState<
    'closed' | 'form' | { planned: PlannedSession[]; suggested: string[]; booked: PlannedSession[] }
  >(startOpen ? 'form' : 'closed');
  const opener = useRef<HTMLButtonElement>(null);
  const reopened = useRef(false);
  useEffect(() => {
    if (step !== 'closed') reopened.current = true;
    else if (reopened.current) opener.current?.focus();
  }, [step]);
  if (!usual) return null;

  const other = otherWeekOf(profile, weekStart);
  const title = t(toIsoDate(weekOf(addDays(now, 7))[0]!) === weekStart ? 'other.titleNext' : 'other.title');
  const nowIso = localIso(now);
  const from: Weekday = toIsoDate(now) >= weekStart ? isoWeekday(now) : 1;

  const save = async (draft: OtherWeekDraft | undefined) => {
    const change = draft && changeOf(draft, profile, usual, weekStart, from);
    await setOtherWeek(db, profile.id, weekStart, change);
    if (!change) {
      setStep('closed');
      onSaved(t('other.back'));
      return;
    }
    const end = toIsoDate(addDays(new Date(`${weekStart}T12:00`), 7));
    const rows = await db.plannedSessions
      .where('[profileId+start]')
      .between([profile.id, weekStart], [profile.id, end])
      .toArray();
    const coming = stillToCome(rows, nowIso);
    const wrong = coming.filter((s) => misfits(s, change.days));
    const free = coming.filter((s) => !isAppointment(s));
    if (wrong.length === 0 && !(change.lighter && free.length > 0)) {
      setStep('closed');
      onSaved(t('other.saved'));
      return;
    }
    setStep({
      planned: free,
      suggested: wrong.filter((s) => !isAppointment(s)).map((s) => s.id),
      booked: wrong.filter(isAppointment),
    });
  };

  if (step === 'closed') {
    if (!other)
      return (
        <button type="button" className="ghost other-open" ref={opener} onClick={() => setStep('form')}>
          {title}
        </button>
      );
    const parts = [
      ...other.days.map((d) => {
        const times = PART_IDS.filter((p) => d.windows.some((w) => partsOfWindow(w).includes(p)));
        const when = times.length > 0 ? times.map((p) => t(`setup.times.parts.${p}`)).join(', ') : t('other.noTime');
        return `${short[d.day - 1]}: ${d.away ? `${t('other.away')}, ` : ''}${when}`;
      }),
      ...(other.lighter ? [t(other.lighter === 'some' ? 'other.someShort' : 'other.lighterShort')] : []),
    ];
    return (
      <section className="card other-week" aria-labelledby="other-title">
        <h3 id="other-title">{title}</h3>
        <p>{parts.join(' · ')}</p>
        <div className="actions">
          <button type="button" className="ghost" ref={opener} onClick={() => setStep('form')}>
            {t('other.change')}
          </button>
          <button type="button" className="ghost" onClick={() => void save(undefined)}>
            {t('other.reset')}
          </button>
        </div>
      </section>
    );
  }
  if (step === 'form')
    return (
      <Form
        profile={profile}
        weekStart={weekStart}
        title={title}
        from={from}
        initial={draftOf(profile, usual, weekStart)}
        onSave={(d) => void save(d)}
        onCancel={() => setStep('closed')}
      />
    );
  return (
    <TakeOutStep
      id="other-title"
      {...step}
      onDone={(text) => {
        setStep('closed');
        onSaved(text);
      }}
    />
  );
}

function Form({
  profile,
  title,
  weekStart,
  from,
  initial,
  onSave,
  onCancel,
}: {
  profile: Profile;
  title: string;
  weekStart: string;
  /** First day that is not over. */
  from: Weekday;
  initial: OtherWeekDraft;
  onSave: (draft: OtherWeekDraft) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [long, short] = [weekdayNames(lang), weekdayNames(lang, 'short')];
  const [draft, setDraft] = useState(initial);
  const open = DAYS.filter((d) => d >= from);
  const toggle = (s: Slot) =>
    setDraft({ ...draft, slots: draft.slots.includes(s) ? draft.slots.filter((x) => x !== s) : [...draft.slots, s] });
  const toggleAway = (d: Weekday) => {
    const leaving = !draft.away.includes(d);
    // Someone without a usual time that day most likely has the evening, and sees it in the grid.
    const none = !PART_IDS.some((p) => draft.slots.includes(slotOf(d, p)));
    setDraft({
      ...draft,
      away: leaving ? [...draft.away, d] : draft.away.filter((x) => x !== d),
      slots: leaving && none ? [...draft.slots, slotOf(d, 'evening')] : draft.slots,
    });
  };
  // Asked only where half is less, and not on top of a week that is quieter already (#138).
  const [goals] = gameGoals({ ...profile, otherWeeks: undefined }, weekStart);
  const canBeLess =
    remixOf(profile, weekStart)?.direction !== 'quieter' && !!goals?.some((g) => quieterTarget(g.target) < g.target);
  // On the way back from a break the smaller week is three quarters; it stays so when other things change.
  const less = initial.lighter || true;
  const single = goals && !isMix(goals) && goals[0]?.kind === 'sessions' ? goals[0] : undefined;
  return (
    <section className="card other-week" aria-labelledby="other-title">
      <StepHeading id="other-title" text={title} />
      <p>{t('other.hint')}</p>
      <h4 id="other-times">{t('other.times')}</h4>
      <div className="slot-grid" role="group" aria-labelledby="other-times">
        <span aria-hidden="true" />
        {PART_IDS.map((p) => (
          <span key={p} className="slot-head" aria-hidden="true">
            {t(`setup.times.parts.${p}`)}
          </span>
        ))}
        {open.map((d) => (
          <SlotRow key={d} day={d} short={short[d - 1]!} long={long[d - 1]!} slots={draft.slots} onToggle={toggle} />
        ))}
      </div>
      <fieldset className="other-days">
        <legend>{t('other.awayTitle')}</legend>
        <div>
          {open.map((d) => (
            <button key={d} type="button" aria-pressed={draft.away.includes(d)} onClick={() => toggleAway(d)}>
              <span aria-hidden="true">{short[d - 1]}</span>
              <span className="sr-only">{long[d - 1]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {draft.away.length > 0 && <p className="muted small">{t('other.awayHint')}</p>}
      {canBeLess && (
        <label className="choice">
          <input
            type="checkbox"
            checked={!!draft.lighter}
            onChange={(e) => setDraft({ ...draft, lighter: e.target.checked && less })}
          />
          <span>
            {single !== undefined
              ? t('other.lighterCount', { count: lessOf(single, less).target, usual: single.target })
              : t(less === 'some' ? 'other.some' : 'other.lighter')}
          </span>
        </label>
      )}
      <div className="actions">
        <button type="button" onClick={() => onSave(draft)}>
          {t('other.save')}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
      <p className="small">
        {t('other.pauseHint')} <a href={meHash('health')}>{t('other.pause')}</a>
      </p>
    </section>
  );
}
