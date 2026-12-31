import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  focusRun,
  pathById,
  gameState,
  getHousehold,
  isPaused,
  weekTrack,
  type ActivityType,
  type Instrument,
  type Lang,
  type Profile,
  type Track,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { aimTitle, leadingAim } from '../aim.ts';
import { gapOf, unsureOf, weekBars, type WeekBar } from '../brings.ts';
import { crateOf, goalOffers, matesOf, recordText, type CrateRecord } from '../crate.ts';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { errorText } from '../errorText.ts';
import { guideOf, skippedSteps, skipStep } from '../guide.ts';
import { localeOf } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { cablesOf, mixerOf, type Pad } from '../mixer.ts';
import { padText } from '../mixerText.ts';
import { modeOf } from '../mode.ts';
import { isPlain } from '../plain.ts';
import { useTrackBell } from '../pairs.ts';
import { plugIn, unplugOf, type Pluggable, type Practice, type Sessions } from '../plugIn.ts';
import { usePathWorld } from '../practiceData.ts';
import { coverOfPad } from '../padCover.ts';
import { roleOf } from '../shelves.ts';
import { freshSports, meterOf, stageOf, type Role } from '../stage.ts';
import { mondayIso, useChallengeDays, useTrackData } from '../trackData.ts';
import { STEPS_PER_DAY } from '../trackSound.ts';
import { amountOf, ownSports, restSport, setAmount, type SportAmount } from '../sport.ts';
import { plugSportOn, type SportDay } from '../sportDays.ts';
import { useDateText } from '../useDateText.ts';
import { localIso } from '../otherWeek.ts';
import { restingCheck } from '../resting.ts';
import { useTrackPlayer } from '../useTrackPlayer.ts';
import { stopName, tourStop } from '../tour.ts';
import { stripNotes } from '../weekSum.ts';
import { AimLine } from './AimLine.tsx';
import { BreakPlan } from './BreakPlan.tsx';
import { AskedRecord, Crate } from './Crate.tsx';
import { GuideCard } from './GuideCard.tsx';
import { Amount } from './SportRecord.tsx';
import { JourneyNow } from './JourneyNow.tsx';
import { oneOfEach, recordName } from '../families.ts';
import { PlanWeeks } from './PlanWeeks.tsx';
import { RoutineWaits } from './RoutineWaits.tsx';
import { StepSet } from './StepSet.tsx';
import { useWeekChallenges } from '../useWeekChallenges.ts';
import { TourPicture } from './TourCard.tsx';
import { RecordCover } from './ui/RecordCover.tsx';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

/** The drawing of a place while nothing plays there. */
const ICON: Record<Role, Instrument> = {
  big: 'drums',
  small: 'percussion',
  goal: 'bass',
  challenge: 'synth',
  new: 'melody',
};
/** Covers side by side at one place; the name says how many more there are. */
const SPOT_COVERS = 2;

/** Something was just taken out, until the person goes on. */
interface Unplugged {
  text: string;
  undo: () => Promise<void>;
  /** The pad it had. */
  pad: string;
  goal: boolean;
}

/** Something was just plugged in, until the person goes on. */
interface Plugged {
  pad: string;
  /** The days it landed on, in words. */
  days?: string;
  undo?: () => Promise<void>;
}

/**
 * "Entdecken" (#282) reads from the bottom up: a record from the crate goes onto the stage, the stage plays in the
 * week, and the week leads to the goal. While the person looks at something, a display takes the place of the crate.
 */
export function Desk({
  profile,
  today,
  startWith,
  record,
}: {
  profile: Profile;
  today: string;
  /** A pad to go to: something was just plugged in elsewhere. */
  startWith?: string;
  /** A record of the crate to pull out (#288). */
  record?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  /** The pad looked at last, a goal or something on the stage: its cables are lit. */
  const [lead, setLead] = useState(startWith);
  const [goalId, setGoalId] = useState(startWith);
  /** The pad in the display that covers the crate. */
  const [shownId, setShownId] = useState(startWith);
  /** The bar of the week the person looks at. */
  const [barId, setBarId] = useState<string>();
  /** The record the person looks at in the crate. */
  const [asked, setAsked] = useState<CrateRecord>();
  /** It came from Weekbeat's suggestion, so it opens there. */
  const [askedHere, setAskedHere] = useState(false);
  const [pulled, setPulled] = useState(record === undefined);
  /** The goal the person looks at in the goal's display. */
  const [offer, setOffer] = useState<string>();
  const [plugged, setPlugged] = useState<Plugged | undefined>(startWith === undefined ? undefined : { pad: startWith });
  const [unplugged, setUnplugged] = useState<Unplugged>();
  /** Counts what changes nothing that React sees: ways down to a shelf and steps passed over. */
  const [, setGone] = useState(0);
  /** By hand Weekbeat suggests only when asked. */
  const [wanted, setWanted] = useState(false);
  /** The plain mode keeps the shelves closed until the person wants to look around. */
  const [browse, setBrowse] = useState(false);
  /** The record in the hand, on its way to the stage. */
  const [drag, setDrag] = useState<{ item: CrateRecord; over: boolean }>();
  /** The day that is heard right now. */
  const [beat, setBeat] = useState<number>();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(
    async () => ({ ...(await loadJourneyData(profile.id)), gear: (await getHousehold(db))?.gear }),
    [profile.id],
  );
  const monday = mondayIso(new Date(`${today}T12:00`));
  const track = useTrackData(profile, monday);
  const challenges = useWeekChallenges(profile, today);
  const root = useRef<HTMLDivElement>(null);
  // The button that was used is gone or its effect is out of view: go on there, once it is drawn.
  const first = startWith ?? record;
  const next = useRef(first === undefined ? undefined : { to: `[data-shown="${CSS.escape(first)}"]` });
  const look = useRef<string>(undefined);
  useEffect(() => {
    const target = next.current && root.current?.querySelector<HTMLElement>(next.current.to);
    if (target) {
      next.current = undefined;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
    const box = look.current && root.current?.querySelector<HTMLElement>(look.current);
    if (box) {
      look.current = undefined;
      box.scrollIntoView({ block: 'nearest' });
    }
  });
  if (!world || !data || !track) return null;
  if (!pulled) {
    setPulled(true);
    setAsked(
      Object.values(crateOf({ profile, today, world, ...data, now: localIso(new Date()) }))
        .flat()
        .find((r) => r.id === record),
    );
  }

  const plain = isPlain(profile);
  const mode = modeOf(profile);
  const learning = focusRun({ journeys, ...data, exercises: exerciseLibrary })?.journey;
  const mixer = mixerOf({ profile, today, world, runs: data.runs, sets: data.sets, gear: data.gear });
  const { pads, wires } = mixer;
  const rests = restingCheck(profile, today);
  const week = weekTrack({
    weekStart: monday,
    profileIds: [profile.id],
    logs: track.logs,
    planned: track.planned.filter((s) => !rests(s)),
    sets: track.sets,
    snacks: track.snacks,
    catalogue: activityCatalogue,
  });
  const notes = stripNotes(week, today);
  // The stage is the stop of the tour (#205): it grows with every level and never shrinks.
  const game = plain
    ? null
    : gameState({
        profile,
        logs: world.logs,
        planned: world.planned,
        catalogue: activityCatalogue,
        rules: knowledgeRules,
        today,
      });
  const heard = new Set(notes.filter((n) => n.day === beat).map((n): Role => (n.kind === 'session' ? 'big' : 'small')));
  const fresh = freshSports(world.logs, profile.id, today);
  const stage = stageOf(mixer, fresh).filter(
    (s) => !plain || s.pads.length > 0 || s.place === 'big' || s.place === 'goal',
  );
  const bars = isPaused(profile, today)
    ? []
    : weekBars(profile, monday, today, { logs: track.logs, sessions: track.planned });
  // Practice stands in no session, so its bar is known by name only.
  const bar: WeekBar | undefined =
    barId === 'skill' ? { id: barId, done: 0, planned: 0, full: false, by: [] } : bars.find((b) => b.id === barId);
  const stars = challenges?.week.challenges;
  const text = (p: Pad) => padText(p, { t, lang, dateText, profile, world, today });
  const title = (p: Pad) => text(p).title;
  const from = (p: Pad) => pads.filter((x) => wires.some(([a, b]) => a === x.id && b === p.id));
  const placeName = (p: Role) => t(`stage.roles.${p}`);

  const goals = pads.filter((p) => p.row === 'goals');
  // One goal in front (#320): the others show when somebody asks for them. What counts for it is no goal of its own.
  const front = leadingAim(profile);
  // A big day with kilometres to it leads by itself, with its lamps, unless another goal is in front.
  const big = !front || front.kind === 'open' || front.kind === 'day' ? goals.find((p) => p.kind === 'big') : undefined;
  const goal = goals.find((p) => p.id === goalId) ?? big;
  const beside = goals.filter((p) => p !== goal && p.id !== `collect:${front?.collectId}`);
  const shown = pads.find((p) => p.id === shownId && p.row !== 'goals' && p.kind !== 'learn');
  const spot = shown && stage.find((s) => s.pads.includes(shown));
  const on = lead === undefined ? undefined : cablesOf(wires, lead).on;
  const lit = (p: Role) => stage.some((s) => s.place === p && s.pads.some((x) => on?.has(x.id)));
  const coming = drag?.item ?? asked;
  const shelf =
    coming && (coming.kind === 'sport' ? (fresh(coming.activity.id) ? 'new' : 'big') : roleOf(coming, profile));
  // A plan plays among the big sessions.
  const maybe = shelf === 'plan' ? 'big' : shelf;

  const clear = () => {
    setOffer(undefined);
    setPlugged(undefined);
    setUnplugged(undefined);
    setAsked(undefined);
    setError('');
  };
  const showGoal = (padId: string) => {
    clear();
    setGoalId(padId);
    setLead(padId);
    setShownId(undefined);
    next.current = { to: '.goal-display [data-shown]' };
  };
  const show = (padId: string) => {
    clear();
    setLead(padId);
    setShownId(padId);
  };
  /** From within the display: the button that was used goes, so its new title takes over. */
  const goOn = (padId: string) => {
    show(padId);
    next.current = { to: '.stage-display [data-shown]' };
  };
  const toCrate = () => {
    clear();
    setLead(undefined);
    setShownId(undefined);
  };
  /** A free place leads to the shelf with what could play there. */
  const toShelf = (at: Role) => {
    toCrate();
    setBrowse(true);
    look.current = `[data-shelf="${at}"]`;
    next.current = { to: `[data-shelf="${at}"] h3` };
    // Nothing else may change, and then nothing is drawn again.
    setGone((n) => n + 1);
  };
  const tapSpot = (at: Role) => {
    const own = stage.find((s) => s.place === at)!.pads;
    if (own.length === 0 && guide?.place === at) {
      next.current = { to: '#guide-title' };
      return setGone((n) => n + 1);
    }
    if (own.length === 0) return toShelf(at);
    show(own[0]!.id);
    look.current = '.stage-display';
  };
  const save = async (fn: () => Promise<void>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const land = (padId: string) => {
    if (goals.some((g) => g.id === padId) || unplugged?.goal) showGoal(padId);
    else show(padId);
    next.current = { to: `[data-shown="${CSS.escape(padId)}"]` };
  };
  const daysText = (on: readonly string[]) => {
    const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
    const names = on.map((d) => day.format(new Date(`${d}T12:00`)));
    return names.length > 0 ? { days: new Intl.ListFormat(localeOf(lang)).format(names) } : {};
  };
  const plug = (record: Pluggable, when?: Practice, sessions?: Sessions) =>
    save(async () => {
      const { pad, undo } = await plugIn(record, profile.id, today, when, sessions);
      land(pad);
      setPlugged({
        pad,
        undo,
        ...daysText(when?.on ?? sessions?.days.map((d) => d.on) ?? []),
      });
    });
  const takeOut = (pad: Pad, go: NonNullable<ReturnType<typeof unplugOf>>) =>
    save(async () => {
      const { undo, freed, endedAim } = await go();
      const isGoal = pad.row === 'goals';
      clear();
      setUnplugged({
        text: [
          t(isGoal ? 'mixer.unpluggedGoal' : pad.kind === 'sport' ? 'crate.sport.off' : 'mixer.unplugged', {
            name: title(pad),
          }),
          freed ? t('mixer.freed') : '',
          endedAim ? t('mixer.endedAim') : '',
        ]
          .join(' ')
          .trim(),
        undo,
        pad: pad.id,
        goal: isGoal,
      });
      setLead(undefined);
      next.current = { to: '[data-undo]' };
    });

  const undone = unplugged && (
    <>
      <p role="status">{unplugged.text}</p>
      <div className="mixer-acts">
        <button
          type="button"
          className="main"
          data-undo
          onClick={() =>
            void save(async () => {
              await unplugged.undo();
              land(unplugged.pad);
            })
          }
        >
          {t('mixer.undo')}
        </button>
        {!unplugged.goal && backButton()}
      </div>
    </>
  );
  function backButton() {
    return (
      <button
        type="button"
        onClick={() => {
          toCrate();
          next.current = { to: '.stage-title' };
        }}
      >
        {t(plugged ? 'guide.on' : plain ? 'stage.toCratePlain' : 'stage.toCrate')}
      </button>
    );
  }
  const offButton = (pad: Pad) => {
    const rest = pad.kind === 'sport' ? restSport(pad, profile) : undefined;
    const go = rest ? async () => ({ undo: await rest() }) : unplugOf(pad, profile, today);
    return (
      go && (
        <button type="button" onClick={() => void takeOut(pad, go)}>
          {t('mixer.unplug')}
        </button>
      )
    );
  };
  /** Right after plugging in, taking it back also brings back what made room; later on it is taken out. */
  const backOut = (pad: Pad) => {
    const undo = plugged?.pad === pad.id ? plugged.undo : undefined;
    return undo ? (
      <button
        type="button"
        onClick={() =>
          void save(async () => {
            await undo();
            toCrate();
            next.current = { to: '.stage-title' };
          })
        }
      >
        {t('mixer.undo')}
      </button>
    ) : (
      offButton(pad)
    );
  };
  const about = (pad: Pad, more?: ReactNode, brief = false) => {
    const { about: line, sub } = text(pad);
    return (
      <>
        <h3 className="mixer-name" tabIndex={-1} data-shown={pad.id}>
          {title(pad)}
        </h3>
        <div role="status">
          {plugged?.pad === pad.id && (
            <p>{plugged.days ? t('when.planned', { days: plugged.days }) : t('mixer.plugged')}</p>
          )}
          {sub && <p>{sub}</p>}
          {more}
          {!brief && line && <p>{line}</p>}
        </div>
      </>
    );
  };
  const link = (pad: Pad) => {
    const { link: to } = text(pad);
    return to && <a href={to.href}>{to.label}</a>;
  };

  const onPlug = (r: Pluggable, when?: Practice, sessions?: Sessions) => void plug(r, when, sessions);
  const onSport = (activity: ActivityType, amount: SportAmount, days: readonly SportDay[]) =>
    void save(async () => {
      const { pad, undo } = await plugSportOn(activity, amount, profile, days);
      land(pad);
      setPlugged({ pad, undo, ...daysText(days.map((d) => d.on)) });
    });
  const goalFrom = goal ? from(goal) : [];
  const ties = pads.filter((p) => p.kind === 'pair');
  const mates = shown ? matesOf(shown, pads, { profile, today, world, ...data }, learning) : [];
  const ask = (r: CrateRecord | undefined, here = false) => {
    clear();
    setLead(undefined);
    setAsked(r);
    setAskedHere(here);
    next.current = {
      to: r
        ? '.crate-asked [data-shown]'
        : askedHere
          ? '#guide-title'
          : asked
            ? `[data-shelf="${roleOf(asked, profile)}"] h3`
            : '.stage-title',
    };
  };
  const learn = pads.find((p) => p.kind === 'learn');
  // The one next step (#358), unless the person is looking at something.
  const input = { profile, today, world, ...data };
  const lack = gapOf(bars);
  const found =
    shown || asked || unplugged
      ? undefined
      : guideOf(input, stage, bars, {
          skipped: skippedSteps(profile.id),
          unsure: !!lack && !!unsureOf(lack, track.planned, track.logs, profile, monday, today),
        });
  const guide = mode === 'hand' && !wanted ? undefined : found;
  const open = !plain || browse || (!!asked && !askedHere) || record !== undefined;
  const covered = !!shown || (!!unplugged && !unplugged.goal);
  return (
    <div className="desk" ref={root}>
      <section className="mixer-lcd goal-display" aria-label={t('stage.goal')}>
        {unplugged?.goal ? (
          undone
        ) : !goal ? (
          <AimLine profile={profile} weekStart={monday} onBar={setBarId} />
        ) : goal.kind === 'aim' ? (
          <Aim
            offers={goalOffers(profile, today)}
            picked={offer}
            onPick={(r) => {
              setOffer(r);
              next.current = { to: '.goal-display .mixer-acts :is(button, a)' };
            }}
          />
        ) : (
          <>
            {/* Short until the person asks for it: the page is about what leads there. */}
            {about(goal, <Meter pad={goal} lang={lang} />, lead !== goal.id)}
            {lead === goal.id && goalFrom.length > 0 && (
              <p>{t('mixer.from', { names: goalFrom.map(title).join(', ') })}</p>
            )}
            <div className="mixer-acts">
              {link(goal)}
              {offButton(goal)}
            </div>
            {goal === big && <AimLine profile={profile} weekStart={monday} onBar={setBarId} only="bars" />}
          </>
        )}
        {!unplugged?.goal && (
          <Others label={t('stage.other')} pads={beside} title={title} onPick={(g) => showGoal(g.id)}>
            {goal && !big && (
              <button
                type="button"
                onClick={() => {
                  clear();
                  setGoalId(undefined);
                  setLead(undefined);
                  next.current = { to: '.goal-display a' };
                }}
              >
                {front && front.kind !== 'open' ? aimTitle(front, profile, t, lang) : t('aim.yours')}
              </button>
            )}
          </Others>
        )}
        {error && !covered && <p role="alert">{error}</p>}
      </section>

      <div className="stage-desk">
        <div className="stage-head">
          <h3 className="stage-title" tabIndex={-1}>
            {game ? t('stage.at', { name: stopName(t, game.level) }) : t('stage.title')}
          </h3>
          {!plain && notes.length > 0 && <Listen profile={profile} today={today} track={week} onBeat={setBeat} />}
        </div>
        <section
          className={['stage', plain ? 'plain' : '', drag ? (drag.over ? 'target over' : 'target') : '']
            .filter(Boolean)
            .join(' ')}
          aria-label={t('stage.title')}
        >
          {game && <TourPicture {...tourStop(game.level)} />}
          <ul>
            {stage.map((s) => {
              const own = s.pads.map(title);
              const here = maybe === s.place;
              const lamps = s.place === 'challenge' ? stars : undefined;
              const isNext = guide?.place === s.place;
              const extra = s.place === 'challenge' || s.place === 'new';
              const state = here ? 'maybe' : own.length > 0 || lamps ? 'plays' : 'idle';
              return (
                <li key={s.place}>
                  <button
                    type="button"
                    data-place={s.place}
                    className={`stage-spot ${s.place} ${state}${lit(s.place) ? ' lit' : ''}${heard.has(s.place) ? ' beat' : ''}${isNext ? ' next' : ''}`}
                    aria-pressed={spot === s}
                    onClick={() => tapSpot(s.place)}
                  >
                    {s.pads.length > 0 ? (
                      <span className="spot-covers">
                        {s.pads.slice(0, SPOT_COVERS).map((p) => (
                          <RecordCover key={p.id} record={coverOfPad(p)} />
                        ))}
                      </span>
                    ) : (
                      <InstrumentIcon place={ICON[s.place]} plain={plain} />
                    )}
                    {own.length > 0 && (
                      <svg className="check" viewBox="0 0 16 16" aria-hidden="true">
                        <circle cx="8" cy="8" r="8" />
                        <path d="M4 8.5l2.8 2.8L12 5.5" />
                      </svg>
                    )}
                    <strong>{placeName(s.place)}</strong>
                    <span>
                      {here && coming
                        ? recordText(coming, t, lang).title
                        : own.length > 1
                          ? t('stage.more', { name: own[0], count: own.length - 1 })
                          : (own[0] ??
                            (lamps
                              ? t('stage.lamps', { done: lamps.filter((c) => c.on).length, target: lamps.length })
                              : t(isNext ? 'stage.next' : extra ? 'stage.extra' : 'stage.free')))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {ties.length > 0 && (
            <div role="group" aria-label={t('stage.pairs')} className="stage-ties">
              {ties.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={p.kind === 'pair' && p.state.openedOn ? 'open' : undefined}
                  aria-pressed={shown === p}
                  onClick={() => {
                    show(p.id);
                    look.current = '.stage-display';
                  }}
                >
                  <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                    <path d="M4 8Q11 -2 18 8" />
                    <circle cx="4" cy="8" r="3" />
                    <circle cx="18" cy="8" r="3" />
                  </svg>
                  {title(p)}
                </button>
              ))}
            </div>
          )}
        </section>
        {/* One next thing at a time. */}
        {game && (!guide || guide.kind === 'stands') && (
          <p className="stage-next small">
            {t('tour.next', { next: stopName(t, game.level + 1), left: game.nextLevelXp - game.xp })}
          </p>
        )}
      </div>

      {guide && (
        <GuideCard
          guide={guide}
          input={input}
          onAsk={(r) => ask(r, true)}
          onSkip={() => {
            skipStep(profile.id, guide.kind);
            next.current = { to: '#guide-title' };
            setGone((n) => n + 1);
          }}
        />
      )}
      {asked && askedHere && !covered && (
        <AskedRecord
          record={asked}
          {...{ profile, today, world, data, bars, onPlug, onSport }}
          onBack={() => ask(undefined)}
        />
      )}
      {mode === 'hand' && found && !wanted && (
        <button
          type="button"
          className="ghost guide-ask"
          onClick={() => {
            setWanted(true);
            next.current = { to: '#guide-title' };
          }}
        >
          {t('guide.ask')}
        </button>
      )}

      {covered && (
        <section className="mixer-lcd stage-display" aria-label={spot ? placeName(spot.place) : t('stage.title')}>
          {undone ||
            (shown && (
              <>
                {spot && <p className="stage-where">{placeName(spot.place)}</p>}
                {about(shown)}
                {oneOfEach(ownSports(shown, profile).filter((a) => a.suggest !== 'never')).map((a) => (
                  <Amount
                    key={a.id}
                    label={t('crate.sport.amountOf', { name: recordName(a)[lang] })}
                    value={amountOf(profile, a.id)}
                    onChange={(amount) => void save(() => setAmount(profile, a.id, amount))}
                  />
                ))}
                {shown.kind === 'rhythm' && shown.weeks && (
                  <PlanWeeks
                    path={pathById(shown.enrollment.pathId)!}
                    now={shown.weeks.n ?? shown.weeks.of + 1}
                    gear={data.gear}
                  />
                )}
                {shown.kind === 'rhythm' && shown.id === 'breaks' && !isPaused(profile, today) && (
                  <BreakPlan profile={profile} today={today} world={world} enrollment={shown.enrollment} />
                )}
                {shown.kind === 'rhythm' && shown.id !== 'breaks' && !isPaused(profile, today) && (
                  <RoutineWaits onStage kind={shown.id === 'plan' ? 'plan' : 'long'} profile={profile} today={today} />
                )}
                {shown.kind === 'skill' ? (
                  <StepSet profile={profile} today={today}>
                    {backOut(shown)}
                  </StepSet>
                ) : (
                  <div className="mixer-acts">
                    {link(shown)}
                    {backOut(shown)}
                  </div>
                )}
                {shown.row === 'opens' ? (
                  <Others label={t('stage.needs')} pads={from(shown)} title={title} onPick={(p) => goOn(p.id)} />
                ) : (
                  <>
                    <Others
                      label={t('stage.opens')}
                      pads={pads.filter(
                        (p) => p.row === 'opens' && wires.some(([a, b]) => a === shown.id && b === p.id),
                      )}
                      title={title}
                      onPick={(p) => goOn(p.id)}
                    />
                    <Others
                      label={t('stage.alsoHere')}
                      pads={[
                        ...(spot?.pads.filter((p) => p !== shown) ?? []),
                        ...(learn && spot?.place === 'small' ? [learn] : []),
                      ]}
                      title={title}
                      onPick={(p) => {
                        if (p.kind !== 'learn') return goOn(p.id);
                        toShelf('goal');
                      }}
                    />
                  </>
                )}
                {mates.length > 0 && (
                  <div role="group" aria-label={t('stage.mates')} className="mixer-others">
                    <span aria-hidden="true">{t('stage.mates')}</span>
                    {mates.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setShownId(undefined);
                          ask(r);
                        }}
                      >
                        {recordText(r, t, lang).title}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mixer-acts">{backButton()}</div>
              </>
            ))}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      {shown?.kind === 'skill' && !unplugged && <JourneyNow profile={profile} today={today} />}
      {!open && !covered && (
        <button
          type="button"
          className="ghost guide-ask"
          onClick={() => {
            setBrowse(true);
            next.current = { to: '.shelf h3' };
          }}
        >
          {t('guide.browse')}
        </button>
      )}
      {open && (
        <div hidden={covered}>
          <Crate
            profile={profile}
            today={today}
            world={world}
            data={data}
            bars={bars}
            bar={bar}
            asked={askedHere ? undefined : asked}
            onAsk={ask}
            onPlug={onPlug}
            onSport={onSport}
            onDrag={setDrag}
            tip={guide?.records[0]?.id}
            learning={learning?.name[lang]}
          />
        </div>
      )}
    </div>
  );
}

/** Plays the week on the stage, planned sessions softly; only after a tap. */
function Listen({
  profile,
  today,
  track,
  onBeat,
}: {
  profile: Profile;
  today: string;
  track: Track;
  onBeat: (day: number | undefined) => void;
}) {
  const { t } = useTranslation();
  const { playing, play, stop, update } = useTrackPlayer();
  const fanfare = useChallengeDays(profile, today).length;
  const bell = useTrackBell(profile, today);
  const options = { withPlanned: true, profileId: profile.id, fanfare, bell };
  useEffect(() => update(track, options));
  useEffect(() => {
    if (!playing) onBeat(undefined);
    return () => onBeat(undefined);
  }, [playing, onBeat]);
  return (
    <button
      type="button"
      className="stage-listen"
      onClick={() => (playing ? stop() : play(track, options, (step) => onBeat(Math.floor(step / STEPS_PER_DAY))))}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d={playing ? 'M4 3h4v12H4zM10 3h4v12h-4z' : 'M4 2l11 7-11 7z'} fill="currentColor" />
      </svg>
      {t(playing ? 'stage.stop' : 'stage.listen')}
    </button>
  );
}

/** Other pads to go on to, by name; nothing without any. */
function Others({
  label,
  pads,
  title,
  onPick,
  children,
}: {
  label: string;
  pads: readonly Pad[];
  title: (pad: Pad) => string;
  onPick: (pad: Pad) => void;
  /** In front of the pads. */
  children?: ReactNode;
}) {
  if (pads.length === 0 && !children) return null;
  return (
    <div role="group" aria-label={label} className="mixer-others">
      <span aria-hidden="true">{label}</span>
      {children}
      {pads.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p)}>
          {title(p)}
        </button>
      ))}
    </div>
  );
}

/** How far a goal is: a lamp for each session, a bar for more, or the next steps of the way to a big day. */
function Meter({ pad, lang }: { pad: Pad; lang: Lang }) {
  const { t } = useTranslation();
  if (pad.kind === 'big') {
    const steps = pad.way.slice(0, 3);
    return (
      steps.length > 0 && (
        <ul className="lamps">
          {steps.map((w, i) => (
            <li key={w.week} className={i === 0 ? 'on' : undefined}>
              {t(i === 0 ? 'stage.bigNow' : 'stage.bigThen', { km: kmText(w.km, lang) })}
            </li>
          ))}
        </ul>
      )
    );
  }
  // The line above says the same in words.
  const meter = meterOf(pad);
  if (meter?.kind === 'lamps')
    return (
      <div className="lamps" aria-hidden="true">
        {Array.from({ length: meter.of }, (_, i) => (
          <span key={i} className={i < meter.on ? 'on' : undefined} />
        ))}
      </div>
    );
  return (
    meter && (
      <div className="lamp-bar" aria-hidden="true">
        <span style={{ width: `${(meter.done / meter.of) * 100}%` }} />
      </div>
    )
  );
}

/** Which goal to add: the ones there is room for, then what the chosen one asks and opens. */
function Aim({
  offers,
  picked,
  onPick,
}: {
  offers: readonly CrateRecord[];
  picked?: string;
  onPick: (id: string | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const record = offers.find((r) => r.id === picked);
  const shown = record && recordText(record, t, lang);
  return (
    <>
      <h3 className="mixer-name" tabIndex={-1} data-shown="aim">
        {shown ? shown.title : t('mixer.ask.aim')}
      </h3>
      <div role="status">
        {shown ? (
          <>
            <p>
              {t('crate.does')}: {shown.does}
            </p>
            <p>
              {t('crate.opens')}: {shown.opens}
            </p>
          </>
        ) : (
          <p>{t('mixer.ask.aimText')}</p>
        )}
      </div>
      <div className="mixer-acts">
        {record ? (
          <>
            <a className="main" href={record.href}>
              {t('mixer.setUp')}
            </a>
            <button type="button" onClick={() => onPick(undefined)}>
              {t('mixer.others')}
            </button>
          </>
        ) : (
          offers.map((r) => (
            <button key={r.id} type="button" onClick={() => onPick(r.id)}>
              {recordText(r, t, lang).title}
            </button>
          ))
        )}
      </div>
    </>
  );
}
