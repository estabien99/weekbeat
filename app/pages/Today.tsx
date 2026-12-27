import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  activeEnrollment,
  isoWeekday,
  applyReplan,
  completeSession,
  dropBooked,
  gameEnabled,
  healthHold,
  mergedSessions,
  pathById,
  replan,
  setSessionStatus,
  toIsoDate,
  weekOf,
  type Lang,
  type PlannedSession,
  type Profile,
  type ReplanOffer,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { journeyFocusFrom, loadJourneyData } from '../journeyData.ts';
import { useFreshWeather, useStorms } from '../storms.ts';
import { StoryCard } from '../components/StoryCard.tsx';
import { kmText } from '../distance.ts';
import { BookingDeadlines } from '../components/BookingDeadlines.tsx';
import { CoachDoneCard } from '../components/CoachDoneCard.tsx';
import { MicroCard } from '../components/MicroCard.tsx';
import { ReplanPanel } from '../components/ReplanPanel.tsx';
import { SnackCard } from '../components/SnackCard.tsx';
import { SetCounterCard } from '../components/SetCounterCard.tsx';
import { Joke } from '../components/ui/Joke.tsx';
import { ProgressRing } from '../components/ui/ProgressRing.tsx';
import { TodayPractice } from '../components/TodayPractice.tsx';
import { SessionCard } from '../components/ui/SessionCard.tsx';
import { TrackCard } from '../components/TrackCard.tsx';
import { WeekChangeCard } from '../components/WeekChangeCard.tsx';
import { coachQuestion, localDaysBack, USUAL_DAYS } from '../coachDone.ts';
import { db } from '../db.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { localeOf } from '../format.ts';
import { garminStateId } from '../garmin.ts';
import { joke } from '../humour.ts';
import { loadPlanInput } from '../planInput.ts';
import { weekSummary } from '../setupPlan.ts';
import { useDateText } from '../useDateText.ts';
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
}

/**
 * Heute (#62): today's sessions as big cards (or, on a day without one, a rest-day note and the next session), and
 * the week against the WHO target, counted from everything logged this week.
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
  const dateText = useDateText();
  const lastDay = toIsoDate(days[6]!);
  useFreshWeather(weekStart, lastDay, today);
  const [replanning, setReplanning] = useState<Replanning | null>(null);
  const [message, setMessage] = useState('');

  const sessions = useLiveQuery(
    () =>
      db.plannedSessions.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const logs = useLiveQuery(
    () =>
      db.loggedActivities.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const storms = useStorms(sessions ?? [], weekStart, lastDay);
  const household = useLiveQuery(() => db.households.get(profile.householdId), [profile.householdId]);
  const places = useLiveQuery(() => db.places.toArray(), []);
  const exercises = useExercises(lang);
  const usualFrom = localDaysBack(now, USUAL_DAYS);
  // Reaches back past the week, so Monday still sees Sunday's session.
  const coach = useLiveQuery(async () => {
    const [planned, logged, garmin] = await Promise.all([
      db.plannedSessions.where('[profileId+start]').between([profile.id, usualFrom], [profile.id, weekEnd]).toArray(),
      db.loggedActivities.where('[profileId+start]').between([profile.id, usualFrom], [profile.id, weekEnd]).toArray(),
      db.connectors.get(garminStateId(profile.id)),
    ]);
    return { planned, logged, garmin: !!garmin?.accessToken };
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
  const microChosen = useLiveQuery(async () => {
    const [all, journey, snacks] = await Promise.all([
      db.pathEnrollments.where('profileId').equals(profile.id).toArray(),
      loadJourneyData(profile.id),
      db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
    ]);
    return (
      !!activeEnrollment(all, profile.id, (id) => pathById(id)?.kind, 'micro') ||
      !!journeyFocusFrom({ ...journey, snacks }, profile.id, today)
    );
  }, [profile.id, today]);
  if (sessions === undefined || logs === undefined || coach === undefined || microChosen === undefined) return null;

  const planned = sessions.filter((s) => COUNTED.has(s.status)).sort((a, b) => a.start.localeCompare(b.start));
  const todays = planned.filter((s) => s.start.startsWith(today));
  const next = todays.length === 0 ? planned.find((s) => s.status === 'accepted' && s.start > nowIso) : undefined;
  const held = healthHold(profile);
  const pausedUntil = profile.pausedUntil && profile.pausedUntil >= today ? profile.pausedUntil : undefined;
  const question = held || pausedUntil ? undefined : coachQuestion(coach.planned, coach.logged, now);
  const activity = (id: string) => activityCatalogue.find((a) => a.id === id);
  const placeName = (id?: string) => places?.find((p) => p.id === id)?.name;
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long' });

  // The ring counts what happened (merged logs: done sessions and unplanned activity), not what is planned. Micro
  // sessions count too (WHO: every bout counts, #107); they are never part of a merged session.
  const sum = weekSummary(
    [...mergedSessions(logs, sessions).map((m) => m.primary), ...logs.filter((l) => l.micro && !l.mergedIntoId)],
    activityCatalogue,
    knowledgeRules,
  );
  const daysLeft = 6 - days.findIndex((d) => toIsoDate(d) === today);
  const detail = [
    sum.strengthDaysMin !== undefined
      ? t('today.strength', { count: sum.strengthDaysMin, done: sum.strengthDays })
      : undefined,
    daysLeft > 0 ? t('today.daysLeft', { count: daysLeft }) : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

  const openReplan = async (session: PlannedSession) => {
    setMessage('');
    const reason = session.start <= nowIso ? 'missed' : 'moved';
    const offers = replan(await loadPlanInput(weekStart, nowIso), { sessionId: session.id, notBefore: nowIso });
    setReplanning({ session, reason, offers });
  };
  const choose = async (offer: ReplanOffer) => {
    if (!replanning) return;
    await applyReplan(db, offer.kind === 'skip' ? { replaces: offer.replaces } : offer, replanning.reason);
    setReplanning(null);
    setMessage(t('plan.saved'));
  };

  const replanPanel = replanning && (
    <ReplanPanel offers={replanning.offers} onChoose={(o) => void choose(o)} onCancel={() => setReplanning(null)} />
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

  const card = (s: PlannedSession, eyebrow: string, actions: boolean) => {
    const name = sessionName(s, lang);
    const link = pageLinkKey(s);
    return (
      <SessionCard
        key={s.id}
        id={`today-${s.id}`}
        eyebrow={eyebrow}
        title={name}
        meta={[
          t('today.minutes', { count: s.durationMin }),
          s.distanceKm !== undefined && t('distance.km', { km: kmText(s.distanceKm, lang) }),
          placeName(s.placeId),
        ]
          .filter(Boolean)
          .join(' · ')}
        chips={(s.workout ? [] : (activity(s.activityTypeId)?.muscleGroups ?? [])).map((m) => t(`muscleGroups.${m}`))}
        why={s.why[lang]}
      >
        {storms.has(s.id) && <p className="weather-note">{t(s.booking ? 'weather.stormBooked' : 'today.storm')}</p>}
        {s.status === 'done' ? (
          <p className="ok">{t('plan.statusDone')}</p>
        ) : actions ? (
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
              onClick={() => void completeSession(db, s.id)}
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
        ) : (
          <a className="btn" href="#/woche">
            {t('today.inWeek')}
          </a>
        )}
      </SessionCard>
    );
  };

  // "Simple" (#210) keeps the extras behind one line; a micro rhythm or journey the person chose stays in sight.
  const simple = profile.style === 'simple';
  const active = !held && !pausedUntil;
  const micro = active && <MicroCard profile={profile} today={today} logs={logs} />;
  const counter = active && exercises && <SetCounterCard profile={profile} today={today} exercises={exercises} />;
  const track = household && gameEnabled(profile, household.gameMode) && <TrackCard profile={profile} now={now} />;

  return (
    <section aria-labelledby="today-title" className="stack">
      <div className="page-head">
        <p className="eyebrow">{dayFmt.format(now)}</p>
        <h2 id="today-title">{t('today.hello', who(profile))}</h2>
      </div>

      {(held || pausedUntil) && (
        <p className="card pause-banner">
          {held ? t('health.banner.held') : t('health.banner.paused', { date: dateText(pausedUntil!) })}
        </p>
      )}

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

      {todays
        .filter((s) => s.id !== question?.session.id)
        .map((s) => (
          <div key={s.id} className="stack">
            {card(s, t('today.at', { time: s.start.slice(11, 16) }), true)}
            {replanning?.session.id === s.id && replanPanel}
          </div>
        ))}

      {todays.length === 0 &&
        !held &&
        !pausedUntil &&
        (planned.length > 0 ? (
          <div className="card progress-card rest-card">
            <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
              <circle cx="20" cy="20" r="18" fill="var(--accent-soft)" />
              <path d="M24 12a9 9 0 1 0 5 15 8 8 0 0 1-5-15z" fill="var(--accent)" />
            </svg>
            <div>
              <strong>{t('today.restTitle')}</strong>
              <span className="muted">{t('today.restText')}</span>
              <Joke text={joke(t, profile, 'rest', isoWeekday(now))} />
            </div>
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
        ))}

      <StoryCard profile={profile} />

      {next &&
        card(
          next,
          t('today.next', {
            day: weekdayFmt.format(new Date(`${next.start.slice(0, 10)}T12:00`)),
            time: next.start.slice(11, 16),
          }),
          false,
        )}

      <p role="status" className="ok">
        {message}
      </p>

      {!held && !pausedUntil && <WeekChangeCard profile={profile} now={now} />}

      <div className="card progress-card">
        <ProgressRing
          value={sum.minutes}
          max={sum.target}
          label={t('today.minutesOf', { done: sum.minutes, target: sum.target })}
        />
        <div>
          <strong>{t('today.minutesOf', { done: sum.minutes, target: sum.target })}</strong>
          {detail && <span className="muted">{detail}</span>}
        </div>
      </div>

      {!held && !pausedUntil && <SnackCard profile={profile} today={today} />}
      {(!simple || microChosen) && micro}
      {!simple && counter}

      <TodayPractice profile={profile} today={today} />

      {!simple && track}

      {simple && (counter || track || !microChosen) && (
        <details className="today-more">
          <summary>{t('today.more')}</summary>
          <div className="stack">
            {!microChosen && micro}
            {counter}
            {track}
          </div>
        </details>
      )}
    </section>
  );
}
