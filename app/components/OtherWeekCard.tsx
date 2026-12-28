import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  gameGoals,
  getAvailability,
  isMix,
  isoWeekday,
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
import { changeOf, draftOf, misfits, stillToCome, takeOut, type OtherWeekDraft } from '../otherWeek.ts';
import { timeText } from '../plannedTime.ts';
import { sessionName } from '../sessionName.ts';
import { DAYS, PART_IDS, partsOfWindow, slotOf, type Slot } from '../setupPlan.ts';
import { SlotRow } from './SlotRow.tsx';

const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
  const [step, setStep] = useState<'closed' | 'form' | { planned: PlannedSession[]; out: string[]; booked: string[] }>(
    startOpen ? 'form' : 'closed',
  );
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
  const label = (s: PlannedSession) =>
    `${short[isoWeekday(new Date(`${s.start.slice(0, 10)}T12:00`)) - 1]}, ${timeText(s, t)}: ${sessionName(s, lang)}`;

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
    const free = coming.filter((s) => !s.booking);
    if (wrong.length === 0 && !(change.lighter && free.length > 0)) {
      setStep('closed');
      onSaved(t('other.saved'));
      return;
    }
    setStep({
      planned: free,
      out: wrong.filter((s) => !s.booking).map((s) => s.id),
      booked: wrong.filter((s) => s.booking).map(label),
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
      ...(other.lighter ? [t('other.lighterShort')] : []),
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
  const { planned, out, booked } = step;
  return (
    <section className="card other-week" aria-labelledby="other-title">
      <Heading text={t('other.outTitle')} />
      {planned.length > 0 && (
        <>
          <p>{t('other.outHint')}</p>
          <fieldset className="choices">
            <legend className="sr-only">{t('other.outTitle')}</legend>
            {planned.map((s) => (
              <label key={s.id} className="choice">
                <input
                  type="checkbox"
                  checked={out.includes(s.id)}
                  onChange={(e) =>
                    setStep({ ...step, out: e.target.checked ? [...out, s.id] : out.filter((id) => id !== s.id) })
                  }
                />
                <span>{label(s)}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}
      {booked.length > 0 && <p>{t('other.booked', { list: booked.join(' · ') })}</p>}
      <div className="actions">
        <button
          type="button"
          onClick={() =>
            void takeOut(out).then(() => {
              setStep('closed');
              onSaved(out.length > 0 ? t('other.takenOut', { count: out.length }) : t('other.saved'));
            })
          }
        >
          {out.length > 0 ? t('other.takeOut', { count: out.length }) : t('other.keepAll')}
        </button>
      </div>
    </section>
  );
}

/** Focus follows the step, so a screen reader starts at its top. */
function Heading({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h3 id="other-title" ref={ref} tabIndex={-1}>
      {text}
    </h3>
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
  const single = goals && !isMix(goals) && goals[0]?.kind === 'sessions' ? goals[0].target : undefined;
  return (
    <section className="card other-week" aria-labelledby="other-title">
      <Heading text={title} />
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
            checked={draft.lighter}
            onChange={(e) => setDraft({ ...draft, lighter: e.target.checked })}
          />
          <span>
            {single !== undefined
              ? t('other.lighterCount', { count: quieterTarget(single), usual: single })
              : t('other.lighter')}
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
