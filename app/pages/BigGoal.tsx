import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  distanceOf,
  entryCounts,
  furthest,
  getAvailability,
  leadsTo,
  setBigGoal,
  toIsoDate,
  wayTo,
  type BigGoal as Goal,
  type Lang,
  type LoggedActivity,
  type PlannedSession,
  type Profile,
  type TimeWindow,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { ActivityOptions } from '../components/ActivityOptions.tsx';
import { WayBars } from '../components/WayBars.tsx';
import { goalActivities, goalName, wayFrom } from '../bigGoal.ts';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { optionalNumber } from '../memberships.ts';
import { PATH_HASH, padHash } from '../pathPages.ts';
import { SUGGEST_HASH } from '../sunday.ts';
import { useDateText } from '../useDateText.ts';

interface Known {
  logs: LoggedActivity[];
  sessions: PlannedSession[];
  windows: TimeWindow[];
}

/** "Großes Ziel" (#230): set a distance and a day, then see the way there, worked out anew from what really happened. */
export function BigGoal({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  /** `from`: they came to say how far they got lately. */
  const [editing, setEditing] = useState<boolean | 'from'>(false);
  const [message, setMessage] = useState('');
  /** A new goal was just set: its pad is on the mixer now. */
  const [fresh, setFresh] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const known = useLiveQuery(
    async (): Promise<Known> => ({
      logs: await db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      sessions: await db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      windows: (await getAvailability(db, profile.id))?.windows ?? [],
    }),
    [profile.id],
  );
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!known) return null;
  const goal = profile.bigGoal;
  const today = toIsoDate(new Date());
  // The button or form that was used is gone: go on reading from the top.
  const say = (text: string, isNew = false) => {
    setFresh(isNew);
    setEditing(false);
    setMessage(text);
    heading.current?.focus();
  };
  const end = async () => {
    await setBigGoal(db, profile.id, undefined, today);
    say(t('bigGoal.ended'));
  };
  const over = goal && goal.date < today;
  return (
    <section className="stack" aria-labelledby="big-goal-title">
      <p>
        <a href={PATH_HASH}>‹ {t('track.back')}</a>
      </p>
      <div className="page-head">
        <h2 id="big-goal-title" ref={heading} tabIndex={-1}>
          {t('bigGoal.title')}
        </h2>
        {!goal && <p className="muted">{t('bigGoal.intro')}</p>}
      </div>
      <p role="status" className="ok">
        {message}
      </p>
      {fresh && (
        <p>
          <a href={padHash('big')}>{t('mixer.see')}</a>
        </p>
      )}
      {goal &&
        !editing &&
        (over ? (
          <Afterwards goal={goal} {...known} />
        ) : (
          <TheWay goal={goal} profileId={profile.id} onAsk={() => setEditing('from')} {...known} />
        ))}
      {goal && !editing && (
        <div className="actions">
          <button type="button" className={over ? 'cta' : 'ghost'} onClick={() => setEditing(true)}>
            {t(over ? 'bigGoal.next' : 'bigGoal.change')}
          </button>
          <button type="button" className="ghost" onClick={() => void end()}>
            {t(over ? 'bigGoal.finish' : 'bigGoal.end')}
          </button>
        </div>
      )}
      {(!goal || editing) && (
        <GoalForm
          profile={profile}
          known={known}
          goal={over ? undefined : goal}
          startAtFrom={editing === 'from'}
          onSaved={(from) => say(t(from ? 'bigGoal.saved' : 'bigGoal.savedOnly'), !goal || over)}
          onCancel={goal && (() => say(''))}
        />
      )}
    </section>
  );
}

function TheWay({
  goal,
  profileId,
  onAsk,
  logs,
  sessions,
}: { goal: Goal; profileId: string; onAsk: () => void } & Known) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const way = wayFrom(goal, profileId, logs, sessions, toIsoDate(new Date()));
  // No way without a start (#258): ask how far they got lately.
  const ask = way.length === 0;
  const far = furthest(way);
  return (
    <article className="card" aria-labelledby="big-goal-name">
      <h3 id="big-goal-name">{goalName(goal, lang)}</h3>
      <p>
        {t('bigGoal.what', {
          activity: activityCatalogue.find((a) => a.id === goal.activityTypeId)?.name[lang],
          km: kmText(goal.distanceKm, lang),
          date: date(goal.date),
        })}
      </p>
      {ask ? (
        <>
          <p>{t('bigGoal.ask')}</p>
          <p className="muted">{t('bigGoal.askBreak')}</p>
        </>
      ) : (
        <WayBars way={way} />
      )}
      {way[0]?.kind === 'grow' && <p>{t('bigGoal.nextLong', { km: kmText(way[0].km, lang) })}</p>}
      {way[0]?.kind === 'less' && <p>{t('bigGoal.less', { km: kmText(way[0].km, lang) })}</p>}
      {way[0]?.kind === 'day' && <p>{t('bigGoal.dayWeek')}</p>}
      {far > 0 && <p className="muted">{farText(t, far, goal.distanceKm, lang)}</p>}
      <p className="muted small">{t('bigGoal.how')}</p>
      <div className="actions">
        {ask && (
          <button type="button" className="cta" onClick={onAsk}>
            {t('bigGoal.askButton')}
          </button>
        )}
        <a className="btn" href={SUGGEST_HASH}>
          {t('bigGoal.toWeek')}
        </a>
      </div>
    </article>
  );
}

const farText = (t: ReturnType<typeof useTranslation>['t'], far: number, target: number, lang: Lang) =>
  far >= target
    ? t('bigGoal.reaches', { km: kmText(target, lang) })
    : t('bigGoal.partly', { far: kmText(far, lang), km: kmText(target, lang) });

/** After the day: what happened, without a verdict. */
function Afterwards({ goal, logs }: { goal: Goal } & Known) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const kms = logs
    .filter((l) => !l.mergedIntoId && leadsTo(goal, l.activityTypeId) && l.start.startsWith(goal.date))
    .flatMap((l) => distanceOf(logs.filter((o) => o.id === l.id || o.mergedIntoId === l.id)) ?? []);
  return (
    <article className="card" aria-labelledby="big-goal-name">
      <h3 id="big-goal-name">{goalName(goal, lang)}</h3>
      <p>
        {kms.length > 0
          ? t('bigGoal.did', { date: date(goal.date), km: kmText(Math.max(...kms), lang) })
          : t('bigGoal.over', { date: date(goal.date) })}
      </p>
    </article>
  );
}

/** How far the longest free time of the week reaches, at the pace of their longest outing; unknown without free times. */
function kmInOneGo(from: Goal['from'], windows: readonly TimeWindow[]): number | undefined {
  const minutes = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  const longest = Math.max(0, ...windows.map((w) => minutes(w.to) - minutes(w.from)));
  return longest > 0 && from.durationMin > 0 ? Math.floor((longest / from.durationMin) * from.distanceKm) : undefined;
}

/** The longest outing of the sport in the logs of late, as the start of the form. */
function longestKnown(activityTypeId: string, { logs }: Known): { km: number; min: number } | undefined {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  return logs
    .filter((l) => !l.mergedIntoId && leadsTo({ activityTypeId }, l.activityTypeId) && l.start >= toIsoDate(since))
    .flatMap((l) => {
      const km = distanceOf(logs.filter((o) => o.id === l.id || o.mergedIntoId === l.id));
      return km ? [{ km, min: Math.round(l.durationMin) }] : [];
    })
    .sort((a, b) => b.km - a.km)[0];
}

function GoalForm({
  profile,
  known,
  goal,
  startAtFrom,
  onSaved,
  onCancel,
}: {
  profile: Profile;
  known: Known;
  goal?: Goal;
  startAtFrom: boolean;
  /** `known`: whether Weekbeat knows how far they got lately. */
  onSaved: (known: boolean) => void;
  onCancel?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const activities = goalActivities();
  const today = toIsoDate(new Date());
  // An old entry is not offered again as the longest one lately (#258).
  const old = goal !== undefined && !entryCounts(goal, today, knowledgeRules);
  const fromKm = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (startAtFrom) fromKm.current?.focus();
  }, [startAtFrom]);
  const startOf = (activityTypeId: string) => {
    const l = longestKnown(activityTypeId, known);
    return l ? { fromKm: kmText(l.km, lang), fromMin: String(l.min) } : { fromKm: '', fromMin: '' };
  };
  // The day in front already says what, when and how it is called (#288); one that has passed says nothing about the next.
  const front = profile.aim?.kind === 'day' ? profile.aim : undefined;
  const day = goal || (front?.until && front.until < today) ? undefined : front;
  const [f, setF] = useState(() => {
    const planned = activities.find((a) => a.id === day?.activityTypeId)?.id;
    const first = goal?.activityTypeId ?? planned ?? activities.find((a) => profile.hobbies.includes(a.id))?.id ?? '';
    const own = startOf(first);
    return {
      activityTypeId: first,
      km: goal ? kmText(goal.distanceKm, lang) : '',
      date: goal?.date ?? day?.until ?? '',
      name: (goal && front?.name) ?? goal?.name ?? day?.name ?? '',
      ...(goal && !old && !own.fromKm
        ? { fromKm: kmText(goal.from.distanceKm, lang), fromMin: String(goal.from.durationMin) }
        : own),
    };
  });
  const [error, setError] = useState<{ field: string; text: string } | null>(null);
  const set = (over: Partial<typeof f>) => {
    setF({ ...f, ...over });
    setError(null);
  };
  const num = (s: string) => optionalNumber(s) ?? Number.NaN;
  // Left as it was, or left empty because there is nothing new to say: the entry keeps its day.
  const empty = old && f.fromKm.trim() === '' && f.fromMin.trim() === '';
  const askNew = old && f.activityTypeId === goal.activityTypeId && !longestKnown(f.activityTypeId, known);
  const same = goal && num(f.fromKm) === goal.from.distanceKm && num(f.fromMin) === goal.from.durationMin;
  const kept = goal && f.activityTypeId === goal.activityTypeId && (empty || (!old && same)) ? goal : undefined;
  const draft = {
    name: f.name,
    activityTypeId: f.activityTypeId,
    distanceKm: num(f.km),
    date: f.date,
    from: kept?.from ?? { distanceKm: num(f.fromKm), durationMin: num(f.fromMin) },
    ...(kept ? { since: kept.since } : {}),
  };
  const ready = !empty && draft.distanceKm > 0 && draft.from.distanceKm > 0 && draft.date > today;
  const far = ready ? furthest(wayTo(draft, draft.from.distanceKm, today, knowledgeRules)) : 0;
  const inOneGo = ready ? kmInOneGo(draft.from, known.windows) : undefined;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await setBigGoal(db, profile.id, draft, today);
      onSaved(!empty);
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      setError({ field: err.field, text: t(`errors.${err.field}`, { defaultValue: err.message }) });
    }
  };
  const bad = (field: string) =>
    error?.field === field ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
  return (
    <form className="card" aria-labelledby={`${id}-title`} onSubmit={(e) => void submit(e)} noValidate>
      <h3 id={`${id}-title`}>{t(goal ? 'bigGoal.change' : 'bigGoal.set')}</h3>
      <div className="field">
        <label htmlFor={`${id}-a`}>{t('bigGoal.activity')}</label>
        <select
          id={`${id}-a`}
          value={f.activityTypeId}
          {...bad('activity')}
          onChange={(e) => set({ activityTypeId: e.target.value, ...startOf(e.target.value) })}
        >
          <option value="">{t('band.pick')}</option>
          <ActivityOptions activities={activities} hobbies={profile.hobbies} />
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-km`}>{t('bigGoal.km')}</label>
        <input
          id={`${id}-km`}
          inputMode="decimal"
          autoComplete="off"
          value={f.km}
          {...bad('distanceKm')}
          onChange={(e) => set({ km: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-d`}>{t('bigGoal.date')}</label>
        <input
          id={`${id}-d`}
          type="date"
          value={f.date}
          {...bad('bigGoalDate')}
          onChange={(e) => set({ date: e.target.value })}
        />
      </div>
      <fieldset className="field">
        <legend>{t('bigGoal.from')}</legend>
        <div className="row">
          <input
            inputMode="decimal"
            autoComplete="off"
            ref={fromKm}
            aria-label={t('bigGoal.fromKm')}
            value={f.fromKm}
            {...bad('bigGoalFrom')}
            onChange={(e) => set({ fromKm: e.target.value })}
          />
          <span className="muted">{t('band.kmIn')}</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            aria-label={t('bigGoal.fromMin')}
            value={f.fromMin}
            {...bad('bigGoalFrom')}
            onChange={(e) => set({ fromMin: e.target.value })}
          />
          <span className="muted">{t('profile.goalKinds.minutes')}</span>
        </div>
        <p className="muted small">{t(askNew ? 'bigGoal.fromOld' : 'bigGoal.fromHint')}</p>
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-n`}>{t('bigGoal.name')}</label>
        <input
          id={`${id}-n`}
          maxLength={60}
          autoComplete="off"
          value={f.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </div>
      {far > 0 && <p>{farText(t, far, draft.distanceKm, lang)}</p>}
      {inOneGo !== undefined && inOneGo < far && <p>{t('bigGoal.freeTime', { km: kmText(inOneGo, lang) })}</p>}
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error.text}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="cta">
          {t('common.save')}
        </button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
