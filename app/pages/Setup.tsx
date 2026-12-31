import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isoWeekday,
  toIsoDate,
  weekOf,
  type FixedDate,
  type Id,
  type Lang,
  type PlanInput,
  type PlanNote,
  type PlannedSession,
  type Weekday,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { recordName } from '../families.ts';
import { daylightFor, fallbackSpot } from '../daylight.ts';
import { HealthCheck } from '../components/HealthCheck.tsx';
import { missingIn, type AimDraft } from '../aim.ts';
import { errorText } from '../errorText.ts';
import { AimFields } from '../components/AimFields.tsx';
import { ActivityOptions } from '../components/ActivityOptions.tsx';
import { Check } from '../components/ui/Check.tsx';
import { SlotRow } from '../components/SlotRow.tsx';
import { FixedDates } from '../components/FixedDates.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { StepBars } from '../components/ui/StepBars.tsx';
import { db } from '../db.ts';
import { CLIENT_ID } from '../garmin.ts';
import { useUnrevoked } from '../startOver.ts';
import { localeOf, weekdayNames } from '../format.ts';
import {
  DAYS,
  FIRST_TILES,
  FREQUENCIES,
  LENGTHS,
  MOOD_IDS,
  choicesOf,
  simpleGoal,
  updateSetup,
  withAimSport,
  type Answered,
  MORE_SPORTS,
  moreSports,
  PART_IDS,
  TILES,
  coachDaysFit,
  coachDaysOf,
  daysOf,
  draftInput,
  draftProfile,
  endsAfter,
  firstWeek,
  hasWorkdayNoon,
  hobbiesOf,
  hoursInUse,
  isFixed,
  moveOptions,
  needsOf,
  openSlots,
  otherSport,
  partOf,
  saveSetup,
  setupGoal,
  startsOf,
  usualHours,
  withCoachDays,
  withSession,
  type Frequency,
  type Hours,
  type Length,
  type Mood,
  type Part,
  type SetupChoices,
  type Slot,
  type TileId,
} from '../setupPlan.ts';
import { meHash } from '../mePages.ts';
import { sessionName } from '../sessionName.ts';
import { reasonText } from '../reasonText.ts';

type Stage = 'welcome' | 'aim' | 'likes' | 'times' | 'wishes' | 'health' | 'week';
const STEPS: Stage[] = ['aim', 'likes', 'times', 'wishes', 'health', 'week'];
/** Answering again: the self-check has its own page, and the week stays. */
const AGAIN: Stage[] = ['aim', 'likes', 'times', 'wishes'];

const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The first week as shown in the last step, with what the person moved or changed. */
interface Week {
  input: PlanInput;
  sessions: PlannedSession[];
  /** The planner's notes on the first proposal (e.g. fewer sessions fit than wished). */
  notes: PlanNote[];
}

/**
 * First run (#61, #220): three pictures of how a week works, then what the person likes, when they could, how Weekbeat
 * should work for them, the health self-check, and the first week to look at and change. Nothing is stored before the end; a yes in the self-check
 * ends the setup there, and the plan rests.
 *
 * `person` (#288): the same questions for somebody who joins the household, with their name.
 * `again` (#288): the same questions with the person's answers filled in. Only what they change is saved.
 */
export function Setup({
  onStart,
  onDone,
  person,
  again,
}: {
  onStart: () => void;
  onDone: (profileId: Id, hash?: string) => void;
  person?: { name: string; onBack: () => void };
  again?: Answered & { aim?: AimDraft; onBack: () => void };
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  /** The answers from before, as they were when the questions opened. */
  const [was] = useState(() => again && choicesOf(again));
  const [stage, setStage] = useState<Stage>(again || person ? 'aim' : 'welcome');
  const [aim, setAim] = useState<AimDraft | undefined>(again?.aim);
  const [aimError, setAimError] = useState('');
  const [tiles, setTiles] = useState<TileId[]>(was?.tiles ?? []);
  const [sports, setSports] = useState<Id[]>(was?.sports ?? []);
  const [fixedDates, setFixedDates] = useState<FixedDate[]>(was?.fixedDates ?? []);
  const [hours, setHours] = useState<Hours>(was?.hours ?? {});
  const [length, setLength] = useState<Length>(was?.length ?? 'auto');
  const [coachDays, setCoachDays] = useState<Weekday[]>([]);
  const [coachError, setCoachError] = useState(false);
  const [slots, setSlots] = useState<Slot[]>(was?.slots ?? []);
  const [frequency, setFrequency] = useState<Frequency>(was?.frequency ?? 'auto');
  const [workBreak, setWorkBreak] = useState(was?.workBreak ?? false);
  const [slotsError, setSlotsError] = useState(false);
  const [regular, setRegular] = useState(was?.regular ?? false);
  const [autoPlan, setAutoPlan] = useState(was?.autoPlan ?? false);
  const [mood, setMood] = useState<Mood>(was?.mood ?? 'play');
  /** Only opens the page to connect at the end; the consent is asked there. */
  const [garmin, setGarmin] = useState(false);
  /** The self-check was answered with no throughout. */
  const [checked, setChecked] = useState(false);
  const [week, setWeek] = useState<Week | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savedId = useRef<Id | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(!person);

  // Move focus to each new step's heading so screen reader and keyboard users start there (not on first load, but when a person was just named).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [stage]);

  const name = person?.name;
  const choices = useMemo<SetupChoices>(
    () => ({
      lang,
      ...(name ? { name } : {}),
      ...(aim ? { aim } : {}),
      tiles,
      sports,
      fixedDates,
      coachDays,
      slots,
      hours,
      frequency,
      length,
      workBreak,
      regular,
      autoPlan,
      mood,
    }),
    [
      lang,
      name,
      aim,
      tiles,
      sports,
      fixedDates,
      coachDays,
      slots,
      hours,
      frequency,
      length,
      workBreak,
      regular,
      autoPlan,
      mood,
    ],
  );

  const showWeek = () => {
    const now = new Date();
    const weekStart = toIsoDate(weekOf(now)[0]!);
    const input = draftInput(choices, {
      weekStart,
      notBefore: localIso(now),
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      daylight: daylightFor(weekStart, fallbackSpot()),
    });
    setWeek({ input, ...firstWeek(input) });
    setStage('week');
  };

  const save = async (sessions: PlannedSession[], flagged: boolean) => {
    onStart();
    savedId.current = await saveSetup(db, choices, knowledgeRules, sessions, {
      today: toIsoDate(new Date()),
      flagged,
    });
  };
  /** Saves the week; `hash` opens the page of something the person wants to add right away. */
  const finish = async (sessions: PlannedSession[], hash?: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await save(sessions, false);
      onDone(savedId.current!, hash);
    } catch (err) {
      setSaveError(String(err));
      setSaving(false);
    }
  };

  /** Saves the changed answers; the goal only when it was touched. */
  const saveAgain = async () => {
    if (!again || !was || saving) return;
    setSaving(true);
    const { aim: draft, ...rest } = choices;
    try {
      const changed = draft && draft !== again.aim ? { aim: draft } : {};
      await updateSetup(db, again, was, { ...rest, ...changed }, knowledgeRules, toIsoDate(new Date()));
      onDone(again.profile.id);
    } catch (err) {
      setSaveError(errorText(t, err));
      setSaving(false);
    }
  };

  const steps = again ? AGAIN : STEPS;
  const step = steps.indexOf(stage);
  return (
    <section className="setup" aria-labelledby="setup-h">
      {step >= 0 && (
        <StepBars n={step + 1} of={steps.length} label={t('setup.step', { n: step + 1, of: steps.length })} visible />
      )}
      {stage === 'welcome' && <Welcome heading={heading} onNext={() => setStage('aim')} />}
      {stage === 'aim' && (
        <div className="setup-body">
          <h2 id="setup-h" ref={heading} tabIndex={-1}>
            {t('aim.ask.first')}
          </h2>
          <p className="lead">
            {name ? t('setup.person', { name }) : t(again ? 'setup.again.intro' : 'aim.ask.intro')}
          </p>
          <AimFields
            value={aim}
            onChange={(d) => {
              setAim(d);
              setAimError('');
            }}
            likes={hobbiesOf(tiles, [], sports)}
            today={toIsoDate(new Date())}
            label="setup-h"
            error={aimError}
          />
          <Actions
            onBack={again?.onBack ?? person?.onBack ?? (() => setStage('welcome'))}
            onNext={() => {
              const missing = aim && missingIn(aim);
              if (missing) {
                setAimError(t(`errors.${missing}`));
                return;
              }
              const joined = withAimSport(aim, tiles, sports);
              setTiles(joined.tiles);
              setSports(joined.sports);
              setStage('likes');
            }}
            nextLabel={t('common.next')}
          />
        </div>
      )}
      {stage === 'likes' && (
        <LikesStep
          heading={heading}
          tiles={tiles}
          onChange={setTiles}
          sports={sports}
          onSports={setSports}
          fixedDates={fixedDates}
          onFixedDates={setFixedDates}
          coached={again?.coached ?? false}
          coachDays={coachDays}
          coachError={coachError}
          onCoachDays={(d) => {
            setCoachDays(d);
            setCoachError(false);
          }}
          onBack={() => setStage('aim')}
          onNext={() => {
            const days = coachDaysOf(choices);
            if (!coachDaysFit(days)) {
              setCoachError(true);
              return;
            }
            // A goal sport taken off by mistake comes back, with its place: without one it never gets planned (#320).
            const joined = withAimSport(aim, tiles, sports);
            setTiles(joined.tiles);
            setSports(joined.sports);
            setSlots(withCoachDays(slots, days));
            setSlotsError(false);
            setStage('times');
          }}
        />
      )}
      {stage === 'times' && (
        <TimesStep
          heading={heading}
          coached={coachDaysOf(choices).length > 0}
          slots={slots}
          likes={hobbiesOf(tiles, coachDaysOf(choices), sports)}
          fixedDates={fixedDates}
          onFixedDates={setFixedDates}
          hours={hours}
          onHours={setHours}
          frequency={frequency}
          ownGoal={again !== undefined && !simpleGoal(again.profile.goals)}
          goal={setupGoal(choices, knowledgeRules)}
          length={length}
          onLength={setLength}
          error={slotsError}
          onSlots={(s) => {
            setSlots(s);
            setSlotsError(false);
          }}
          onFrequency={setFrequency}
          workBreak={workBreak}
          onWorkBreak={setWorkBreak}
          onBack={() => setStage('likes')}
          onNext={() => {
            if (slots.length === 0) setSlotsError(true);
            else setStage('wishes');
          }}
        />
      )}
      {stage === 'wishes' && (
        <WishesStep
          heading={heading}
          startsShort={length === 'auto'}
          regular={regular}
          onRegular={setRegular}
          autoPlan={autoPlan}
          onAutoPlan={setAutoPlan}
          mood={mood}
          onMood={setMood}
          garmin={garmin}
          onGarmin={setGarmin}
          onBack={() => setStage('times')}
          again={again !== undefined}
          error={saveError}
          onNext={() => (again ? void saveAgain() : setStage('health'))}
        />
      )}
      {stage === 'health' && (
        <>
          <h2 id="setup-h" ref={heading} tabIndex={-1}>
            {t('setup.healthTitle')}
          </h2>
          <div className="setup-panel">
            <HealthCheck
              profile={draftProfile(choices, knowledgeRules)}
              allNo={checked}
              onSave={async (flagged) => {
                if (flagged) await save([], true);
                else setChecked(true);
              }}
              onDone={() => (savedId.current ? onDone(savedId.current) : showWeek())}
              onCancel={() => setStage('wishes')}
              cancelLabel={t('common.back')}
            />
          </div>
        </>
      )}
      {stage === 'week' && week && (
        <WeekStep
          heading={heading}
          choices={choices}
          week={week}
          garmin={garmin}
          error={saveError}
          onSessions={(sessions) => setWeek({ ...week, sessions })}
          onBack={() => setStage('health')}
          onNext={(hash) => void finish(week.sessions, hash)}
        />
      )}
    </section>
  );
}

type Heading = RefObject<HTMLHeadingElement | null>;

function Actions({ onBack, onNext, nextLabel }: { onBack?: () => void; onNext: () => void; nextLabel: string }) {
  const { t } = useTranslation();
  return (
    <div className="setup-actions">
      {onBack && (
        <button type="button" className="ghost" onClick={onBack}>
          {t('common.back')}
        </button>
      )}
      <button type="button" className="cta" onClick={onNext}>
        {nextLabel}
      </button>
    </div>
  );
}

const HOW = ['could', 'pick', 'done'] as const;

/** How a week works, in three pictures, before anything is asked (#220). */
function Welcome({ heading, onNext }: { heading: Heading; onNext: () => void }) {
  const { t } = useTranslation();
  const unrevoked = useUnrevoked();
  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.title')}
      </h2>
      {unrevoked && (
        <p className="error" role="alert">
          {t('startOver.unrevoked')}
        </p>
      )}
      <ol className="setup-how">
        {HOW.map((k) => (
          <li key={k}>
            <HowPicture step={k} />
            <span>{t(`setup.how.${k}`)}</span>
          </li>
        ))}
      </ol>
      <Actions onNext={onNext} nextLabel={t('setup.start')} />
      <p className="small">{t('setup.startHint')}</p>
      <p className="small">{t('health.disclaimer')}</p>
    </div>
  );
}

const CELLS = [
  [4, 5],
  [25, 5],
  [4, 25],
  [25, 25],
] as const;

/** Dashed = possible, filled = planned, ticked = done: the same three looks as in the week. */
function HowPicture({ step }: { step: (typeof HOW)[number] }) {
  return (
    <svg className="how-picture" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      {CELLS.map(([x, y], i) => {
        const filled = step !== 'could' && (i === 0 || i === 3);
        return <rect key={i} className={filled ? 'filled' : 'open'} x={x} y={y} width="15" height="14" rx="4" />;
      })}
      {step === 'done' && <path d="M8 12l3 3 5-6" />}
    </svg>
  );
}

function LikesStep({
  heading,
  tiles,
  onChange,
  sports,
  onSports,
  fixedDates,
  onFixedDates,
  coached,
  coachDays,
  coachError,
  onCoachDays,
  onBack,
  onNext,
}: {
  heading: Heading;
  tiles: TileId[];
  onChange: (t: TileId[]) => void;
  sports: Id[];
  onSports: (ids: Id[]) => void;
  fixedDates: FixedDate[];
  onFixedDates: (f: FixedDate[]) => void;
  /** A Freeletics plan is stored; its days are changed on its own page. */
  coached: boolean;
  coachDays: Weekday[];
  coachError: boolean;
  onCoachDays: (d: Weekday[]) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [picking, setPicking] = useState('');
  const picked = MORE_SPORTS.filter((a) => sports.includes(a.id));
  const own = picked.filter((a) => a.suggest === 'never');
  // Open from the start when something behind it is already picked (coming back).
  const [all, setAll] = useState(() => sports.length > 0 || TILES.slice(FIRST_TILES).some((x) => tiles.includes(x.id)));
  const more = useRef<HTMLButtonElement>(null);
  const showAll = () => {
    setAll(true);
    // The button is gone: go on with the first new tile.
    requestAnimationFrame(() => more.current?.focus());
  };
  const long = weekdayNames(i18n.resolvedLanguage);
  const short = weekdayNames(i18n.resolvedLanguage, 'short');
  const list = new Intl.ListFormat(localeOf(lang));
  const planned = [
    ...TILES.filter((x) => tiles.includes(x.id)).map((x) => t(`setup.tiles.${x.id}.label`)),
    ...picked.filter((a) => a.suggest !== 'never').map((a) => a.name[lang]),
  ];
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
        {(all ? TILES : TILES.slice(0, FIRST_TILES)).map((tile, i) => {
          const on = tiles.includes(tile.id);
          return (
            <button
              key={tile.id}
              ref={i === FIRST_TILES ? more : undefined}
              type="button"
              className="tile"
              aria-pressed={on}
              onClick={() => toggle(tile.id)}
            >
              <span className="tile-label">{t(`setup.tiles.${tile.id}.label`)}</span>{' '}
              <span className="tile-sub">{t(`setup.tiles.${tile.id}.sub`)}</span>
              {on && <Check />}
            </button>
          );
        })}
        {picked.map((a) => (
          <button
            key={a.id}
            type="button"
            className="tile"
            aria-pressed="true"
            onClick={() => onSports(sports.filter((x) => x !== a.id))}
          >
            <span className="tile-label">{a.name[lang]}</span>
            <Check />
          </button>
        ))}
      </div>
      {all && (
        <div className="field">
          <label htmlFor="setup-more-sport">{t('setup.likes.other')}</label>
          <div className="row">
            <select id="setup-more-sport" value={picking} onChange={(e) => setPicking(e.target.value)}>
              <option value="">{t('setup.likes.choose')}</option>
              <ActivityOptions
                activities={moreSports(sports).sort((a, b) =>
                  recordName(a)[lang].localeCompare(recordName(b)[lang], lang),
                )}
                name={(a) => recordName(a)[lang]}
                hobbies={[]}
              />
            </select>
            <button
              type="button"
              className="ghost"
              disabled={!picking}
              onClick={() => {
                onSports([...sports, picking]);
                setPicking('');
              }}
            >
              {t('setup.likes.add')}
            </button>
          </div>
        </div>
      )}
      {!all && (
        <button type="button" className="ghost" onClick={showAll}>
          {t('setup.likes.more')}
        </button>
      )}
      <p className={planned.length > 0 ? 'setup-tell' : 'small'} role="status">
        {planned.length > 0
          ? t('setup.likes.tell', { count: planned.length, sports: list.format(planned) })
          : t('setup.likes.none')}
      </p>
      {own.length > 0 && (
        <div className="setup-panel stack">
          <p>{t('setup.likes.own', { sports: list.format(own.map((a) => a.name[lang])) })}</p>
          <FixedDates value={fixedDates} likes={own.map((a) => a.id)} onChange={onFixedDates} />
        </div>
      )}
      {coached && tiles.includes('freeletics') && <p className="small">{t('setup.again.coach')}</p>}
      {!coached && tiles.includes('freeletics') && (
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
      <Actions onBack={onBack} onNext={onNext} nextLabel={t('common.next')} />
    </div>
  );
}

function TimesStep({
  heading,
  coached,
  likes,
  fixedDates,
  onFixedDates,
  slots,
  hours,
  frequency,
  ownGoal,
  goal,
  length,
  workBreak,
  error,
  onSlots,
  onHours,
  onFrequency,
  onLength,
  onWorkBreak,
  onBack,
  onNext,
}: {
  heading: Heading;
  /** The Coach days already have a time in the grid. */
  coached: boolean;
  likes: Id[];
  fixedDates: FixedDate[];
  onFixedDates: (f: FixedDate[]) => void;
  slots: Slot[];
  hours: Hours;
  frequency: Frequency;
  /** The weekly goal has several parts, so it is not asked here. */
  ownGoal: boolean;
  /** What Weekbeat would plan in a full week. */
  goal: { sessions: number; sessionMin: number };
  length: Length;
  workBreak: boolean;
  error: boolean;
  onSlots: (s: Slot[]) => void;
  onHours: (h: Hours) => void;
  onFrequency: (f: Frequency) => void;
  onLength: (l: Length) => void;
  onWorkBreak: (on: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, i18n } = useTranslation();
  const long = weekdayNames(i18n.resolvedLanguage);
  const short = weekdayNames(i18n.resolvedLanguage, 'short');
  const days = daysOf(slots, fixedDates);
  // Open from the start when there are some already.
  const [ownDates] = useState(() => fixedDates.length > 0);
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
      {hasWorkdayNoon(slots) && (
        <label className="choice">
          <input type="checkbox" checked={workBreak} onChange={(e) => onWorkBreak(e.target.checked)} />
          <span>{t('setup.times.workBreak')}</span>
        </label>
      )}
      <details className="setup-hours" open={ownDates || undefined}>
        <summary>{t('fixed.title')}</summary>
        <p className="small">{t('fixed.hint')}</p>
        <FixedDates value={fixedDates} likes={likes} onChange={onFixedDates} />
      </details>
      <HoursFields slots={slots} hours={hours} onChange={onHours} />
      {ownGoal ? (
        <p className="small">{t('setup.again.goal')}</p>
      ) : (
        <fieldset className="freq">
          <legend>{t('setup.times.howOften')}</legend>
          <div className="freq-options">
            {FREQUENCIES.map((f) => (
              <button key={f} type="button" aria-pressed={frequency === f} onClick={() => onFrequency(f)}>
                {f === 'auto' ? t('setup.times.auto') : t('setup.times.perWeek', { count: f })}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="freq">
        <legend>{t('setup.times.howLong')}</legend>
        <div className="freq-options">
          {LENGTHS.map((l) => (
            <button key={l} type="button" aria-pressed={length === l} onClick={() => onLength(l)}>
              {l === 'auto' ? t('setup.times.autoLength') : t('setup.week.minutes', { count: l })}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="setup-tell" role="status">
        {ownGoal
          ? ''
          : days > goal.sessions
            ? t('setup.times.tellRoom', { days, count: goal.sessions })
            : days === 1 && goal.sessions > 1
              ? t('setup.times.tellOne', { count: goal.sessions })
              : days > 0 && t('setup.times.tellFull', { count: days })}
      </p>
      {error && (
        <p className="error" role="alert">
          {t('setup.times.tellNone')}
        </p>
      )}
      <Actions onBack={onBack} onNext={onNext} nextLabel={t('common.next')} />
    </div>
  );
}

/** How Weekbeat should work for the person (#230): each answer says what it brings, and all have a usual one. */
function WishesStep({
  heading,
  startsShort,
  regular,
  autoPlan,
  mood,
  garmin,
  onRegular,
  onAutoPlan,
  onMood,
  onGarmin,
  again,
  error,
  onBack,
  onNext,
}: {
  heading: Heading;
  /** Weekbeat picks the length: short at first for those who are new to it (#288). */
  startsShort: boolean;
  /** The last step when the questions are answered again. */
  again: boolean;
  error: string;
  regular: boolean;
  autoPlan: boolean;
  mood: Mood;
  garmin: boolean;
  onRegular: (yes: boolean) => void;
  onAutoPlan: (on: boolean) => void;
  onMood: (m: Mood) => void;
  onGarmin: (yes: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.wishes.title')}
      </h2>
      <p className="lead">{t('setup.wishes.intro')}</p>
      <div className="setup-panel stack">
        <Choices
          legend={t('setup.wishes.level.title')}
          options={(['new', 'regular'] as const).map((id) => ({
            id,
            name: t(`setup.wishes.level.${id}.name`),
            text: t(id === 'new' && startsShort ? 'setup.wishes.level.new.short' : `setup.wishes.level.${id}.text`),
          }))}
          value={regular ? 'regular' : 'new'}
          onChange={(v) => onRegular(v === 'regular')}
        />
        <Choices
          legend={t('setup.wishes.plan.title')}
          options={(['self', 'auto'] as const).map((id) => ({
            id,
            name: t(`setup.wishes.plan.${id}.name`),
            text: t(`setup.wishes.plan.${id}.text`),
          }))}
          value={autoPlan ? 'auto' : 'self'}
          onChange={(v) => onAutoPlan(v === 'auto')}
        />
        <Choices
          legend={t('setup.wishes.mood.title')}
          options={MOOD_IDS.map((id) => ({
            id,
            name: t(`setup.wishes.mood.${id}.name`),
            text: t(`setup.wishes.mood.${id}.text`),
          }))}
          value={mood}
          onChange={onMood}
        />
        {CLIENT_ID && !again && (
          <div className="stack">
            <strong aria-hidden="true">{t('setup.wishes.garmin.title')}</strong>
            <Segmented
              label={t('setup.wishes.garmin.title')}
              options={(['no', 'yes'] as const).map((value) => ({ value, text: t(`common.${value}`) }))}
              value={garmin ? 'yes' : 'no'}
              onChange={(v) => onGarmin(v === 'yes')}
            />
            <p className="small" role="status">
              {t(garmin ? 'setup.wishes.garmin.yes' : 'setup.wishes.garmin.no')}
            </p>
          </div>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Actions onBack={onBack} onNext={onNext} nextLabel={t(again ? 'setup.again.save' : 'common.next')} />
    </div>
  );
}

/** One question with an answer picked already; the line under each answer says what it brings. */
function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { id: T; name: string; text: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.id} className="choice">
          <input type="radio" name={id} checked={value === o.id} onChange={() => onChange(o.id)} />
          <span>
            <strong>{o.name}</strong>
            <span className="style-text">{o.text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Earlier, later, or longer than the usual columns: only for the times that are picked (owner decision 28.12.2026). */
function HoursFields({ slots, hours, onChange }: { slots: Slot[]; hours: Hours; onChange: (h: Hours) => void }) {
  const { t } = useTranslation();
  const used = hoursInUse(slots);
  if (used.length === 0) return null;
  return (
    <details className="setup-hours">
      <summary>{t('setup.hours.title')}</summary>
      <p className="small">{t('setup.hours.hint')}</p>
      {used.map((key) => {
        const { from, to } = hours[key] ?? usualHours(key);
        const name = t(`setup.hours.${key}`);
        const set = (next: { from: string; to: string }) => onChange({ ...hours, [key]: next });
        return (
          <div key={key} className="hours-row" role="group" aria-label={name}>
            <span>{name}</span>
            <select
              aria-label={t('setup.hours.from', { name })}
              value={from}
              onChange={(e) => {
                const start = e.target.value;
                const ends = endsAfter(start);
                // A later start keeps the end while there is room for a session, else two hours.
                set({ from: start, to: ends.indexOf(to) >= 2 ? to : (ends[3] ?? ends.at(-1)!) });
              }}
            >
              {startsOf(key).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <span aria-hidden="true">–</span>
            <select
              aria-label={t('setup.hours.to', { name })}
              value={to}
              onChange={(e) => set({ from, to: e.target.value })}
            >
              {endsAfter(from).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
        );
      })}
    </details>
  );
}

/** What many already have: the week is saved, then its page opens. Nothing here is needed. */
const ALSO = [
  { id: 'membership', hash: '#/orte' },
  { id: 'watch', hash: meHash('connect') },
  { id: 'calendar', hash: meHash('connect') },
] as const;

const partOfSlot = (s: Slot) => s.slice(2) as Part;

/** The first week, day by day: what is planned, what else would be possible; a tap opens a session (#220). */
function WeekStep({
  heading,
  choices,
  week,
  garmin,
  error,
  onSessions,
  onBack,
  onNext,
}: {
  heading: Heading;
  choices: SetupChoices;
  week: Week;
  /** Goes on to connecting the watch. */
  garmin: boolean;
  error: string;
  onSessions: (s: PlannedSession[]) => void;
  onBack: () => void;
  onNext: (hash?: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  const long = weekdayNames(lang);
  const { input, sessions, notes } = week;
  // Why it is fewer than the weekly goal stands next to the number (#288).
  const goalNotes = notes.filter((n) => n.kind === 'goal-short');
  const otherNotes = notes.filter((n) => n.kind !== 'goal-short');
  const [open, setOpen] = useState<Weekday | null>(null);
  const [message, setMessage] = useState('');
  const rows = useRef(new Map<Weekday, HTMLButtonElement>());
  const target = useRef<Weekday | null>(null);
  // The button that was tapped is gone: go on at the session it was about.
  useEffect(() => {
    if (target.current === null) return;
    rows.current.get(target.current)?.focus();
    target.current = null;
  }, [sessions]);

  const ahead = openSlots(input);
  const today = isoWeekday(new Date(input.notBefore ?? `${input.weekStart}T00:00`));
  const possible = new Intl.ListFormat(localeOf(lang), { type: 'disjunction' });
  const partNames = (parts: Part[]) =>
    possible.format(PART_IDS.filter((p) => parts.includes(p)).map((p) => t(`setup.times.parts.${p}`)));
  const dayOf = (s: PlannedSession) => isoWeekday(new Date(`${s.start}:00`));
  const needs = needsOf(choices.tiles);
  const needsCoach = needs.coach && coachDaysOf(choices).length === 0;

  const change = (index: number, next: PlannedSession, text: string) => {
    target.current = dayOf(next);
    setOpen(null);
    setMessage(text);
    onSessions(withSession(sessions, index, next));
  };

  return (
    <div className="setup-body">
      <h2 id="setup-h" ref={heading} tabIndex={-1}>
        {t('setup.week.title')}
      </h2>
      <p className={sessions.length > 0 ? 'lead' : 'setup-tell'}>
        {sessions.length > 0 ? t('setup.week.intro', { count: sessions.length }) : t('setup.week.empty')}
      </p>
      {goalNotes.map((n, i) => (
        <p key={i}>{n.text[lang]}</p>
      ))}
      <p className="week-key" aria-hidden="true">
        <span className="planned">{t('setup.week.planned')}</span>
        <span className="possible">{t('setup.week.possible')}</span>
      </p>
      <p className="small" role="status">
        {message}
      </p>
      <ul className="setup-week" aria-label={t('setup.week.listLabel')}>
        {DAYS.map((d) => {
          const index = sessions.findIndex((s) => dayOf(s) === d);
          const s = sessions[index];
          const free = ahead.filter((x) => Number(x[0]) === d).map((x) => partOfSlot(x));
          return (
            <li key={d}>
              <span className="day-name" aria-hidden="true">
                {short[d - 1]}
              </span>
              {s ? (
                <div className="setup-session">
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) rows.current.set(d, el);
                      else rows.current.delete(d);
                    }}
                    aria-expanded={open === d}
                    onClick={() => {
                      setMessage('');
                      setOpen(open === d ? null : d);
                    }}
                  >
                    <span className="sr-only">{long[d - 1]}, </span>
                    <strong>{sessionName(s, lang)}</strong>
                    <span className="meta">
                      {isFixed(s) ? s.start.slice(11, 16) : t(`setup.times.parts.${partOf(s.start.slice(11))}`)} ·{' '}
                      {t('setup.week.minutes', { count: s.durationMin })}
                    </span>
                  </button>
                  {open === d && <SessionPanel input={input} sessions={sessions} index={index} onChange={change} />}
                </div>
              ) : free.length > 0 ? (
                <p className="possible">
                  <span className="sr-only">{long[d - 1]}: </span>
                  {t('setup.week.free', { parts: partNames(free) })}
                </p>
              ) : (
                <p className="none">
                  <span className="sr-only">{long[d - 1]}: </span>
                  {t(
                    d < today || choices.slots.some((x) => Number(x[0]) === d)
                      ? 'setup.week.past'
                      : 'setup.week.noTime',
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {(otherNotes.length > 0 || needsCoach || needs.place) && (
        <ul className="setup-notes">
          {otherNotes.map((n, i) => (
            <li key={i}>{n.text[lang]}</li>
          ))}
          {needsCoach && <li>{t('setup.week.needsCoach')}</li>}
          {needs.place && <li>{t('setup.week.needsPlace')}</li>}
        </ul>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {sessions.length > 0 && <p className="small">{t('setup.week.saved')}</p>}
      <Actions
        onBack={onBack}
        onNext={() => onNext(garmin ? meHash('connect') : undefined)}
        nextLabel={t(garmin ? 'setup.week.acceptGarmin' : 'setup.week.accept')}
      />
      <fieldset className="freq">
        <legend>{t('setup.also.title')}</legend>
        <p className="small">{t('setup.also.hint')}</p>
        <div className="freq-options">
          {ALSO.filter(({ id }) => !(garmin && id === 'watch')).map(({ id, hash }) => (
            <button key={id} type="button" onClick={() => onNext(hash)}>
              {t(`setup.also.${id}`)}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** One session of the first week: why it is there, and where or what it could be instead. */
function SessionPanel({
  input,
  sessions,
  index,
  onChange,
}: {
  input: PlanInput;
  sessions: PlannedSession[];
  index: number;
  onChange: (index: number, next: PlannedSession, text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const short = weekdayNames(lang, 'short');
  const long = weekdayNames(lang);
  const s = sessions[index]!;
  const name = sessionName(s, lang);
  const options = useMemo(() => moveOptions(input, sessions, index), [input, sessions, index]);
  const [message, setMessage] = useState('');
  const swap = () => {
    const next = otherSport(input, sessions, index);
    if (!next) setMessage(t('setup.week.noSwap'));
    else onChange(index, next, t('setup.week.swapped', { from: name, to: sessionName(next, lang) }));
  };
  if (isFixed(s))
    return (
      <div className="session-panel">
        {reasonText(s.why, lang) && <p className="why">{reasonText(s.why, lang)}</p>}
        <p className="why">{t('fixed.stays')}</p>
      </div>
    );
  return (
    <div className="session-panel">
      {reasonText(s.why, lang) && <p className="why">{reasonText(s.why, lang)}</p>}
      <div role="group" aria-labelledby="setup-move">
        <strong id="setup-move">{t('setup.week.moveTo')}</strong>
        {options.length === 0 ? (
          <p className="why">{t('setup.week.moveNone')}</p>
        ) : (
          <div className="freq-options">
            {options.map(({ slot, session }) => {
              const d = Number(slot[0]);
              return (
                <button
                  key={slot}
                  type="button"
                  className="ghost"
                  onClick={() => onChange(index, session, t('setup.week.moved', { name, day: long[d - 1] }))}
                >
                  <span aria-hidden="true">{short[d - 1]}</span>
                  <span className="sr-only">{long[d - 1]}</span> {t(`setup.times.parts.${partOfSlot(slot)}`)}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {s.programmeId ? (
        <p className="why">{t('setup.week.coachSet')}</p>
      ) : (
        <button type="button" className="ghost" onClick={swap}>
          {t('setup.week.swap')}
        </button>
      )}
      <p className="why" role="status">
        {message}
      </p>
    </div>
  );
}
