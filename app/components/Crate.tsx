import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { focusRun, isPaused, type ActivityType, type Lang, type Profile } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import type { WeekBar } from '../brings.ts';
import {
  goalOffers,
  gearText,
  recordHint,
  recordText,
  sportRecord,
  sportRecords,
  surpriseRecord,
  triedOf,
  type CrateInput,
  type CrateRecord,
} from '../crate.ts';
import { crateWhy, judge } from '../crateWhy.ts';
import { whyText } from '../crateWhyText.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import type { loadJourneyData } from '../journeyData.ts';
import { localIso } from '../otherWeek.ts';
import { meHash } from '../mePages.ts';
import { JOURNEY_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { isPlain } from '../plain.ts';
import { plugNotes, pluggable, type Pluggable, type Practice, type Sessions } from '../plugIn.ts';
import type { PathWorld } from '../practiceData.ts';
import type { SportAmount } from '../sport.ts';
import type { SportDay } from '../sportDays.ts';
import { useRecordDrag } from '../useRecordDrag.ts';
import { sessionName } from '../sessionName.ts';
import { whenBreaks, whenDays } from '../whenDays.ts';
import { useBreakDays } from '../useBreakDays.ts';
import { planStart } from '../routineDays.ts';
import { useRoutineDays } from '../useRoutineDays.ts';
import { BreakDays } from './BreakDays.tsx';
import { PlanWeeks } from './PlanWeeks.tsx';
import { RoutineSessions } from './RoutineSessions.tsx';
import { AskedSport, SportPicker } from './SportRecord.tsx';
import { WhenDays } from './WhenDays.tsx';
import { WeekChallenges } from './WeekChallenges.tsx';
import { Brings } from './ui/Brings.tsx';
import { RecordCover } from './ui/RecordCover.tsx';
import { SONG_HASH } from '../journeySongs.ts';
import { effectsOf, helpsAim, nextStepOf, onBar, roleOf, shelvesOf, SHELVES } from '../shelves.ts';
import { TRACK_HASH } from '../trackData.ts';

/** The shelves below the stage: one for each place, to flick through; a record that is pulled out opens in its shelf. */
export function Crate({
  profile,
  today,
  world,
  data,
  bars,
  bar,
  asked,
  onAsk,
  onPlug,
  onSport,
  onDrag,
  tip,
  learning,
}: {
  profile: Profile;
  today: string;
  world: PathWorld;
  data: Awaited<ReturnType<typeof loadJourneyData>> & Pick<CrateInput, 'gear'>;
  bars: readonly WeekBar[];
  /** The bar of the week the person looks at: what brings it comes first and is marked. */
  bar?: WeekBar | undefined;
  /** The record pulled out. */
  asked?: CrateRecord;
  onAsk: (record: CrateRecord | undefined) => void;
  onPlug: (record: Pluggable, when?: Practice, sessions?: Sessions) => void;
  onSport: (activity: ActivityType, amount: SportAmount, days: readonly SportDay[]) => void;
  /** A record is in the hand, maybe over the stage already. */
  onDrag: (drag: { item: CrateRecord; over: boolean } | undefined) => void;
  /** The record Weekbeat would take next (#358). */
  tip?: string | undefined;
  /** The skill that makes room for another one. */
  learning?: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  /** The last surprise, so the next one is another. */
  const [last, setLast] = useState<string>();
  const { drag, ghost, area, onPointerDown, isTap } = useRecordDrag<CrateRecord>('.stage', onAsk);
  useEffect(() => onDrag(drag), [drag, onDrag]);
  const plain = isPlain(profile);
  const input = { profile, today, world, ...data, now: localIso(new Date()) };
  const shelves = shelvesOf(input);
  // Several goals or minutes: then the shelf says it without a number.
  const [only, ...others] = profile.goals;
  const sessions =
    only?.kind === 'sessions' && others.length === 0 && !only.categories && !only.activityTypeIds
      ? only.target
      : undefined;
  const tell = judge(input);
  const tried = triedOf({ profile, world, runs: data.runs });
  const pool = Object.values(shelves).flat();
  const surprise = () => {
    const pick = surpriseRecord(pool, last) ?? surpriseRecord(pool);
    if (!pick) return;
    setLast(pick.id);
    onAsk(pick);
  };
  const askedRole = asked && (shelves.new.length === 0 && asked.kind === 'sport' ? 'big' : roleOf(asked, profile));
  const hits = (r: CrateRecord) => !!bar && onBar(r, profile, bar);
  const cover = (r: CrateRecord) => {
    const hint = recordHint(r, profile, t, lang);
    const lacks = r.kind === 'journey' && r.missing && hint?.text;
    const why = lacks || whyText(tell(r).why, t, lang);
    const step = nextStepOf(r, data, lang);
    return (
      <li key={r.id}>
        <button
          type="button"
          className={['crate-cover', drag?.item.id === r.id ? 'out' : '', hits(r) ? 'hit' : '']
            .filter(Boolean)
            .join(' ')}
          onPointerDown={(e) => onPointerDown(e, r)}
          onClick={(e) => isTap(e) && onAsk(r)}
        >
          <span className="sleeve" aria-hidden="true">
            <RecordCover record={r} />
          </span>
          {tip === r.id && <span className="guide-tip">{t('guide.tip')}</span>}
          <strong>{recordText(r, t, lang).title}</strong>
          <Brings effects={effectsOf(r, profile)} goal={helpsAim(r, profile, bars)} />
          {why && <span className="crate-hint">{why}</span>}
          {step && <span className="crate-step">{t('shelf.step', { name: step })}</span>}
        </button>
      </li>
    );
  };

  return (
    <div className="crate" ref={area}>
      {SHELVES.map((role) => {
        const records = shelves[role];
        const here = askedRole === role;
        // What the person looks for comes first; the rest keeps its order.
        const sorted = bar ? [...records.filter(hits), ...records.filter((r) => !hits(r))] : records;
        if (records.length === 0 && !here && role !== 'challenge') return null;
        const title = `${id}-${role}`;
        const more =
          role === 'goal'
            ? { to: JOURNEY_HASH, text: 'crate.all' }
            : role === 'big'
              ? { to: RHYTHM_HASH, text: 'crate.allRoutines' }
              : undefined;
        return (
          (records.length > 0 || here || !plain) && (
            <section key={role} className="shelf" data-shelf={role} aria-labelledby={title}>
              <h3 id={title} tabIndex={-1}>
                {t(`shelf.${role}.title`)}
              </h3>
              <p className="muted">{t(`shelf.${role}.text`)}</p>
              <p className="shelf-rule">
                {role === 'big' && sessions
                  ? t('shelf.big.share', { count: sessions })
                  : role === 'goal' && learning
                    ? t('shelf.goal.swap', { name: learning })
                    : t(`shelf.${role}.many`)}
              </p>
              {role === 'challenge' && <WeekChallenges profile={profile} today={today} />}
              {sorted.length > 0 && <ul className="crate-covers">{sorted.map(cover)}</ul>}
              {here && asked && (
                <AskedRecord
                  record={asked}
                  {...{ profile, today, world, data, bars, onPlug, onSport }}
                  onBack={() => onAsk(undefined)}
                />
              )}
              {role === (plain ? 'big' : 'new') && (
                <SportPicker
                  sports={sportRecords(profile).map((r) => r.activity)}
                  onPick={(a) => onAsk(sportRecord(a))}
                />
              )}
              {more && (
                <p>
                  <a href={more.to}>{t(more.text)}</a>
                </p>
              )}
            </section>
          )
        );
      })}
      {!plain && <p className="muted">{t('crate.drag')}</p>}
      {drag && (
        <div ref={ghost} className="crate-ghost" aria-hidden="true">
          <RecordCover record={drag.item} />
        </div>
      )}
      {!isPaused(profile, today) && surpriseRecord(pool) && (
        <div className="actions">
          <button type="button" className="ghost" onClick={surprise}>
            {t('crate.surprise')}
          </button>
        </div>
      )}
      {!plain && (
        <p className="shelf-music">
          <a href={TRACK_HASH}>{t('crate.track.title')}</a>
          <a href={SONG_HASH}>{t('crate.song.title')}</a>
        </p>
      )}
      {tried.length > 0 && (
        <details className="crate-tried">
          <summary>{t('crate.tried')}</summary>
          <p className="muted">{t('crate.triedText')}</p>
          <ul>
            {tried.map((r) => (
              <li key={r.id}>
                <RecordCover record={r} />
                {r.kind === 'sport' ? (
                  <span>{recordText(r, t, lang).title}</span>
                ) : (
                  <a href={r.href}>{recordText(r, t, lang).title}</a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The record pulled out, in its shelf or below the stage where Weekbeat suggested it. */
export function AskedRecord({
  record,
  onSport,
  ...rest
}: Omit<Parameters<typeof Asked>[0], 'record'> & {
  record: CrateRecord;
  onSport: (activity: ActivityType, amount: SportAmount, days: readonly SportDay[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const { profile, today, world, bars, onBack } = rest;
  if (record.kind !== 'sport') return <Asked key={record.id} record={record} {...rest} />;
  return (
    <AskedSport
      key={record.id}
      activity={record.activity}
      profile={profile}
      today={today}
      why={whyText(crateWhy(record, { profile, today, world }), t, lang)}
      goal={helpsAim(record, profile, bars)}
      onPlug={onSport}
      onBack={onBack}
    />
  );
}

/** A record pulled out of the crate: what it asks, feeds, opens and brings along; nothing starts before the tap. */
function Asked({
  record,
  profile,
  today,
  world,
  data,
  bars,
  onPlug,
  onBack,
}: {
  record: CrateRecord;
  profile: Profile;
  today: string;
  world: PathWorld;
  data: Awaited<ReturnType<typeof loadJourneyData>> & Pick<CrateInput, 'gear'>;
  bars: readonly WeekBar[];
  onPlug: (record: Pluggable, when?: Practice, sessions?: Sessions) => void;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const shown = recordText(record, t, lang);
  const why = whyText(crateWhy(record, { profile, today, world }), t, lang);
  const effects = effectsOf(record, profile);
  const plan = record.kind === 'routine' && record.path.kind === 'plan' ? record.path : undefined;
  // A plan shows all of its weeks.
  const step = plan ? undefined : nextStepOf(record, data, lang);
  const learning = focusRun({ journeys, ...data, exercises: exerciseLibrary })?.journey;
  const rests = isPaused(profile, today);
  const snacks = useLiveQuery(() => db.plannedSnacks.where('profileId').equals(profile.id).toArray(), [profile.id]);
  /** The days the person chose; until then the suggestion. */
  const [chosen, setChosen] = useState<readonly string[]>();
  const plug = pluggable(record) && !rests ? record : undefined;
  const notes =
    plug && snacks ? plugNotes(plug, { t, lang, profile, world, runs: data.runs, learning, snacks, today }) : [];
  const when =
    plug?.kind === 'journey' && snacks ? whenDays(plug.journey, profile, today, { ...data, snacks }) : undefined;
  // Breaks from before make room, so every day is free.
  const breaks = plug?.kind === 'routine' ? whenBreaks(plug.path, profile, today, []) : undefined;
  const breakState = useBreakDays(breaks);
  const routine = useRoutineDays(
    profile,
    today,
    plug?.kind === 'routine' && !breaks ? plug.path.steps[0]?.goal : undefined,
    world,
    plug?.kind === 'routine' ? planStart(plug.path, today) : undefined,
    true,
  );
  const on = chosen ?? when?.suggested ?? [];
  const goal = goalOffers(profile, today).some((r) => r.id === record.id);
  const askLabel = ({ session }: CrateRecord & { kind: 'meet' }) =>
    session
      ? t('crate.askFor', {
          name: sessionName(session, lang),
          day: new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(
            new Date(`${session.start.slice(0, 10)}T12:00`),
          ),
        })
      : t('crate.planFirst');
  return (
    <div className="mixer-lcd crate-asked">
      <h4 className="mixer-name" tabIndex={-1} data-shown={record.id}>
        {plug ? t('crate.with', { name: shown.title }) : shown.title}
      </h4>
      <Brings effects={effects} goal={helpsAim(record, profile, bars)} />
      <dl>
        {why && (
          <div>
            <dt>{t('crate.why.title')}</dt>
            <dd>{why[0]!.toLocaleUpperCase(lang) + why.slice(1)}</dd>
          </div>
        )}
        {(['does', ...(effects.length > 0 ? [] : (['feeds'] as const)), 'opens'] as const).map((k) => (
          <div key={k}>
            <dt>{t(`crate.${k}`)}</dt>
            <dd>{shown[k]}</dd>
          </div>
        ))}
        {step && (
          <div>
            <dt>{t('shelf.stepTitle')}</dt>
            <dd>{step}</dd>
          </div>
        )}
      </dl>
      {plan && (
        <>
          <h5>{t('plans.how')}</h5>
          <PlanWeeks path={plan} gear={data.gear} />
        </>
      )}
      {record.kind === 'journey' && record.missing && (
        <p>
          {t('crate.missing', { gear: gearText(record.missing, t, lang) })}{' '}
          <a href={meHash('gear')}>{t('gear.link')}</a>
        </p>
      )}
      {when && (
        <WhenDays
          profile={profile}
          days={when.days}
          has={when.has}
          on={on}
          onChange={setChosen}
          text={t('when.text', { name: when.exercise.name[lang] })}
          suggested={!chosen && when.suggested.length > 0}
        />
      )}
      {breaks && <BreakDays profile={profile} when={breaks} state={breakState} />}
      <RoutineSessions profile={profile} today={today} state={routine} />
      {notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {rests && pluggable(record) && <p>{t('mixer.ask.rest')}</p>}
      <div className="mixer-acts">
        {plug && (
          <button
            type="button"
            className="main"
            disabled={routine.busy}
            onClick={() =>
              onPlug(
                plug,
                when ? { exerciseId: when.exercise.id, on: [...on].sort() } : breakState.value,
                routine.activityTypeId && routine.days.length > 0
                  ? { activityTypeId: routine.activityTypeId, days: routine.days }
                  : undefined,
              )
            }
          >
            {t('mixer.plugIn')}
          </button>
        )}
        <button type="button" onClick={onBack}>
          {t('crate.putBack')}
        </button>
        <a className={plug ? undefined : 'main'} href={record.href}>
          {record.kind === 'meet' ? askLabel(record) : goal ? t('mixer.setUp') : t('crate.look', { name: shown.title })}
        </a>
      </div>
    </div>
  );
}
