import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  screeningQuestions,
  toIsoDate,
  weekOf,
  type Id,
  type Lang,
  type PlanNote,
  type PlannedSession,
  type Weekday,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { MixFields, type Mix } from '../components/MixFields.tsx';
import { daylightFor, fallbackSpot } from '../daylight.ts';
import { HealthCheck } from '../components/HealthCheck.tsx';
import { ProgressRing } from '../components/ui/ProgressRing.tsx';
import { StepBars } from '../components/ui/StepBars.tsx';
import { db } from '../db.ts';
import { localeOf, weekdayNames } from '../format.ts';
import {
  DAYS,
  FREQUENCIES,
  PART_IDS,
  TILES,
  coachDaysFit,
  coachDaysOf,
  draftInput,
  draftProfile,
  firstWeek,
  hasWorkdayNoon,
  hobbiesOf,
  needsOf,
  saveSetup,
  slotOf,
  swapSession,
  weekSummary,
  withCoachDays,
  type Frequency,
  type SetupChoices,
  type Slot,
  type TileId,
} from '../setupPlan.ts';
import { sessionName } from '../sessionName.ts';

type Stage = 'name' | 'likes' | 'times' | 'week' | 'health';
const STEPS: Stage[] = ['likes', 'times', 'week', 'health'];
const QUESTION_COUNT = screeningQuestions(knowledgeRules).length;

const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The proposal as shown in step 3, with the slots swapped away so far. */
interface Week {
  weekStart: string;
  notBefore: string;
  sessions: PlannedSession[];
  declined: PlannedSession[];
  /** The planner's notes on the first proposal (e.g. fewer sessions fit than wished). */
  notes: PlanNote[];
}

const planBase = (weekStart: string, notBefore: string) => ({
  weekStart,
  notBefore,
  catalogue: activityCatalogue,
  rules: knowledgeRules,
  daylight: daylightFor(weekStart, fallbackSpot()),
});

/**
 * First run (issue #61): a name, then three taps — what the person likes, when it fits, and the first week to
 * swap and accept — then the health self-check. Nothing is stored until the self-check is answered; then
 * everything is written at once (the app shell can't jump past a step while the person is still choosing).
 */
export function Setup({ onStart, onDone }: { onStart: () => void; onDone: (profileId: Id) => void }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [stage, setStage] = useState<Stage>('name');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState(false);
  const [tiles, setTiles] = useState<TileId[]>([]);
  const [coachDays, setCoachDays] = useState<Weekday[]>([]);
  const [coachError, setCoachError] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [frequency, setFrequency] = useState<Frequency>('auto');
  const [workBreak, setWorkBreak] = useState(false);
  const [mix, setMix] = useState<Mix>({ activityMix: [], ridesInDark: false });
  const [slotsError, setSlotsError] = useState(false);
  const [week, setWeek] = useState<Week | null>(null);
  const [message, setMessage] = useState('');
  const savedId = useRef<Id | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  // Move focus to each new step's heading so screen reader and keyboard users start there (not on first load).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [stage]);

  const choices = useMemo<SetupChoices>(
    () => ({ name, lang, tiles, coachDays, slots, frequency, workBreak, ...mix }),
    [name, lang, tiles, coachDays, slots, frequency, workBreak, mix],
  );
  const input = useMemo(() => week && draftInput(choices, planBase(week.weekStart, week.notBefore)), [week, choices]);

  const go = (next: Stage) => {
    setMessage('');
    setStage(next);
  };

  /** The first proposal again with another mix; earlier swaps no longer apply. */
  const changeMix = (m: Mix) => {
    if (!week) return;
    setMix(m);
    const next = firstWeek(draftInput({ ...choices, ...m }, planBase(week.weekStart, week.notBefore)));
    setWeek({ ...week, ...next, declined: [] });
    setMessage(t('setup.week.mixed'));
  };

  const showWeek = () => {
    if (slots.length === 0) {
      setSlotsError(true);
      return;
    }
    const now = new Date();
    const weekStart = toIsoDate(weekOf(now)[0]!);
    const notBefore = localIso(now);
    // What was picked may have changed since the mix was set.
    const hobbies = hobbiesOf(tiles, coachDaysOf(choices));
    const kept = { ...mix, activityMix: mix.activityMix.filter((m) => hobbies.includes(m.activityTypeId)) };
    setMix(kept);
    const { sessions, notes } = firstWeek(draftInput({ ...choices, ...kept }, planBase(weekStart, notBefore)));
    setWeek({ weekStart, notBefore, sessions, declined: [], notes });
    go('week');
  };

  const step = STEPS.indexOf(stage);
  return (
    <section className="setup" aria-labelledby="setup-h">
      {step >= 0 && (
        <StepBars n={step + 1} of={STEPS.length} label={t('setup.step', { n: step + 1, of: STEPS.length })} />
      )}
      {stage === 'name' && (
        <NameStep
          heading={heading}
          name={name}
          error={nameError}
          onChange={(v) => {
            setName(v);
            setNameError(false);
          }}
          onNext={() => {
            if (!name.trim()) setNameError(true);
            else go('likes');
          }}
        />
      )}
      {stage === 'likes' && (
        <LikesStep
          heading={heading}
          tiles={tiles}
          onChange={setTiles}
          coachDays={coachDays}
          coachError={coachError}
          onCoachDays={(d) => {
            setCoachDays(d);
            setCoachError(false);
          }}
          onBack={() => go('name')}
          onNext={() => {
            const days = coachDaysOf(choices);
            if (!coachDaysFit(days)) {
              setCoachError(true);
              return;
            }
            setSlots(withCoachDays(slots, days));
            setSlotsError(false);
            go('times');
          }}
        />
      )}
      {stage === 'times' && (
        <TimesStep
          heading={heading}
          coached={coachDaysOf(choices).length > 0}
          slots={slots}
          frequency={frequency}
          error={slotsError}
          onSlots={(s) => {
            setSlots(s);
            setSlotsError(false);
          }}
          onFrequency={setFrequency}
          workBreak={workBreak}
          onWorkBreak={setWorkBreak}
          onBack={() => go('likes')}
          onNext={showWeek}
        />
      )}
      {stage === 'week' && week && input && (
        <WeekStep
          heading={heading}
          choices={choices}
          week={week}
          message={message}
          mix={mix}
          onMix={changeMix}
          onSwap={(i) => {
            const before = week.sessions[i]!;
            const next = swapSession(input, week.sessions, i, week.declined);
            const nameOf = (s: PlannedSession) => sessionName(s, lang);
            if (!next) {
              setMessage(t('setup.week.noSwap', { name: nameOf(before) }));
              return;
            }
            const added = next.sessions.find((s) => !week.sessions.some((x) => x.id === s.id))!;
            setWeek({ ...week, sessions: next.sessions, declined: next.declined });
            setMessage(t('setup.week.swapped', { from: nameOf(before), to: nameOf(added) }));
          }}
          onBack={() => go('times')}
          onNext={() => go('health')}
        />
      )}
      {stage === 'health' && week && (
        <>
          <h2 id="setup-h" ref={heading} tabIndex={-1}>
            {t('setup.healthTitle')}
          </h2>
          <div className="setup-panel">
            <HealthCheck
              profile={draftProfile(choices, knowledgeRules)}
              onSave={async (flagged) => {
                onStart();
                savedId.current = await saveSetup(db, choices, knowledgeRules, week.sessions, {
                  today: toIsoDate(new Date()),
                  flagged,
                });
              }}
              onDone={() => onDone(savedId.current!)}
              onCancel={() => go('week')}
            />
          </div>
        </>
      )}
    </section>
  );
}

type Heading = RefObject<HTMLHeadingElement | null>;

function Actions({ onBack, next, nextLabel }: { onBack?: () => void; next?: () => void; nextLabel: string }) {
  const { t } = useTranslation();
  return (
    <div className="setup-actions">
      {onBack && (
        <button type="button" className="ghost" onClick={onBack}>
          {t('common.back')}
        </button>
      )}
      <button type={next ? 'button' : 'submit'} className="cta" onClick={next}>
        {nextLabel}
      </button>
    </div>
  );
}

function NameStep({
  heading,
  name,
  error,
  onChange,
  onNext,
}: {
  heading: Heading;
  name: string;
  error: boolean;
  onChange: (v: string) => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onNext();
  };
  return (
    <form onSubmit={submit} noValidate className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.title')}
      </h2>
      <p className="lead">{t('setup.intro')}</p>
      <div className="field">
        <label htmlFor="setup-name">{t('setup.name')}</label>
        <input
          id="setup-name"
          value={name}
          required
          autoComplete="given-name"
          aria-invalid={error || undefined}
          aria-describedby={error ? 'setup-name-error' : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {error && (
          <p className="error" id="setup-name-error" role="alert">
            {t('errors.name')}
          </p>
        )}
      </div>
      <Actions nextLabel={t('common.next')} />
      <p className="small">{t('health.disclaimer')}</p>
    </form>
  );
}

function LikesStep({
  heading,
  tiles,
  onChange,
  coachDays,
  coachError,
  onCoachDays,
  onBack,
  onNext,
}: {
  heading: Heading;
  tiles: TileId[];
  onChange: (t: TileId[]) => void;
  coachDays: Weekday[];
  coachError: boolean;
  onCoachDays: (d: Weekday[]) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, i18n } = useTranslation();
  const long = weekdayNames(i18n.resolvedLanguage);
  const short = weekdayNames(i18n.resolvedLanguage, 'short');
  const toggle = (id: TileId) => onChange(tiles.includes(id) ? tiles.filter((x) => x !== id) : [...tiles, id]);
  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.likes.title')}
      </h2>
      <p className="lead" id="setup-likes-hint">
        {t('setup.likes.intro')}
      </p>
      <div className="tiles" role="group" aria-labelledby="setup-h" aria-describedby="setup-likes-hint">
        {TILES.map((tile) => {
          const on = tiles.includes(tile.id);
          return (
            <button key={tile.id} type="button" className="tile" aria-pressed={on} onClick={() => toggle(tile.id)}>
              <span className="tile-label">{t(`setup.tiles.${tile.id}.label`)}</span>{' '}
              <span className="tile-sub">{t(`setup.tiles.${tile.id}.sub`)}</span>
              {on && <Check />}
            </button>
          );
        })}
      </div>
      <p className="small" role="status">
        {tiles.length > 0 ? t('setup.likes.picked', { count: tiles.length }) : t('setup.likes.none')}
      </p>
      {tiles.includes('freeletics') && (
        <fieldset className="freq">
          <legend>{t('setup.coach.days')}</legend>
          <div className="freq-options">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={coachDays.includes(d)}
                onClick={() =>
                  onCoachDays(coachDays.includes(d) ? coachDays.filter((x) => x !== d) : [...coachDays, d])
                }
              >
                <span aria-hidden="true">{short[d - 1]}</span>
                <span className="sr-only">{long[d - 1]}</span>
              </button>
            ))}
          </div>
          <p className="small">{t('setup.coach.hint')}</p>
          {coachError && (
            <p className="error" role="alert">
              {t('setup.coach.error')}
            </p>
          )}
        </fieldset>
      )}
      <Actions onBack={onBack} next={onNext} nextLabel={t('common.next')} />
    </div>
  );
}

function Check() {
  return (
    <svg className="check" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M3.5 9.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function TimesStep({
  heading,
  coached,
  slots,
  frequency,
  workBreak,
  error,
  onSlots,
  onFrequency,
  onWorkBreak,
  onBack,
  onNext,
}: {
  heading: Heading;
  /** The Coach days already have a time in the grid. */
  coached: boolean;
  slots: Slot[];
  frequency: Frequency;
  workBreak: boolean;
  error: boolean;
  onSlots: (s: Slot[]) => void;
  onFrequency: (f: Frequency) => void;
  onWorkBreak: (on: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, i18n } = useTranslation();
  const long = weekdayNames(i18n.resolvedLanguage);
  const short = weekdayNames(i18n.resolvedLanguage, 'short');
  const toggle = (s: Slot) => onSlots(slots.includes(s) ? slots.filter((x) => x !== s) : [...slots, s]);
  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.times.title')}
      </h2>
      <p className="lead">{t('setup.times.intro')}</p>
      {coached && <p>{t('setup.coach.times')}</p>}
      <div className="slot-grid" role="group" aria-labelledby="setup-h">
        <span aria-hidden="true" />
        {PART_IDS.map((p) => (
          <span key={p} className="slot-head" aria-hidden="true">
            {t(`setup.times.parts.${p}`)}
          </span>
        ))}
        {DAYS.map((d: Weekday) => (
          <SlotRow key={d} day={d} short={short[d - 1]!} long={long[d - 1]!} slots={slots} onToggle={toggle} />
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {t('setup.times.none')}
        </p>
      )}
      {hasWorkdayNoon(slots) && (
        <label className="choice">
          <input type="checkbox" checked={workBreak} onChange={(e) => onWorkBreak(e.target.checked)} />
          <span>{t('setup.times.workBreak')}</span>
        </label>
      )}
      <fieldset className="freq">
        <legend>{t('setup.times.howOften')}</legend>
        <div className="freq-options">
          {FREQUENCIES.map((f) => (
            <button key={f} type="button" aria-pressed={frequency === f} onClick={() => onFrequency(f)}>
              {f === 'auto' ? t('setup.times.auto') : t('setup.times.perWeek', { count: f })}
            </button>
          ))}
        </div>
        <p className="small">{t('setup.times.autoHint')}</p>
      </fieldset>
      <Actions onBack={onBack} next={onNext} nextLabel={t('setup.times.next')} />
    </div>
  );
}

function SlotRow({
  day,
  short,
  long,
  slots,
  onToggle,
}: {
  day: Weekday;
  short: string;
  long: string;
  slots: Slot[];
  onToggle: (s: Slot) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <span className="slot-day" aria-hidden="true">
        {short}
      </span>
      {PART_IDS.map((p) => {
        const s = slotOf(day, p);
        const on = slots.includes(s);
        return (
          <button
            key={s}
            type="button"
            className="slot"
            aria-pressed={on}
            aria-label={t('setup.times.slot', { day: long, part: t(`setup.times.parts.${p}`) })}
            onClick={() => onToggle(s)}
          >
            {on && <Check />}
          </button>
        );
      })}
    </>
  );
}

function WeekStep({
  heading,
  choices,
  week,
  message,
  mix,
  onMix,
  onSwap,
  onBack,
  onNext,
}: {
  heading: Heading;
  choices: SetupChoices;
  week: Week;
  message: string;
  mix: Mix;
  onMix: (m: Mix) => void;
  onSwap: (i: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const locale = localeOf(lang);
  const short = weekdayNames(lang, 'short');
  const long = weekdayNames(lang);
  const { tiles } = choices;
  const coachDays = coachDaysOf(choices);
  const needs = needsOf(tiles);
  const hobbies = hobbiesOf(tiles, coachDays);
  const sum = weekSummary(week.sessions, activityCatalogue, knowledgeRules);
  const reached = sum.minutes >= sum.target;
  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.week.title')}
      </h2>
      <p className="lead">{tiles.length > 0 ? t('setup.week.intro') : t('setup.week.introHome')}</p>
      {week.sessions.length === 0 ? (
        <p className="setup-empty">{t('setup.week.empty')}</p>
      ) : (
        <ul className="setup-week" aria-label={t('setup.week.listLabel')}>
          {week.sessions.map((s, i) => {
            const date = new Date(`${s.start}:00`);
            const dayIndex = (date.getDay() + 6) % 7;
            const title = sessionName(s, lang);
            return (
              <li key={s.id} className="setup-session">
                <span className="when" aria-hidden="true">
                  <span>{short[dayIndex]}</span>
                  <strong>{date.getDate()}</strong>
                </span>
                <span className="what">
                  <span className="sr-only">
                    {long[dayIndex]}, {date.toLocaleDateString(locale, { day: 'numeric', month: 'long' })}:{' '}
                  </span>
                  <strong>{title}</strong>
                  <span className="meta">
                    {date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} ·{' '}
                    {t('setup.week.minutes', { count: s.durationMin })}
                  </span>
                  <span className="why">{s.why[lang]}</span>
                </span>
                <button
                  type="button"
                  className="ghost swap"
                  aria-label={t('setup.week.swap', { name: title, day: long[dayIndex] })}
                  onClick={() => onSwap(i)}
                >
                  <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
                    <path
                      d="M3 6h11l-3-3M15 12H4l3 3"
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hobbies.length > 0 && (
        <fieldset className="setup-mix">
          <legend>{t('setup.week.mix')}</legend>
          <MixFields hobbies={hobbies} value={mix} onChange={onMix} withOff={false} />
        </fieldset>
      )}
      <p className="small" role="status">
        {message}
      </p>
      {week.notes.length > 0 && (
        <ul className="setup-notes">
          {week.notes.map((n, i) => (
            <li key={i}>{n.text[lang]}</li>
          ))}
        </ul>
      )}
      <div className="who">
        <ProgressRing
          value={sum.minutes}
          max={sum.target}
          size={56}
          label={t('setup.week.ringLabel', { minutes: sum.minutes, target: sum.target })}
        />
        <p>
          {reached
            ? t('setup.week.whoReached', { minutes: sum.minutes, target: sum.target })
            : t('setup.week.whoBelow', { minutes: sum.minutes, target: sum.target })}
          {sum.strengthDaysMin !== undefined &&
            ' ' + t('setup.week.strength', { count: sum.strengthDays, min: sum.strengthDaysMin })}
        </p>
      </div>
      {((needs.coach && coachDays.length === 0) || needs.place) && (
        <ul className="setup-notes">
          {needs.coach && coachDays.length === 0 && <li>{t('setup.week.needsCoach')}</li>}
          {needs.place && <li>{t('setup.week.needsPlace')}</li>}
        </ul>
      )}
      <Actions onBack={onBack} next={onNext} nextLabel={t('setup.week.accept')} />
      <p className="small center">{t('setup.week.healthNext', { count: QUESTION_COUNT })}</p>
    </div>
  );
}
