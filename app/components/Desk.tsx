import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  focusRun,
  pathById,
  getHousehold,
  isPaused,
  type ActivityType,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { aimTitle, leadingAim } from '../aim.ts';
import { gapOf, unsureOf, weekBars } from '../brings.ts';
import {
  INSTRUMENT_OF,
  isPlaying,
  placeFor,
  placesOf,
  playsAt,
  roomOf,
  ruleFor,
  type Place,
  type PlaceId,
} from '../concert.ts';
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
import { plugIn, unplugOf, type Pluggable, type Practice, type Sessions } from '../plugIn.ts';
import { usePathWorld } from '../practiceData.ts';
import { onStageNow } from '../setList.ts';
import { shortName } from '../shortName.ts';
import { roleOf } from '../shelves.ts';
import { freshSports, meterOf, stageOf, type Role } from '../stage.ts';
import { STAGE_STEPS, hits, stageAt } from '../stageSound.ts';
import { mondayIso, useTrackData } from '../trackData.ts';
import { amountOf, ownSports, restSport, setAmount, type SportAmount } from '../sport.ts';
import { plugSportOn, type SportDay } from '../sportDays.ts';
import { useDateText } from '../useDateText.ts';
import { localIso } from '../otherWeek.ts';
import { sessionName } from '../sessionName.ts';
import { useLoop } from '../useLoop.ts';
import { BreakPlan } from './BreakPlan.tsx';
import { AskedRecord, Crate } from './Crate.tsx';
import { GuideCard } from './GuideCard.tsx';
import { Amount } from './SportRecord.tsx';
import { JourneyNow } from './JourneyNow.tsx';
import { oneOfEach, recordName } from '../families.ts';
import { PlanWeeks } from './PlanWeeks.tsx';
import { RoutineWaits } from './RoutineWaits.tsx';
import { StepSet } from './StepSet.tsx';
import { HowItWorks, StageLights, StageRoom } from './StageRoom.tsx';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

/** In the plain drawings the runner stands for sport and the dumbbell for strength. */
const PLAIN_ICON: Partial<Record<PlaceId, 'bass' | 'drums'>> = { sport: 'bass', endurance: 'bass', strength: 'drums' };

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
 * "Entdecken" (#282, #384): the goal is the concert and stands on the stage, the instruments below it are what it
 * needs, and a record from the crate makes one play. A tap on an instrument says why it is there and leaves only its
 * records in the crate; while the person looks at something that plays, a display takes the place of the crate.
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
  /** The instrument the person looks at: only its records stand in the crate. */
  const [placeId, setPlaceId] = useState<PlaceId>();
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
  /** The step that is heard right now. */
  const [beat, setBeat] = useState<number>();
  const loop = useLoop();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(
    async () => ({ ...(await loadJourneyData(profile.id)), gear: (await getHousehold(db))?.gear }),
    [profile.id],
  );
  const monday = mondayIso(new Date(`${today}T12:00`));
  const track = useTrackData(profile, monday);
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
  const fresh = freshSports(world.logs, profile.id, today);
  const spots = stageOf(mixer, fresh);
  const bars = isPaused(profile, today)
    ? []
    : weekBars(profile, monday, today, { logs: track.logs, sessions: track.planned });
  const all = placesOf(profile, spots, bars);
  // The plain mode has no free places for what nobody asked for.
  const places = plain ? all.filter((p) => p.forGoal || isPlaying(p)) : all;
  const text = (p: Pad) => padText(p, { t, lang, dateText, profile, world, today });
  const title = (p: Pad) => text(p).title;
  const from = (p: Pad) => pads.filter((x) => wires.some(([a, b]) => a === x.id && b === p.id));
  const sportName = (id: string) => shortName(activityCatalogue.find((a) => a.id === id)!.name[lang]);
  const placeName = (p: Place) => (p.activityTypeId ? sportName(p.activityTypeId) : t(`stage.place.${p.id}`));

  const goals = pads.filter((p) => p.row === 'goals');
  // One goal in front (#320): the others show when somebody asks for them. What counts for it is no goal of its own.
  const front = leadingAim(profile);
  const big = !front || front.kind === 'open' || front.kind === 'day' ? goals.find((p) => p.kind === 'big') : undefined;
  const hasGoal = !!front && front.kind !== 'open';
  const goalText = hasGoal ? aimTitle(front, profile, t, lang) : t('aim.open');
  const goal = goals.find((p) => p.id === goalId);
  const beside = goals.filter((p) => p !== goal && p !== big && p.id !== `collect:${front?.collectId}`);
  const shown = pads.find((p) => p.id === shownId && p.row !== 'goals' && p.kind !== 'learn');
  const spot = shown && places.find((s) => s.pads.includes(shown));
  const place = shown ? undefined : places.find((p) => p.id === placeId);
  const on = lead === undefined ? undefined : cablesOf(wires, lead).on;
  const lit = (p: Place) => p.pads.some((x) => on?.has(x.id));
  const coming = drag?.item ?? asked;
  const maybe = coming && placeFor(coming, places, profile);

  // The sound: every place somebody plays at has its part, and every room that is reached adds a voice.
  const facts = { ...data, logs: world.logs.filter((l) => l.profileId === profile.id) };
  const songs = front?.songs?.length ? onStageNow(front, profile, today, monday, facts).states : [];
  const room = roomOf(songs).n;
  const band = places.filter(isPlaying);
  const toggle = (name: string, who: readonly Place[], rooms = room - 1) => {
    if (loop.playing === name) return loop.stop();
    const parts = who.map((p) => INSTRUMENT_OF[p.id]);
    loop.start(name, STAGE_STEPS, (step) => stageAt(parts, rooms, step), setBeat);
  };
  const heard = (p: Place) =>
    loop.playing !== undefined &&
    beat !== undefined &&
    (isPlaying(p) || p === maybe) &&
    (!loop.playing.startsWith('only:') || loop.playing === `only:${p.id}`) &&
    hits(INSTRUMENT_OF[p.id], beat);
  const listen = (name: string, label: string, who: readonly Place[], rooms?: number) =>
    !plain &&
    who.length > 0 && (
      <button type="button" className="stage-listen" onClick={() => toggle(name, who, rooms)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d={loop.playing === name ? 'M4 3h4v12H4zM10 3h4v12h-4z' : 'M4 2l11 7-11 7z'} fill="currentColor" />
        </svg>
        {loop.playing === name ? t('stage.stop') : label}
      </button>
    );
  /** A record that is pulled out can be heard with the others before it is put on. */
  const hearWith =
    asked && maybe && !isPlaying(maybe) && listen(`with:${asked.id}`, t('stage.hearWith'), [...band, maybe]);

  const clear = () => {
    setOffer(undefined);
    setPlugged(undefined);
    setUnplugged(undefined);
    setAsked(undefined);
    setPlaceId(undefined);
    setError('');
    loop.stop();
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
  const toShelf = (at: Role) => {
    toCrate();
    setBrowse(true);
    look.current = `[data-shelf="${at}"]`;
    next.current = { to: `[data-shelf="${at}"] h3` };
    // Nothing else may change, and then nothing is drawn again.
    setGone((n) => n + 1);
  };
  const toPlace = (id: PlaceId) => {
    const again = place?.id === id;
    toCrate();
    if (again) return;
    setPlaceId(id);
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
            <p>
              {spot && !plain ? t('stage.joins', { name: placeName(spot) }) : t('mixer.plugged')}{' '}
              {plugged.days ? t('stage.onDays', { days: plugged.days }) : ''}
            </p>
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
    const at = here ? undefined : place;
    clear();
    setPlaceId(at?.id);
    setLead(undefined);
    setAsked(r);
    setAskedHere(here);
    next.current = {
      to: r
        ? '.crate-asked [data-shown]'
        : askedHere
          ? '#guide-title'
          : asked
            ? `[data-shelf="${at ? 'only' : roleOf(asked, profile)}"] h3`
            : '.stage-title',
    };
  };
  const learn = pads.find((p) => p.kind === 'learn');
  // The one next step (#358), unless the person is looking at something.
  const input = { profile, today, world, ...data };
  const lack = gapOf(bars);
  const found =
    shown || asked || unplugged || place
      ? undefined
      : guideOf(input, spots, bars, {
          skipped: skippedSteps(profile.id),
          unsure: !!lack && !!unsureOf(lack, track.planned, track.logs, profile, monday, today),
        });
  const guide = mode === 'hand' && !wanted ? undefined : found;
  const guidePlace =
    guide?.kind === 'gap' ? guide.bar?.id : guide?.kind === 'skill' || guide?.kind === 'short' ? guide.kind : undefined;
  const open = !plain || browse || !!place || (!!asked && !askedHere) || record !== undefined;
  const covered = !!shown || (!!unplugged && !unplugged.goal);
  const spotOf = (p: Place) => {
    const own = isPlaying(p)
      ? [
          ...p.pads.map(title),
          ...(p.pads.length > 0
            ? []
            : new Set(
                p.by.map((e) => (e.session ? shortName(sessionName(e.session, lang)) : sportName(e.activityTypeId))),
              )),
        ]
      : [];
    const here = maybe === p;
    const state = here ? 'maybe' : own.length > 0 ? 'plays' : 'idle';
    return (
      <li key={p.id}>
        <button
          type="button"
          data-place={p.id}
          className={[
            'stage-spot',
            p.id,
            state,
            lit(p) ? 'lit' : '',
            heard(p) ? 'beat' : '',
            guidePlace === p.id ? 'next' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-pressed={place === p || spot === p}
          onClick={() => toPlace(p.id)}
        >
          <InstrumentIcon place={(plain && PLAIN_ICON[p.id]) || INSTRUMENT_OF[p.id]} plain={plain} />
          <strong>{placeName(p)}</strong>
          <span>
            {here && coming
              ? recordText(coming, t, lang).title
              : own.length > 1
                ? t('stage.more', { name: own[0], count: own.length - 1 })
                : ((own[0] === placeName(p) ? t('stage.plays') : own[0]) ??
                  t(p.forGoal ? (plain ? 'stage.missing' : 'stage.quiet') : 'stage.free'))}
          </span>
        </button>
      </li>
    );
  };
  return (
    <div className="desk" ref={root}>
      <div className="stage-desk">
        <div className="stage-head">
          <h3 className="stage-title" tabIndex={-1}>
            {t(plain ? 'stage.titlePlain' : 'stage.title')}
          </h3>
          <HowItWorks plain={plain} />
        </div>
        <section
          className={['stage', plain ? 'plain' : '', drag ? (drag.over ? 'target over' : 'target') : '']
            .filter(Boolean)
            .join(' ')}
          aria-label={t(plain ? 'stage.titlePlain' : 'stage.title')}
        >
          <p className="stage-sign">
            <span>{t(plain ? 'stage.goal' : 'stage.sign')}</span>
            <strong>{goalText}</strong>
          </p>
          {!plain && <StageLights count={songs.length} on={room} />}
          {[true, false].map((forGoal) => {
            const own = places.filter((p) => p.forGoal === forGoal);
            // Without a goal the week itself is what it is for.
            const label = t(!forGoal ? 'stage.onTop' : hasGoal ? 'stage.forGoal' : 'stage.forWeek');
            return (
              own.length > 0 && (
                <div key={String(forGoal)} role="group" aria-label={label}>
                  <p className="stage-group" aria-hidden="true">
                    {label}
                  </p>
                  <ul>{own.map(spotOf)}</ul>
                </div>
              )
            );
          })}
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
        <StageRoom aim={front} title={goalText} {...{ profile, today, weekStart: monday, facts }} />
        {listen('all', t('stage.listen'), band)}
      </div>

      {guide && (
        <GuideCard
          guide={guide}
          input={input}
          quiet={!plain && !places.some((p) => p.id === guidePlace && isPlaying(p))}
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
          hear={hearWith}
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
        <section className="mixer-lcd stage-display" aria-label={spot ? placeName(spot) : t('stage.title')}>
          {undone ||
            (shown && (
              <>
                {spot && <p className="stage-where">{placeName(spot)}</p>}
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
                        ...(learn && spot?.id === 'short' ? [learn] : []),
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
                <div className="mixer-acts">
                  {plugged?.pad === shown.id && (
                    <a className="main" href="#/woche">
                      {t('stage.toWeek')}
                    </a>
                  )}
                  {backButton()}
                </div>
              </>
            ))}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      {place && !covered && (
        <PlaceInfo
          place={place}
          name={placeName(place)}
          profile={profile}
          onPick={goOn}
          title={title}
          listen={isPlaying(place) && listen(`only:${place.id}`, t('stage.hearOnly'), [place], 0)}
        />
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
            only={place && { name: placeName(place), id: place.id, has: (x) => playsAt(x, place, places, profile) }}
            onAll={() => {
              toCrate();
              next.current = { to: '.stage-title' };
            }}
            placeOf={(x) => placeFor(x, places, profile)}
            hear={hearWith}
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
      {(goal || beside.length > 0 || unplugged?.goal) && (
        <section className="mixer-lcd goal-display" aria-label={t('stage.other')}>
          {unplugged?.goal ? (
            undone
          ) : !goal ? null : goal.kind === 'aim' ? (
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
              {about(goal, <Meter pad={goal} lang={lang} />, lead !== goal.id)}
              {lead === goal.id && goalFrom.length > 0 && (
                <p>{t('mixer.from', { names: goalFrom.map(title).join(', ') })}</p>
              )}
              <div className="mixer-acts">
                {link(goal)}
                {offButton(goal)}
              </div>
            </>
          )}
          {!unplugged?.goal && (
            <Others label={t('stage.other')} pads={beside} title={title} onPick={(g) => showGoal(g.id)} />
          )}
          {error && !covered && <p role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}

/** Why an instrument belongs to the goal, with its source, and what plays there. */
function PlaceInfo({
  place,
  name,
  profile,
  title,
  onPick,
  listen,
}: {
  place: Place;
  name: string;
  profile: Profile;
  title: (pad: Pad) => string;
  onPick: (padId: string) => void;
  listen: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const rule = ruleFor(place, profile);
  const goal = leadingAim(profile);
  const own = place.id === 'skill' && goal?.kind === 'skill';
  const why =
    place.id === 'sport' ? (place.activityTypeId ? 'sport' : 'own') : own ? 'skillGoal' : rule ? undefined : place.id;
  return (
    <section className="mixer-lcd stage-display" aria-labelledby="place-title">
      <h3 id="place-title" className="mixer-name" tabIndex={-1}>
        {place.forGoal && goal && goal.kind !== 'open' ? t('stage.why.title', { name }) : name}
      </h3>
      {why && <p>{t(`stage.why.${why}`)}</p>}
      {rule && (
        <p>
          {rule.summary[lang]}{' '}
          <a href={rule.source.url} target="_blank" rel="noopener noreferrer">
            {t('journey.challenge.source')}
          </a>
        </p>
      )}
      {place.bar?.target !== undefined && <p>{t('aim.bar.asks', { count: place.bar.target })}</p>}
      <Others label={t('stage.playsHere')} pads={place.pads} title={title} onPick={(p) => onPick(p.id)} />
      {listen && <div className="mixer-acts">{listen}</div>}
    </section>
  );
}

/** Other pads to go on to, by name; nothing without any. */
function Others({
  label,
  pads,
  title,
  onPick,
}: {
  label: string;
  pads: readonly Pad[];
  title: (pad: Pad) => string;
  onPick: (pad: Pad) => void;
}) {
  if (pads.length === 0) return null;
  return (
    <div role="group" aria-label={label} className="mixer-others">
      <span aria-hidden="true">{label}</span>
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
