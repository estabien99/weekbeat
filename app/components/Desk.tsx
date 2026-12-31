import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  focusRun,
  getHousehold,
  isPaused,
  weekTrack,
  type Instrument,
  type Lang,
  type Profile,
  type Track,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { aimTitle, leadingAim } from '../aim.ts';
import { cablePath, tiePath, type Box } from '../cables.ts';
import { crateOf, goalOffers, matesOf, recordText, stagePlaces, type CrateRecord } from '../crate.ts';
import { crateWhy, pickOfWeek } from '../crateWhy.ts';
import { whyText } from '../crateWhyText.ts';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { errorText } from '../errorText.ts';
import { localeOf } from '../format.ts';
import { loadJourneyData } from '../journeyData.ts';
import { cablesOf, mixerOf, type Pad } from '../mixer.ts';
import { padText } from '../mixerText.ts';
import { isPlain } from '../plain.ts';
import { useTrackBell } from '../pairs.ts';
import { plugIn, unplugOf, type Pluggable, type Practice } from '../plugIn.ts';
import { usePathWorld } from '../practiceData.ts';
import { meterOf, stageOf } from '../stage.ts';
import { mondayIso, useChallengeDays, useTrackData } from '../trackData.ts';
import { STEPS_PER_DAY } from '../trackSound.ts';
import { amountOf, ownSports, restSport, setAmount } from '../sport.ts';
import { plugSportOn } from '../sportDays.ts';
import { useDateText } from '../useDateText.ts';
import { localIso } from '../otherWeek.ts';
import { restingCheck } from '../resting.ts';
import { useTrackPlayer } from '../useTrackPlayer.ts';
import { stripNotes, weekSum, weekSumText } from '../weekSum.ts';
import { AimLine } from './AimLine.tsx';
import { BreakPlan } from './BreakPlan.tsx';
import { Crate } from './Crate.tsx';
import { Amount } from './SportRecord.tsx';
import { JourneyNow } from './JourneyNow.tsx';
import { StepSet } from './StepSet.tsx';
import { WeekChallenges } from './WeekChallenges.tsx';
import { WeekStrip } from './WeekStrip.tsx';
import { RecordCover } from './ui/RecordCover.tsx';
import { InstrumentIcon } from './ui/InstrumentIcon.tsx';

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
  const id = useId();
  /** The pad looked at last, a goal or something on the stage: its cables are lit. */
  const [lead, setLead] = useState(startWith);
  const [goalId, setGoalId] = useState(startWith);
  /** The pad in the display that covers the crate. */
  const [shownId, setShownId] = useState(startWith);
  /** The free place the crate shows records for. */
  const [place, setPlace] = useState<Instrument>();
  /** The record the person looks at in the crate. */
  const [asked, setAsked] = useState<CrateRecord>();
  const [pulled, setPulled] = useState(record === undefined);
  /** The goal the person looks at in the goal's display. */
  const [offer, setOffer] = useState<string>();
  const [plugged, setPlugged] = useState<Plugged | undefined>(startWith === undefined ? undefined : { pad: startWith });
  const [unplugged, setUnplugged] = useState<Unplugged>();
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
  const sum = weekSumText(t, weekSum(profile, monday, today, track.logs, track.planned));
  const heard = new Set(notes.filter((n) => n.day === beat).map((n) => n.instrument));
  const stage = stageOf(mixer, notes);
  const text = (p: Pad) => padText(p, { t, lang, dateText, profile, world, today });
  const title = (p: Pad) => text(p).title;
  const from = (p: Pad) => pads.filter((x) => wires.some(([a, b]) => a === x.id && b === p.id));
  const placeName = (p: Instrument) => t(`stage.places.${p}`);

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
  const lit = (p: Instrument) => stage.some((s) => s.place === p && s.pads.some((x) => on?.has(x.id)));
  const coming = drag?.item ?? asked;
  const maybe = coming ? stagePlaces(coming, { profile, today, world, ...data }) : [];

  const clear = () => {
    setOffer(undefined);
    setPlugged(undefined);
    setUnplugged(undefined);
    setAsked(undefined);
    setPlace(undefined);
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
  const toCrate = (at?: Instrument) => {
    clear();
    setPlace(at);
    setLead(undefined);
    setShownId(undefined);
  };
  const tapSpot = (at: Instrument) => {
    const own = stage.find((s) => s.place === at)!.pads;
    if (own.length > 0) show(own[0]!.id);
    else toCrate(at);
    look.current = own.length > 0 ? '.stage-display' : '.crate';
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
  const plug = (record: Pluggable, when?: Practice) =>
    save(async () => {
      const { pad, undo } = await plugIn(record, profile.id, today, when);
      land(pad);
      setPlugged({
        pad,
        undo,
        ...daysText(when?.on ?? []),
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
          next.current = { to: '.crate h3' };
        }}
      >
        {t(plain ? 'stage.toCratePlain' : 'stage.toCrate')}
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
            next.current = { to: '.crate h3' };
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

  const goalFrom = goal ? from(goal) : [];
  const ties = pads.filter((p) => p.kind === 'pair');
  /** The two places a pair joins; none where both halves play at the same one. */
  const tieOf = (p: Pad) => {
    const [a, b] = [...new Set(from(p).flatMap((x) => x.place ?? []))];
    return a && b ? [`${a}${p.kind === 'pair' && p.state.openedOn ? '=' : '~'}${b}`] : undefined;
  };
  const mates = shown ? matesOf(shown, pads, { profile, today, world, ...data }, learning) : [];
  const ask = (r: CrateRecord | undefined) => {
    clear();
    setPlace(place);
    setLead(undefined);
    setAsked(r);
    next.current = { to: r ? '.crate-asked [data-shown]' : '.crate h3' };
  };
  const learn = pads.find((p) => p.kind === 'learn');
  // Something to try in the first look, before the week and the stage (#288).
  const pick =
    shown || asked || place || unplugged || isPaused(profile, today)
      ? undefined
      : pickOfWeek({ profile, today, world, ...data });
  const pickHint = pick && whyText(crateWhy(pick, { profile, today, world }), t, lang);
  const covered = !!shown || (!!unplugged && !unplugged.goal);
  return (
    <div className="desk" ref={root}>
      <section className="mixer-lcd goal-display" aria-label={t('stage.goal')}>
        {unplugged?.goal ? (
          undone
        ) : !goal ? (
          <AimLine profile={profile} weekStart={monday} />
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

      {pick && (
        <button
          type="button"
          className="desk-pick"
          onClick={() => {
            clear();
            setAsked(pick);
            next.current = { to: '.crate-asked [data-shown]' };
          }}
        >
          <RecordCover record={pick} />
          <span>
            <span className="small">{t('crate.pick')}</span>
            <strong>{recordText(pick, t, lang).title}</strong>
            {pickHint && <span className="small">{pickHint}</span>}
          </span>
        </button>
      )}

      <WeekChallenges profile={profile} today={today} />

      <div className="stage-desk">
        <section className="stage-week" aria-labelledby={`${id}-week`}>
          <div className="stage-head">
            <h3 id={`${id}-week`}>{t('stage.week')}</h3>
            {!plain && notes.length > 0 && <Listen profile={profile} today={today} track={week} onBeat={setBeat} />}
            <a href="#/woche">{t('stage.openWeek')}</a>
          </div>
          {sum && <p className="week-sum">{sum}</p>}
          <WeekStrip
            weekStart={monday}
            today={today}
            notes={notes}
            plain={plain}
            isLit={(day, own) => own.some((n) => lit(n.instrument)) || day === beat}
          />
        </section>
        <Cables
          ends={stage.flatMap((s) => s.days.map((day) => `${day}>${s.place}`))}
          ties={ties.flatMap((p) => tieOf(p) ?? [])}
          lit={lit}
        />
        <section
          className={['stage', plain ? 'plain' : '', drag ? (drag.over ? 'target over' : 'target') : '']
            .filter(Boolean)
            .join(' ')}
          aria-label={t('stage.title')}
        >
          <ul>
            {stage.map((s) => {
              const own = s.pads.map(title);
              const here = maybe.includes(s.place);
              const state = here ? 'maybe' : own.length > 0 ? 'plays' : 'idle';
              return (
                <li key={s.place}>
                  <button
                    type="button"
                    data-place={s.place}
                    className={`stage-spot ${s.place} ${state}${lit(s.place) ? ' lit' : ''}${heard.has(s.place) ? ' beat' : ''}`}
                    aria-pressed={spot === s || place === s.place}
                    onClick={() => tapSpot(s.place)}
                  >
                    <InstrumentIcon place={s.place} plain={plain} />
                    <strong>{placeName(s.place)}</strong>
                    <span>
                      {here && coming
                        ? recordText(coming, t, lang).title
                        : own.length > 1
                          ? t('stage.more', { name: own[0], count: own.length - 1 })
                          : (own[0] ?? t('stage.free'))}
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
      </div>

      {covered && (
        <section className="mixer-lcd stage-display" aria-label={spot ? placeName(spot.place) : t('stage.title')}>
          {undone ||
            (shown && (
              <>
                {spot && <p className="stage-where">{placeName(spot.place)}</p>}
                {about(shown)}
                {ownSports(shown, profile)
                  .filter((a) => a.suggest !== 'never')
                  .map((a) => (
                    <Amount
                      key={a.id}
                      label={t('crate.sport.amountOf', { name: a.name[lang] })}
                      value={amountOf(profile, a.id)}
                      onChange={(amount) => void save(() => setAmount(profile, a.id, amount))}
                    />
                  ))}
                {shown.kind === 'rhythm' && shown.id === 'breaks' && !isPaused(profile, today) && (
                  <BreakPlan profile={profile} today={today} world={world} enrollment={shown.enrollment} />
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
                        ...(learn && spot?.place === learn.place ? [learn] : []),
                      ]}
                      title={title}
                      onPick={(p) => {
                        if (p.kind !== 'learn') return goOn(p.id);
                        toCrate(p.place);
                        next.current = { to: '.crate h3' };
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
      <div hidden={covered}>
        <Crate
          profile={profile}
          today={today}
          world={world}
          data={data}
          place={place}
          onPlace={setPlace}
          asked={asked}
          onAsk={ask}
          onPlug={(r, when) => void plug(r, when)}
          onSport={(activity, amount, days) =>
            void save(async () => {
              const { pad, undo } = await plugSportOn(activity, amount, profile, days);
              land(pad);
              setPlugged({ pad, undo, ...daysText(days.map((d) => d.on)) });
            })
          }
          onDrag={setDrag}
        />
      </div>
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

/** The cables from the stage up to the days it plays on, drawn where both really are: they grow with the text. */
function Cables({
  ends,
  ties,
  lit,
}: {
  ends: readonly string[];
  /** Two places that go together: `a~b`, or `a=b` once they opened something. */
  ties: readonly string[];
  lit: (place: Instrument) => boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [cables, setCables] = useState<{ place: Instrument; key: string; d: string }[]>([]);
  const [joins, setJoins] = useState<{ key: string; d: string }[]>([]);
  const key = ends.join(' ');
  const tied = ties.join(' ');
  useLayoutEffect(() => {
    const desk = svg.current?.parentElement;
    if (!desk) return undefined;
    const draw = () => {
      const at = desk.getBoundingClientRect();
      const boxes = (name: 'day' | 'place') =>
        new Map(
          [...desk.querySelectorAll<HTMLElement>(`[data-${name}]`)].map((e): [string, Box] => {
            const { left, right, top, bottom } = e.getBoundingClientRect();
            const box = { left: left - at.left, right: right - at.left, top: top - at.top, bottom: bottom - at.top };
            return [e.dataset[name]!, box];
          }),
        );
      const [days, places] = [boxes('day'), boxes('place')];
      setCables(
        key.split(' ').flatMap((k) => {
          const [a, b] = k.split('>') as [string, Instrument];
          const [from, to] = [days.get(a), places.get(b)];
          return from && to
            ? [{ place: b, key: k, d: cablePath(from, to, [...days.values(), ...places.values()]) }]
            : [];
        }),
      );
      setJoins(
        tied.split(' ').flatMap((k) => {
          const [a, b] = k.split(/[~=]/).map((p) => places.get(p));
          return a && b ? [{ key: k, d: tiePath(a, b, [...places.values()]) }] : [];
        }),
      );
    };
    const watch = new ResizeObserver(draw);
    watch.observe(desk);
    for (const e of desk.querySelectorAll('[data-day], [data-place]')) watch.observe(e);
    return () => watch.disconnect();
  }, [key, tied]);
  const sorted = [...cables].sort((a, b) => Number(lit(a.place)) - Number(lit(b.place)));
  return (
    <svg ref={svg} className="stage-cables" aria-hidden="true">
      {sorted.map((c) => (
        <path key={c.key} d={c.d} className={lit(c.place) ? 'lit' : undefined} />
      ))}
      {joins.map((j) => (
        <path key={j.key} d={j.d} className={j.key.includes('=') ? 'tie open' : 'tie'} />
      ))}
    </svg>
  );
}
