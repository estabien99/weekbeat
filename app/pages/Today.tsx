import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyReplan,
  completeSession,
  dropBooked,
  correctable,
  distanceOf,
  gameEnabled,
  getAvailability,
  healthHold,
  restsOpenly,
  mergedSessions,
  otherDays,
  replan,
  sessionOfPlanned,
  setSessionStatus,
  toIsoDate,
  weekOf,
  type Lang,
  type PlannedSession,
  type Profile,
  type ReplanOffer,
} from '../../core/index.ts';
import { GARMIN_SOURCE, garminAttribution } from '../../connectors/intervals-icu/intervalsIcu.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { useFreshWeather, useStorms } from '../storms.ts';
import { RestBanner } from '../components/RestBanner.tsx';
import { besides } from '../aim.ts';
import { useAimLogs } from '../useAimLogs.ts';
import { AimLine } from '../components/AimLine.tsx';
import { NextUp } from '../components/NextUp.tsx';
import { RecordCover } from '../components/ui/RecordCover.tsx';
import { SongFor } from '../components/SongFor.tsx';
import { forLine } from '../forLine.ts';
import { Brings } from '../components/ui/Brings.tsx';
import { bringsOf, helpsGoal, weekBars } from '../brings.ts';
import { BigGoalLine } from '../components/BigGoalLine.tsx';
import { NewsCard } from '../components/NewsCard.tsx';
import { hasDistance, kmText } from '../distance.ts';
import { AskKm } from '../components/AskKm.tsx';
import { RecordedCard } from '../components/RecordedCard.tsx';
import { UnsortedCard } from '../components/UnsortedCard.tsx';
import { WeekCard } from '../components/WeekCard.tsx';
import { timeText } from '../plannedTime.ts';
import { answerKey, answerKeys, readAnswers, recordedQuestion, rememberNo } from '../recordedQuestion.ts';
import { restingCheck } from '../resting.ts';
import { BookingDeadlines } from '../components/BookingDeadlines.tsx';
import { GoogleCalendarNote } from '../components/GoogleCalendarNote.tsx';
import { FitInCard } from '../components/FitInCard.tsx';
import { GarminNews } from '../components/GarminNews.tsx';
import { MeetLine } from '../components/AskAlong.tsx';
import { BreakCard } from '../components/BreakCard.tsx';
import { ComingBackCard } from '../components/ComingBackCard.tsx';
import { CoachDoneCard } from '../components/CoachDoneCard.tsx';
import { DaySnack } from '../components/DaySnack.tsx';
import { MicroCard } from '../components/MicroCard.tsx';
import { ReplanPanel } from '../components/ReplanPanel.tsx';
import { RoutineWaits } from '../components/RoutineWaits.tsx';
import { SickButton, SickDay } from '../components/SickCard.tsx';
import { SpontaneousCard } from '../components/SpontaneousCard.tsx';
import { SnackCard } from '../components/SnackCard.tsx';
import { SetCounterCard } from '../components/SetCounterCard.tsx';
import { Applause, RestFan } from '../components/Applause.tsx';
import { dayNumber, fansTalk } from '../audience.ts';
import { Joke } from '../components/ui/Joke.tsx';
import { RestartCard } from '../components/RestartCard.tsx';
import { WeekChallenges } from '../components/WeekChallenges.tsx';
import { TodayPractice } from '../components/TodayPractice.tsx';
import { SessionCard } from '../components/ui/SessionCard.tsx';
import { TimeNowCard } from '../components/TimeNowCard.tsx';
import { TrackCard } from '../components/TrackCard.tsx';
import { WeekChangeCard } from '../components/WeekChangeCard.tsx';
import { coachQuestion, localDaysBack, USUAL_DAYS } from '../coachDone.ts';
import { db } from '../db.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { localeOf } from '../format.ts';
import { garminStateId } from '../garmin.ts';
import { joke } from '../humour.ts';
import { modeOf } from '../mode.ts';
import { fitKey, unplannedRecording } from '../spontaneous.ts';
import { loadPlanInput } from '../planInput.ts';
import { usePathWorld } from '../practiceData.ts';
import { coverOfSession, runningAll, runningOf } from '../routineDays.ts';
import { reasonText } from '../reasonText.ts';
import { sessionName } from '../sessionName.ts';
import { pageLinkKey, workoutHash } from '../workout.ts';
import { who } from '../person.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const COUNTED = new Set<PlannedSession['status']>(['accepted', 'done']);

interface Replanning {
  session: PlannedSession;
  reason: 'missed' | 'moved';
  offers: ReplanOffer[];
  others: ReplanOffer[];
}

/**
 * Heute (#62, #220, #341): what today, then the goal of the week with its progress, then something short. On a day
 * without a session a rest-day note and the next one; everything else comes after or waits behind one line.
 */
export function Today({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const locale = localeOf(lang);
  const now = new Date();
  const nowIso = `${toIsoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const today = toIsoDate(now);
  const days = weekOf(now);
  const weekStart = toIsoDate(days[0]!);
  const weekEnd = toIsoDate(addDays(days[6]!, 1));
  const lastDay = toIsoDate(days[6]!);
  useFreshWeather(weekStart, lastDay, today);
  const [replanning, setReplanning] = useState<Replanning | null>(null);
  const [message, setMessage] = useState('');
  /** The session just ticked off that is asked for its kilometres. */
  const [askKm, setAskKm] = useState<string | null>(null);
  /** Just put in on the card below, which has its own question. */
  const [justAdded, setJustAdded] = useState<{ profileId: string; id: string | undefined }>();
  const fitting = justAdded?.profileId === profile.id ? justAdded.id : undefined;
  const setFitting = (id: string | undefined) => setJustAdded({ profileId: profile.id, id });
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set(readAnswers()));

  const saved = useLiveQuery(
    () =>
      db.plannedSessions.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const logs = useLiveQuery(
    () =>
      db.loggedActivities.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const barLogs = useAimLogs(profile, logs);
  const rests = restingCheck(profile, today);
  const sessions = saved?.filter((s) => !rests(s));
  const storms = useStorms(sessions ?? [], weekStart, lastDay);
  const household = useLiveQuery(() => db.households.get(profile.householdId), [profile.householdId]);
  const places = useLiveQuery(() => db.places.toArray(), []);
  const exercises = useExercises(lang);
  // The routine and the plan that run, so their sessions can say so (#345, #351).
  const world = usePathWorld(profile);
  const running = world ? runningAll(world, profile, today) : [];
  const usualFrom = localDaysBack(now, USUAL_DAYS);
  // Reaches back past the week, so Monday still sees Sunday's session.
  const coach = useLiveQuery(async () => {
    const [planned, logged, garmin] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between([profile.id, usualFrom], [profile.id, weekEnd]).toArray(),
      db.loggedActivities.where('[profileId+start]').between([profile.id, usualFrom], [profile.id, weekEnd]).toArray(),
      db.connectors.get(garminStateId(profile.id)),
    ]);
    return { planned, logged, state: garmin, garmin: !!garmin?.accessToken, unsorted: garmin?.unsorted ?? [] };
  }, [profile.id, usualFrom, weekEnd]);
  // A deadline can end days before its class, also across the week change.
  const booked = useLiveQuery(
    () =>
      db.plannedSessions
        .where('[profileId+start]')
        .between([profile.id, today], [profile.id, '9999'])
        .filter((s) => !!s.booking)
        .toArray(),
    [profile.id, today],
  );
  const availability = useLiveQuery(async () => (await getAvailability(db, profile.id)) ?? null, [profile.id]);
  if (
    saved === undefined ||
    sessions === undefined ||
    logs === undefined ||
    coach === undefined ||
    availability === undefined
  )
    return null;

  const planned = sessions.filter((s) => COUNTED.has(s.status)).sort((a, b) => a.start.localeCompare(b.start));
  const todays = planned.filter((s) => s.start.startsWith(today));
  const next = todays.length === 0 ? planned.find((s) => s.status === 'accepted' && s.start > nowIso) : undefined;
  const held = restsOpenly(profile);
  const resting = saved.filter((s) => rests(s) && s.start >= today).length;
  const pausedUntil = profile.pausedUntil && profile.pausedUntil >= today ? profile.pausedUntil : undefined;
  const question =
    held || pausedUntil
      ? undefined
      : coachQuestion(
          coach.planned.filter((s) => !rests(s)),
          coach.logged,
          now,
        );
  const recorded =
    held || pausedUntil || question
      ? undefined
      : recordedQuestion(
          coach.planned.filter((s) => !rests(s)),
          coach.logged.filter((l) => l.id !== fitting),
          now,
          answered,
        );
  // Older ones wait on the Garmin card; here only what is fresh in memory.
  const unsorted = question || recorded ? undefined : coach.unsorted.find((r) => r.start >= weekStart);
  const unplanned =
    held || pausedUntil || question || recorded || unsorted || fitting || modeOf(profile) === 'hand'
      ? undefined
      : unplannedRecording(coach.logged, weekStart, now, answered);
  const placeName = (id?: string) => places?.find((p) => p.id === id)?.name;
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long' });

  const openReplan = async (session: PlannedSession) => {
    setMessage('');
    const reason = session.start <= nowIso ? 'missed' : 'moved';
    const input = await loadPlanInput(weekStart, nowIso);
    const req = { sessionId: session.id, notBefore: nowIso };
    setReplanning({ session, reason, offers: replan(input, req), others: otherDays(input, req) });
  };
  const choose = async (offer: ReplanOffer) => {
    if (!replanning) return;
    await applyReplan(db, offer.kind === 'skip' ? { replaces: offer.replaces } : offer, replanning.reason);
    setReplanning(null);
    setMessage(t('plan.saved'));
  };

  const replanPanel = replanning && (
    <ReplanPanel
      offers={replanning.offers}
      others={replanning.others}
      onChoose={(o) => void choose(o)}
      onCancel={() => setReplanning(null)}
    />
  );
  // Today's session gets the usual offers; a session of an earlier day simply did not happen.
  const coachNot = async (s: PlannedSession) => {
    if (s.start.startsWith(today)) return openReplan(s);
    await setSessionStatus(db, s.id, 'missed');
    setMessage(t('coachDone.skipped'));
  };

  const drop = async (id: string) => {
    await dropBooked(db, id, nowIso);
    setMessage(t('booking.dropped'));
  };

  // Logged at once; a ride or run is then asked for its kilometres, filled in with the planned ones (#230).
  const done = async (s: PlannedSession) => {
    setMessage('');
    await completeSession(db, s.id);
    if (hasDistance(s.activityTypeId)) setAskKm(s.id);
  };
  const kmLog = (id: string) => logs.find((l) => l.plannedSessionId === id && correctable(l));

  const loggedKm = (id: string) => {
    const km = distanceOf(sessionOfPlanned(mergedSessions(logs, sessions), id)?.logs ?? []);
    return km === undefined ? '' : ` · ${t('distance.km', { km: kmText(km, lang) })}`;
  };

  const bars = weekBars(profile, weekStart, today, { logs: barLogs ?? logs, sessions: saved });

  const card = (s: PlannedSession, eyebrow: string) => {
    const name = sessionName(s, lang);
    const link = pageLinkKey(s, places?.find((p) => p.id === s.placeId)?.kind);
    const activity = activityCatalogue.find((a) => a.id === s.activityTypeId);
    return (
      <SessionCard
        key={s.id}
        id={`today-${s.id}`}
        eyebrow={eyebrow}
        title={name}
        meta={[
          s.status !== 'done' && s.distanceKm !== undefined && t('distance.km', { km: kmText(s.distanceKm, lang) }),
          placeName(s.placeId),
        ]
          .filter((x) => typeof x === 'string')
          .filter(Boolean)}
        minutes={s.durationMin}
        kind={activity?.category}
        brings={
          <>
            <div className="hero-brings">
              {activity && <RecordCover record={coverOfSession(running, profile, s)!} />}
              <Brings
                effects={bringsOf(profile, s.activityTypeId)}
                goal={helpsGoal(profile, bars, s.activityTypeId)}
                line={s.status === 'done' ? undefined : forLine(profile, bars, s, t, lang)}
                plus={s.status === 'done'}
              />
              {runningOf(running, s) && (
                <span className="small">{t('routine.of', { name: runningOf(running, s)!.path.name[lang] })}</span>
              )}
            </div>
            <SongFor profile={profile} session={s} />
          </>
        }
        why={s.status === 'done' ? undefined : reasonText(s.why, lang)}
      >
        <MeetLine s={s} />
        {/* With exercises the note stands on the session's own page. */}
        {s.planDay?.note && !s.workout && <p className="plan-note">{s.planDay.note}</p>}
        {storms.has(s.id) && <p className="weather-note">{t(s.booking ? 'weather.stormBooked' : 'today.storm')}</p>}
        {s.status === 'done' ? (
          <>
            <p className="ok">
              {t('plan.statusDone')}
              {askKm !== s.id && loggedKm(s.id)}
            </p>
            {askKm === s.id && kmLog(s.id) && <AskKm log={kmLog(s.id)!} onDone={() => setAskKm(null)} />}
          </>
        ) : (
          <>
            {link && (
              <a className="btn" href={workoutHash(s.id)}>
                {t(link)}
              </a>
            )}
            <button
              type="button"
              className="cta"
              aria-label={t('today.doneLabel', { activity: name })}
              onClick={() => void done(s)}
            >
              {t('plan.done')}
            </button>
            {s.booking ? (
              <button
                type="button"
                className="ghost"
                aria-label={t(s.start > nowIso ? 'booking.cancelledLabel' : 'booking.missedLabel', { name })}
                onClick={() => void drop(s.id)}
              >
                {t(s.start > nowIso ? 'booking.cancelled' : 'booking.missed')}
              </button>
            ) : (
              <button
                type="button"
                className="ghost"
                aria-label={t('today.notTodayLabel', { activity: name })}
                aria-expanded={replanning?.session.id === s.id}
                onClick={() => void openReplan(s)}
              >
                {t('today.notToday')}
              </button>
            )}
          </>
        )}
      </SessionCard>
    );
  };

  const active = !held && !pausedUntil;
  const talks = fansTalk(profile);
  const track = household && gameEnabled(profile, household.gameMode) && <TrackCard profile={profile} now={now} />;
  // One next step: an exercise to learn comes into sight once no session is left today.
  const practice = <TodayPractice profile={profile} today={today} />;
  const sessionOpen = todays.some((s) => s.status === 'accepted');

  // While somebody is sick, "Heute" holds nothing else (#388).
  if (profile.sickSince)
    return (
      <section aria-labelledby="today-title" className="stack">
        <SickDay
          key={profile.id}
          profile={profile}
          now={now}
          head={(title) => (
            <>
              <div className="page-head">
                <p className="eyebrow">{dayFmt.format(now)}</p>
                <h2 id="today-title">{title}</h2>
              </div>
              {healthHold(profile) && <RestBanner profile={profile} now={now} resting={0} />}
              <p role="status" className="ok">
                {message}
              </p>
            </>
          )}
          onSaved={setMessage}
        />
      </section>
    );

  return (
    <section aria-labelledby="today-title" className="stack">
      <div className="page-head">
        <p className="eyebrow">{dayFmt.format(now)}</p>
        <h2 id="today-title">{t('today.hello', who(profile))}</h2>
      </div>

      <RestBanner profile={profile} now={now} resting={resting} />

      <BookingDeadlines
        sessions={booked ?? []}
        places={places ?? []}
        nowIso={nowIso}
        onCancelled={(id) => void drop(id)}
      />

      {question && (
        <CoachDoneCard
          key={question.session.id}
          question={question}
          garminConnected={coach.garmin}
          onDone={() => {
            setReplanning(null);
            setMessage(t('coachDone.saved'));
          }}
          onNot={() => void coachNot(question.session)}
        >
          {replanning?.session.id === question.session.id && replanPanel}
        </CoachDoneCard>
      )}

      {recorded && (
        <RecordedCard
          key={answerKey(recorded)}
          question={recorded}
          onYes={() => setMessage(t('coachDone.saved'))}
          onNo={() => {
            rememberNo(answerKeys(recorded));
            setAnswered(new Set([...answered, ...answerKeys(recorded)]));
          }}
        />
      )}

      {unsorted && (
        <UnsortedCard
          key={unsorted.sourceRef}
          profile={profile}
          recording={unsorted}
          sessions={coach.planned}
          onDone={setMessage}
        />
      )}

      {unplanned && (
        <FitInCard
          key={unplanned.id}
          profile={profile}
          addedId={unplanned.id}
          nowIso={nowIso}
          recordedBy={unplanned.source === GARMIN_SOURCE ? garminAttribution(unplanned.device) : unplanned.source}
          quiet
          onTaken={() => rememberNo([fitKey(unplanned.id)])}
          onClose={() => {
            rememberNo([fitKey(unplanned.id)]);
            setAnswered(new Set([...answered, fitKey(unplanned.id)]));
          }}
        />
      )}

      {!question && !recorded && !unsorted && <GarminNews profile={profile} state={coach.state} />}
      <GoogleCalendarNote key={`google-${profile.id}`} profile={profile} onlyWaiting />

      <RestartCard profile={profile} now={now} onSaved={setMessage} />

      {todays
        .filter((s) => s.id !== question?.session.id)
        .map((s) => (
          <div key={s.id} className="stack">
            {card(s, t('today.at', { time: timeText(s, t) }))}
            {replanning?.session.id === s.id && replanPanel}
          </div>
        ))}

      {active && <Applause key={`fans ${profile.id}`} profile={profile} today={today} />}

      {todays.length === 0 && !held && !pausedUntil && (
        <ComingBackCard key={profile.id} profile={profile} now={now} placeName={placeName} onSaved={setMessage}>
          {planned.length > 0 ? (
            <div className="card progress-card rest-card">
              <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
                <circle cx="20" cy="20" r="18" fill="var(--accent-soft)" />
                <path d="M24 12a9 9 0 1 0 5 15 8 8 0 0 1-5-15z" fill="var(--accent)" />
              </svg>
              <div>
                <strong>{t('today.restTitle')}</strong>
                <span className="muted">{t('today.restText')}</span>
                {!talks && <Joke text={joke(t, profile, 'rest', dayNumber(today))} />}
              </div>
              {talks && <RestFan profile={profile} today={today} />}
            </div>
          ) : (
            <div className="card">
              <p>{t('today.weekNone')}</p>
              <div className="actions">
                <a className="btn" href="#/woche">
                  {t('today.toWeek')}
                </a>
              </div>
            </div>
          )}
        </ComingBackCard>
      )}

      {next && (
        <NextUp
          session={next}
          when={t('today.next', {
            day: weekdayFmt.format(new Date(`${next.start.slice(0, 10)}T12:00`)),
            time: timeText(next, t),
          })}
          effects={bringsOf(profile, next.activityTypeId)}
          goal={helpsGoal(profile, bars, next.activityTypeId)}
          line={forLine(profile, bars, next, t, lang)}
          cover={coverOfSession(running, profile, next)}
          routine={runningOf(running, next)?.path.name[lang]}
        />
      )}

      {active && (
        <SpontaneousCard
          key={`fit ${profile.id}`}
          profile={profile}
          nowIso={nowIso}
          onAdded={setFitting}
          onAnswered={(id) => {
            // What the plan had for that day was settled on the card, so it is not asked about once more.
            const keys = coach.planned.filter((s) => s.start.startsWith(today)).map((s) => `${s.id}|${id}`);
            rememberNo(keys);
            setAnswered(new Set([...answered, ...keys]));
          }}
        />
      )}

      {active && <SickButton profile={profile} today={today} onTap={() => setMessage('')} />}

      <p role="status" className="ok">
        {message}
      </p>

      {!held && !pausedUntil && <RoutineWaits profile={profile} today={today} onTaken={setMessage} />}

      {/* The goal of the week and how far it is (#341). */}
      <div className="card today-goal">
        <AimLine profile={profile} toWeek />
        <WeekCard profile={profile} today={today} weekStart={weekStart} different={!held && !pausedUntil} />
      </div>

      {/* Always something short that works: the practice planned for today, or the idea of the day. */}
      {active && (
        <>
          <SnackCard profile={profile} today={today} />
          <BreakCard profile={profile} today={today} logs={logs} />
          <DaySnack key={`${profile.id} ${today}`} profile={profile} today={today} />
        </>
      )}

      {active && <WeekChallenges profile={profile} today={today} />}

      {active && !question && (
        <TimeNowCard
          profile={profile}
          weekStart={weekStart}
          nowIso={nowIso}
          placeName={placeName}
          onTaken={setMessage}
        />
      )}

      {!held && !pausedUntil && <WeekChangeCard profile={profile} now={now} />}

      {active && <NewsCard key={`news ${profile.id}`} profile={profile} today={today} />}

      {besides(profile) && <BigGoalLine profile={profile} />}

      {!sessionOpen && practice}

      {(active || track) && (
        <details className="today-more">
          <summary>{t('today.more')}</summary>
          <div className="stack">
            <WeekCard strip profile={profile} today={today} weekStart={weekStart} different={false} />
            {sessionOpen && practice}
            {active && <MicroCard profile={profile} today={today} logs={logs} />}
            {active && exercises && <SetCounterCard profile={profile} today={today} exercises={exercises} />}
            {track}
          </div>
        </details>
      )}
    </section>
  );
}
