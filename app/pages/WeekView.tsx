import { AimLine } from '../components/AimLine.tsx';
import { reasonText } from '../reasonText.ts';
import { localIso } from '../otherWeek.ts';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  acceptSessions,
  applyReplan,
  completeSession,
  correctable,
  dropBooked,
  extraIdeas,
  getAvailability,
  healthHold,
  isoWeek,
  isoWeekday,
  mergedSessions,
  placeFits,
  type AimPart,
  distanceOf,
  sessionOfPlanned,
  planSnacks,
  planWeek,
  otherDays,
  replan,
  rightNow,
  isMix,
  toIsoDate,
  toggleRestDay,
  weekOf,
  weatherConflicts,
  type DailyWeather,
  type Lang,
  type LoggedActivity,
  type PlannedSession,
  type PlannedSnack,
  type Profile,
  type ReplanOffer,
  type SnackProposal,
  windowsOfWeek,
  type TimeWindow,
} from '../../core/index.ts';
import { COACH_ACTIVITY, COACH_ID, COACH_NAME, coachChecklist } from '../../connectors/freeletics-coach/coach.ts';
import { GARMIN_SOURCE, garminAttribution } from '../../connectors/intervals-icu/intervalsIcu.ts';
import { OtherWeekCard } from '../components/OtherWeekCard.tsx';
import { RecordedCard } from '../components/RecordedCard.tsx';
import { RestBanner } from '../components/RestBanner.tsx';
import { IntoCalendar } from '../components/GoogleCalendarNote.tsx';
import { BandWeek } from '../components/BandWeek.tsx';
import { AskAlong, MeetLine } from '../components/AskAlong.tsx';
import { PasteInvite } from '../components/PasteInvite.tsx';
import { BookingLine, BookingLink } from '../components/BookingDeadlines.tsx';
import { WeekJourney } from '../components/WeekJourney.tsx';
import { CoverageCard } from '../components/CoverageCard.tsx';
import { HouseholdWeek } from '../components/HouseholdWeek.tsx';
import { LogEditor } from '../components/LogEditor.tsx';
import { ManualLogForm } from '../components/ManualLogForm.tsx';
import { TimeNowCard } from '../components/TimeNowCard.tsx';
import { SessionEditor } from '../components/SessionEditor.tsx';
import { ReplanPanel } from '../components/ReplanPanel.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { WeekReview } from '../components/WeekReview.tsx';
import { db } from '../db.ts';
import { kmText } from '../distance.ts';
import { endTime, localeOf, weekdayNames } from '../format.ts';
import { membershipLabel } from '../memberships.ts';
import { loadJourneyFocus } from '../journeyData.ts';
import { useChallengeDays } from '../trackData.ts';
import { loadPlanInput } from '../planInput.ts';
import { refreshWeather, storedWeather } from '../weather.ts';
import { ATTRIBUTION, OPEN_METEO_ID } from '../../connectors/open-meteo/openMeteo.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { pageLinkKey, workoutHash } from '../workout.ts';
import { sessionName } from '../sessionName.ts';
import { SnackDays } from '../components/SnackDays.tsx';
import { weekSum, weekSumText } from '../weekSum.ts';
import { snackEntries } from '../snackEntries.ts';
import { snackDone, snackName } from '../snackName.ts';
import { meHash } from '../mePages.ts';
import { asDone, hasSetTime, timeText } from '../plannedTime.ts';
import { answerKey, answerKeys, readAnswers, recordedQuestion, rememberNo } from '../recordedQuestion.ts';
import { stepOf } from '../aimWeek.ts';
import { useAimLogs } from '../useAimLogs.ts';
import { restingCheck } from '../resting.ts';
import { PART_IDS, partsOfWindow } from '../setupPlan.ts';
import { GapCard } from '../components/GapCard.tsx';
import { RoutineWaits } from '../components/RoutineWaits.tsx';
import { WeekPads } from '../components/WeekPads.tsx';
import type { DayLine } from '../lanes.ts';
import { type Effect, bringsOf, gapOf, helpsGoal, serves, unsureOf, weekBars } from '../brings.ts';
import { usePathWorld } from '../practiceData.ts';
import { recordName } from '../families.ts';
import { coverOfSession, runningAll, runningOf } from '../routineDays.ts';
import { shortName } from '../shortName.ts';
import { exerciseCover, isPractice } from '../snackCover.ts';
import { useTheme } from '../look.ts';
import { DayMark } from '../components/ui/DayMark.tsx';

const HIDDEN = new Set(['moved', 'skipped']);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** How many weeks a day is away, by its week's Monday. */
const weeksUntil = (from: Date, day: string) =>
  Math.round((weekOf(new Date(`${day}T12:00`))[0]!.getTime() - weekOf(from)[0]!.getTime()) / (7 * 86_400_000));

interface Replanning {
  session: PlannedSession;
  reason: 'missed' | 'moved';
  offers: ReplanOffer[];
  others: ReplanOffer[];
  now?: ReplanOffer;
}

/**
 * The week: free windows, planned sessions and, on request or automatically (interview setting), the planner's
 * proposal. `suggest` opens it with the proposal (from the week change, #191). Nothing is saved until the person accepts it; missed or moved sessions get replan offers.
 */
export function WeekView({
  profile,
  suggest = false,
  different = false,
  ask,
  day,
}: {
  profile: Profile;
  suggest?: boolean;
  /** Opens with "This week is different" (#230). */
  different?: boolean;
  /** Opens the week of this planned session with "Jemanden fragen" (#288). */
  ask?: { day: string; id: string };
  /** Opens with this day (#288). */
  day?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const locale = localeOf(lang);
  const now = new Date();
  const nowIso = localIso(now);
  const today = toIsoDate(now);
  // On Sundays the automatic proposal is about the coming week.
  const start = ask?.day ?? day;
  // Weeks from this one: negative looks back, positive ahead.
  const [offset, setOffset] = useState(() =>
    start ? weeksUntil(now, start) : isoWeekday(now) === 7 && (profile.autoPlan || suggest) ? 1 : 0,
  );
  const days = weekOf(addDays(now, 7 * offset));
  const weekStart = toIsoDate(days[0]!);
  const weekEnd = toIsoDate(addDays(days[6]!, 1));
  const key = `${profile.id}:${weekStart}`;
  const { week } = isoWeek(days[0]!);
  // A week that is over: nothing to plan any more, only to look back at.
  const past = weekEnd <= today;
  // The day shown under the strip: the one picked in this week, else today, else Monday.
  const [picked, setPicked] = useState<string | null>(start ?? null);
  const dayIsos = days.map(toIsoDate);
  const selected = picked && dayIsos.includes(picked) ? picked : dayIsos.includes(today) ? today : weekStart;

  const availability = useLiveQuery(() => getAvailability(db, profile.id), [profile.id]);
  const saved = useLiveQuery(
    () =>
      db.plannedSessions.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const rests = restingCheck(profile, today);
  const sessions = saved?.filter((s) => !rests(s));
  const resting = saved?.filter((s) => rests(s) && s.start >= today).length ?? 0;
  const places = useLiveQuery(() => db.places.toArray(), []);
  const logs = useLiveQuery(
    () =>
      db.loggedActivities.where('[profileId+start]').between([profile.id, weekStart], [profile.id, weekEnd]).toArray(),
    [profile.id, weekStart, weekEnd],
  );
  const barLogs = useAimLogs(profile, logs);
  // Exercise snacks (#139); a past one that did not happen is simply gone.
  const snacks = useLiveQuery(
    async () =>
      (await db.plannedSnacks.where('on').between(weekStart, weekEnd).toArray()).filter(
        (s) => s.profileId === profile.id,
      ),
    [profile.id, weekStart, weekEnd, today],
  );
  const sets = useLiveQuery(() => db.practiceSets.where('profileId').equals(profile.id).toArray(), [profile.id]);
  // The open step of the person's journey (#177).
  const journey = useLiveQuery(() => loadJourneyFocus(profile.id, today), [profile.id, today]);
  // The routine and the plan that run, so their sessions can say so (#345, #351).
  const world = usePathWorld(profile);
  const running = world ? runningAll(world, profile, today) : [];
  const snacksOn = (iso: string) =>
    (snacks ?? []).filter((s) => s.on === iso && (iso >= today || snackDone(s, logs ?? [], sets ?? [])));
  /** Steps of the skill practised without having been planned (#339). */
  const practisedOn = (iso: string, planned: readonly PlannedSession[]): { exerciseId: string }[] => {
    const step = stepOf(journey?.journeyId);
    const there = [...snacksOn(iso).map((s) => s.exerciseId), ...planned.flatMap((s) => s.workout?.exerciseIds ?? [])];
    const done = (sets ?? []).filter((s) => s.at.startsWith(iso)).flatMap((s) => s.exerciseId ?? []);
    return [...new Set(done)].filter((id) => step(id) && !there.includes(id)).map((exerciseId) => ({ exerciseId }));
  };
  // Logs merged into sessions (check-in + workout = combo), derived for display only.
  const logged = mergedSessions(logs ?? [], sessions ?? []);
  const memberships = useLiveQuery(() => db.memberships.toArray(), []);
  const people = useLiveQuery(() => db.profiles.toArray(), []);
  const coach = useLiveQuery(
    async () =>
      (await db.programmes.where('profileId').equals(profile.id).toArray()).find((p) => p.connectorId === COACH_ID) ??
      null,
    [profile.id],
  );
  // Weather (#118): only when the person chose a town in Settings; the forecast is cached on the device.
  const weatherOn = useLiveQuery(async () => Boolean((await db.connectors.get(OPEN_METEO_ID))?.location), []);
  const lastDay = toIsoDate(days[6]!);
  const forecast = useLiveQuery(() => storedWeather(weekStart, lastDay), [weekStart, lastDay]);
  useEffect(() => {
    if (weatherOn && !past) void refreshWeather(weekStart, lastDay, today, new Date());
  }, [weatherOn, past, weekStart, lastDay, today]);
  const conflicts = new Set(
    weatherConflicts({
      anchors: saved ?? [],
      places: places ?? [],
      catalogue: activityCatalogue,
      rules: knowledgeRules,
      weather: forecast,
    }).map((c) => c.sessionId),
  );
  const [askDifferent, setAskDifferent] = useState(different);
  const [replanning, setReplanning] = useState<Replanning | null>(null);
  const [logging, setLogging] = useState(false);
  // Something was just logged by hand: it may be a planned session (#288). Holds the pairs answered with no.
  const [justLogged, setJustLogged] = useState<ReadonlySet<string> | null>(null);
  // The session being changed, or 'new' for an own session on the picked day.
  const [asking, setAsking] = useState<string | null>(ask?.id ?? null);
  const [editing, setEditing] = useState<PlannedSession | 'new' | null>(null);
  // The log being corrected (looking back).
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [view, setView] = useState<'me' | 'household'>('me');
  const [message, setMessage] = useState('');
  // Which week the proposal is shown for. Automatic (interview setting) when the week has nothing planned yet;
  // set while rendering, React's pattern for state derived from props (no effect, no extra render pass).
  const [shownFor, setShownFor] = useState<string | null>(suggest ? key : null);
  /** Asked for more although the plan has nothing (#332): ideas for free days, until the person takes or drops them. */
  const [extras, setExtras] = useState<{ key: string; sessions: PlannedSession[] }>();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const planned = sessions?.filter((s) => s.status === 'accepted' || s.status === 'done') ?? [];
  if (profile.autoPlan && !past && sessions !== undefined && planned.length === 0 && shownFor !== key) {
    setShownFor(key);
  }
  const shown = shownFor === key && !past;

  // The planner is deterministic, so the proposal is a live query: accepting a session makes it an anchor and
  // the rest of the proposal follows from the same rules.
  const plan = useLiveQuery(
    async () => (shown ? planWeek(await loadPlanInput(weekStart, nowIso)) : null),
    [shown, weekStart, nowIso],
  );

  const times = windowsOfWeek(profile, availability?.windows ?? [], weekStart);
  const theme = useTheme();
  const held = healthHold(profile);
  const pausedUntil = profile.pausedUntil && profile.pausedUntil >= today ? profile.pausedUntil : undefined;
  const restDays = new Set(profile.restDays ?? []);
  const challengeDays = useChallengeDays(profile, today);
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  const shortDayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  // Logged activities that belong to no planned session (a walk, a ride to work), by day.
  const unplannedOn = (iso: string) =>
    logged.filter((m) => m.primary.start.startsWith(iso) && !m.logs.some((l) => l.plannedSessionId));
  const dateFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const dayName = (iso: string) => dayFmt.format(new Date(`${iso.slice(0, 10)}T12:00`));
  const placeName = (id?: string) => places?.find((p) => p.id === id)?.name;
  // A check-in-limit note names its membership, e.g. "Wellpass Plus 1 (Sam): ".
  const noteMembership = (id?: string) => {
    const m = id ? memberships?.find((x) => x.id === id) : undefined;
    return m && people ? `${membershipLabel(m, people, t, lang)}: ` : '';
  };

  const savedIds = new Set(saved?.map((s) => s.id));
  const fromPlan = (plan?.proposals ?? []).filter(
    (p) => p.session.profileId === profile.id && !savedIds.has(p.session.id) && !dismissed.has(p.session.id),
  );
  // An idea goes when its day has got a session some other way.
  const dayTaken = (iso: string) =>
    [...planned, ...logged.map((m) => m.primary)].some((s) => s.start.slice(0, 10) === iso.slice(0, 10));
  const ideas =
    extras?.key === key && plan && fromPlan.length === 0 && !held && !pausedUntil
      ? extras.sessions.filter((s) => !savedIds.has(s.id) && !dismissed.has(s.id) && !dayTaken(s.start))
      : [];
  // The plan counts these as done until the person says otherwise.
  const unanswered = (sessions ?? []).some(
    (s) => asDone(s, logged).status === 'accepted' && s.start.slice(0, 10) < today,
  );
  const proposals: { session: PlannedSession }[] =
    fromPlan.length > 0 ? fromPlan : ideas.map((session) => ({ session }));
  const snackProposals = (plan?.snacks ?? []).filter((s) => s.profileId === profile.id && !dismissed.has(s.id));
  const proposed = proposals.length + snackProposals.length;
  const notes = (plan?.notes ?? []).filter((n) => n.profileId === profile.id);
  const offers = (plan?.offers ?? []).filter((o) => o.profileId === profile.id);
  // What to set in the Coach: the week's saved Coach sessions plus the ones proposed right now.
  const checklist = coach
    ? coachChecklist(coach, [...(sessions ?? []), ...proposals.map((p) => p.session)])
    : undefined;

  /** What a day row says: sessions, else what is possible. The mark at its end shows the same as Heute (#220). */
  const dayLines = (x: {
    sessions: PlannedSession[];
    logs: ReturnType<typeof unplannedOn>;
    proposals: PlannedSession[];
    snacks: readonly PlannedSnack[];
    snackProposals: readonly SnackProposal[];
    practised: readonly { exerciseId: string }[];
    rest: boolean;
    windows: TimeWindow[];
    past: boolean;
  }): DayLine[] => {
    const info = (s: PlannedSession) => `${timeText(s, t)} · ${t('today.minutes', { count: s.durationMin })}`;
    const line = (s: PlannedSession) => `${sessionName(s, lang)}, ${info(s)}`;
    /** What the record of a session looks like and which sport it is (#339). */
    const record = (s: Pick<PlannedSession, 'activityTypeId' | 'workout' | 'start'>) => {
      const activity = activityCatalogue.find((a) => a.id === s.activityTypeId);
      return {
        ...(activity
          ? {
              cover: coverOfSession(running, profile, s)!,
              activityTypeId: activity.id,
              record: recordName(activity)[lang],
            }
          : {}),
        ...(runningOf(running, s) ? { routine: runningOf(running, s)!.path.name[lang] } : {}),
        skill: !!journey && !!s.workout?.exerciseIds.includes(journey.exerciseId),
      };
    };
    const short = (
      s: Pick<PlannedSnack, 'exerciseId' | 'routineId'>,
      look: 'done' | 'planned' | 'possible',
    ): DayLine => {
      const name = snackName(s, lang);
      const says = { done: t('today.dayState.done'), planned: '', possible: t('plan.proposed') }[look];
      return {
        name,
        info: says || t('week.short'),
        text: says ? `${name}: ${says}` : `${t('week.short')}: ${name}`,
        look,
        small: true,
        cover: exerciseCover(s, journey),
        skill: isPractice(s, journey),
      };
    };
    const lines: DayLine[] = [
      ...x.sessions.map((s) =>
        s.status === 'done'
          ? {
              name: sessionName(s, lang),
              info: t('today.dayState.done'),
              text: `${sessionName(s, lang)}: ${t('today.dayState.done')}`,
              look: 'done' as const,
              ...record(s),
            }
          : s.status === 'missed'
            ? {
                name: sessionName(s, lang),
                info: t('week.fellOut'),
                text: `${sessionName(s, lang)}: ${t('week.fellOut')}`,
                look: 'missed' as const,
                ...record(s),
              }
            : x.past
              ? {
                  name: sessionName(s, lang),
                  info: t('week.open'),
                  text: `${sessionName(s, lang)}: ${t('week.open')}`,
                  look: 'open' as const,
                  ...record(s),
                }
              : { name: sessionName(s, lang), info: info(s), text: line(s), look: 'planned' as const, ...record(s) },
      ),
      ...x.logs.map((m) => ({
        name: sessionName(m.primary, lang),
        info: t('today.dayState.done'),
        text: `${sessionName(m.primary, lang)}: ${t('today.dayState.done')}`,
        look: 'done' as const,
        ...record(m.primary),
      })),
      ...x.proposals.map((s) => ({
        name: sessionName(s, lang),
        info: `${t('plan.proposed')}: ${info(s)}`,
        text: `${t('plan.proposed')}: ${line(s)}`,
        look: 'possible' as const,
        ...record(s),
      })),
      ...x.snacks.map((s) => short(s, snackDone(s, logs ?? [], sets ?? []) ? 'done' : 'planned')),
      ...x.practised.map((s) => short(s, 'done')),
      ...x.snackProposals.map((s) => short(s, 'possible')),
    ];
    if (lines.length > 0) return lines;
    if (x.rest) return [{ text: t('rest.is'), look: 'none' }];
    if (x.past) return [{ text: t('week.nothing'), look: 'none' }];
    const parts = PART_IDS.filter((p) => x.windows.some((w) => partsOfWindow(w).includes(p))).map((p) =>
      t(`setup.times.parts.${p}`),
    );
    if (parts.length === 0) return [{ text: t('setup.week.noTime'), look: 'none' }];
    const names = new Intl.ListFormat(locale, { type: 'disjunction' }).format(parts);
    return [{ text: t('setup.week.free', { parts: names }), look: 'possible' }];
  };

  const maybePlanned =
    justLogged && !held && !pausedUntil ? recordedQuestion(sessions ?? [], logs ?? [], now, justLogged) : undefined;

  const planLabel = t(shown ? 'plan.remake' : planned.length > 0 ? 'plan.more' : 'plan.make');
  const showPlan = async () => {
    setShownFor(key);
    setDismissed(new Set());
    setMessage('');
    setExtras(undefined);
    const input = await loadPlanInput(weekStart, nowIso);
    const { proposals: planned, snacks } = planWeek(input);
    if (planned.some((p) => p.session.profileId === profile.id)) return;
    // Days for the step being learned are suggested already; a workout idea would only repeat it.
    const { journeyFocus, ...rest } = input;
    const learning = snacks.some((s) => s.profileId === profile.id);
    const free = learning ? rest : { ...rest, journeyFocus };
    setExtras({ key, sessions: extraIdeas(free, { profileId: profile.id, now: nowIso }) });
  };
  const accept = async (list: PlannedSession[]) => {
    await acceptSessions(db, list);
    setMessage(t('plan.accepted', { count: list.length }));
  };
  const acceptSnacks = async (list: SnackProposal[]) => {
    await planSnacks(db, profile.id, list);
    setMessage(t('snack.planned', { count: list.length }));
  };
  const acceptAll = async () => {
    const [sessionCount, snackCount] = [proposals.length, snackProposals.length];
    if (sessionCount > 0) await accept(proposals.map((p) => p.session));
    if (snackCount > 0) await acceptSnacks(snackProposals);
    setMessage(
      [
        sessionCount > 0 && t('plan.accepted', { count: sessionCount }),
        snackCount > 0 && t('snack.planned', { count: snackCount }),
      ]
        .filter(Boolean)
        .join(' '),
    );
  };
  const dismiss = (id: string) => setDismissed(new Set([...dismissed, id]));
  // A confirmation belongs to the action before; a new form or week clears it, so a screen reader doesn't read
  // it again and it doesn't stay on screen next to the new form (WCAG 4.1.3).
  const openLog = () => {
    setMessage('');
    setJustLogged(null);
    setLogging(true);
  };
  const switchWeek = (o: number) => {
    setAskDifferent(false);
    setMessage('');
    setJustLogged(null);
    setReplanning(null);
    setEditing(null);
    setCorrecting(null);
    setLogging(false);
    setOffset(o);
  };
  const pickDay = (iso: string) => {
    setMessage('');
    setReplanning(null);
    setEditing(null);
    setCorrecting(null);
    setPicked(iso);
  };
  // Own sessions are planned from today to the end of the shown week; past days are logged instead.
  const editDays = dayIsos.filter((iso) => iso >= today);
  // A planned one can also come forward to any day from today on.
  const moveDays: string[] = [];
  for (let d = now; toIsoDate(d) < weekEnd; d = addDays(d, 1)) moveDays.push(toIsoDate(d));
  // Logs are added and corrected on the shown week's days up to today.
  const logDays = dayIsos.filter((iso) => iso <= today);
  const openCorrect = (logId: string) => {
    setMessage('');
    setReplanning(null);
    setEditing(null);
    setCorrecting(logId);
  };
  const closeCorrect = (text: string) => {
    setCorrecting(null);
    setMessage(text);
  };
  // The friend only knows what the person tells them.
  const andTell = (text: string, s: PlannedSession | undefined) => (s?.meet ? `${text} ${t('meet.tell')}` : text);
  const closeEditor = (text: string) => {
    setMessage(andTell(text, editing === 'new' || !editing ? undefined : editing));
    setEditing(null);
  };
  const openAsk = (id: string) => {
    setMessage('');
    setReplanning(null);
    setCorrecting(null);
    setEditing(null);
    setAsking(asking === id ? null : id);
  };
  const openEditor = (what: PlannedSession | 'new') => {
    setAsking(null);
    setMessage('');
    setReplanning(null);
    setCorrecting(null);
    setEditing(what);
  };
  const openReplan = async (session: PlannedSession, reason: Replanning['reason']) => {
    setMessage('');
    setAsking(null);
    const input = await loadPlanInput(weekStart, nowIso);
    const req = { sessionId: session.id, notBefore: nowIso };
    // A session of a coming week can also come forward into this one (#286).
    const thisWeek = toIsoDate(weekOf(now)[0]!);
    const current = weekStart > thisWeek ? await loadPlanInput(thisWeek, nowIso) : input;
    const sooner = current === input ? [] : otherDays(current, { ...req, maxSlots: 0 });
    setReplanning({
      session,
      reason,
      offers: replan(input, req),
      others: [...sooner, ...otherDays(input, req)],
      now: rightNow(current, req),
    });
  };
  const drop = async (s: PlannedSession) => {
    await dropBooked(db, s.id, nowIso);
    setMessage(t('booking.dropped'));
  };
  const choose = async (offer: ReplanOffer) => {
    if (!replanning) return;
    await applyReplan(db, offer.kind === 'skip' ? { replaces: offer.replaces } : offer, replanning.reason);
    setMessage(andTell(t('plan.saved'), replanning.session));
    setReplanning(null);
  };

  // Something to change in the Coach stays in sight; "as before" waits below.
  const coachCard = coach && checklist && (
    <CoachCard checklist={checklist} now={coach.weekdays ?? []} placeName={placeName} />
  );

  const weekDay = (d: Date) => {
    const iso = toIsoDate(d);
    const isToday = iso === today;
    const windows = times.filter((w) => w.day === isoWeekday(d));
    const daySessions = (sessions ?? [])
      .map((s) => asDone(s, logged))
      .filter((s) => s.start.startsWith(iso) && !HIDDEN.has(s.status))
      .sort((a, b) => a.start.localeCompare(b.start));
    const dayProposals = proposals.filter((p) => p.session.start.startsWith(iso));
    const daySnackProposals = snackProposals.filter((s) => s.on === iso);
    const dayLogs = unplannedOn(iso);

    const lines = dayLines({
      sessions: daySessions,
      logs: dayLogs,
      proposals: dayProposals.map((p) => p.session),
      snacks: snacksOn(iso),
      snackProposals: daySnackProposals,
      practised: practisedOn(iso, daySessions),
      rest: restDays.has(iso),
      windows,
      past: iso < today,
    });
    const panel = () => (
      <section className="day" aria-labelledby="day-title">
        <div className="day-head">
          <h3 id="day-title" className="day-name">
            {dayFmt.format(d)}, {dateFmt.format(d)}
          </h3>
          {isToday && <span className="badge">{t('week.today')}</span>}
        </div>
        {weatherOn && <DayWeather day={forecast?.find((w) => w.date === iso)} lang={lang} />}
        {windows.length > 0 && (
          <ul className="free" aria-label={t('week.freeTime')}>
            {windows.map((w) => (
              <li key={w.from}>{t('week.free', { from: w.from, to: w.to })}</li>
            ))}
          </ul>
        )}
        {restDays.has(iso) && (
          <p className="rest-day">
            <strong>{t('rest.is')}</strong> <span className="muted">{t('rest.hint')}</span>
          </p>
        )}
        {/* No rest day on a day with a big challenge done: the challenge would no longer count. */}
        {iso >= today && daySessions.length === 0 && (restDays.has(iso) || !challengeDays.includes(iso)) && (
          <button
            type="button"
            className="ghost"
            aria-label={t(restDays.has(iso) ? 'rest.removeLabel' : 'rest.planLabel', {
              day: dayFmt.format(d),
            })}
            onClick={() => void toggleRestDay(db, profile.id, iso)}
          >
            {t(restDays.has(iso) ? 'rest.remove' : 'rest.plan')}
          </button>
        )}
        <SnackDays profile={profile} today={today} snacks={snacksOn(iso)} logs={logs ?? []} sets={sets ?? []} />
        {daySessions.length + dayProposals.length + daySnackProposals.length + dayLogs.length === 0 ? (
          !restDays.has(iso) &&
          snacksOn(iso).length === 0 && <p className="muted empty">{t(iso < today ? 'week.nothing' : 'week.empty')}</p>
        ) : (
          <ul className="sessions" aria-label={t('plan.sessions')}>
            {daySessions.map((s) => {
              const label = { activity: sessionName(s, lang), day: dayName(s.start) };
              const link = pageLinkKey(s);
              const due = s.start <= nowIso;
              return (
                <li key={s.id} className={`session ${s.status}`}>
                  <SessionText s={s} name={label.activity} place={placeName(s.placeId)} lang={lang} />
                  <MeetLine s={s} />
                  <BookingLine s={s} nowIso={nowIso} />
                  {conflicts.has(s.id) && (
                    <p className="weather-note">{t(s.booking ? 'weather.stormBooked' : 'weather.stormNote')}</p>
                  )}
                  {s.status === 'done' && (
                    <p className="ok">
                      {t('plan.statusDone')}
                      <Km logs={sessionOfPlanned(logged, s.id)?.logs ?? []} />
                      {sessionOfPlanned(logged, s.id)?.combo && ` · ${t('plan.combo')}`}
                    </p>
                  )}
                  {s.status === 'done' && <RecordedWith logs={sessionOfPlanned(logged, s.id)?.logs ?? []} />}
                  {s.status === 'done' && (
                    <CorrectLog
                      log={sessionOfPlanned(logged, s.id)?.logs.find(correctable)}
                      label={label}
                      correcting={correcting}
                      onOpen={openCorrect}
                      editor={(log) => (
                        <LogEditor
                          profile={profile}
                          log={log}
                          days={logDays}
                          onCancel={() => setCorrecting(null)}
                          onDone={closeCorrect}
                        />
                      )}
                    />
                  )}
                  {s.status === 'missed' && <p className="muted">{t('plan.statusMissed')}</p>}
                  {s.status === 'accepted' && (
                    <div className="actions">
                      {link && (
                        <a className="btn" href={workoutHash(s.id)}>
                          {t(link)}
                          <span className="sr-only">
                            : {label.activity}, {label.day}
                          </span>
                        </a>
                      )}
                      {s.booking && !due && <BookingLink place={places?.find((p) => p.id === s.placeId)} />}
                      {s.booking && !due ? (
                        <button
                          type="button"
                          className="ghost"
                          aria-label={t('booking.cancelledLabel', { name: label.activity })}
                          onClick={() => void drop(s)}
                        >
                          {t('booking.cancelled')}
                        </button>
                      ) : due ? (
                        <>
                          <button
                            type="button"
                            aria-label={t('plan.doneLabel', label)}
                            onClick={() => void completeSession(db, s.id)}
                          >
                            {t('plan.done')}
                          </button>
                          <button
                            type="button"
                            className="ghost"
                            aria-label={t('plan.missedLabel', label)}
                            onClick={() => void (s.booking ? drop(s) : openReplan(s, 'missed'))}
                          >
                            {t('plan.missed')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="ghost"
                          aria-label={t('plan.moveLabel', label)}
                          onClick={() => void openReplan(s, 'moved')}
                        >
                          {t('plan.move')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="ghost"
                        aria-label={t('editor.editLabel', label)}
                        onClick={() => openEditor(s)}
                      >
                        {t('editor.edit')}
                      </button>
                      {!due && (
                        <button
                          type="button"
                          className="ghost"
                          aria-label={t('meet.askLabel', { ...label, what: t(meetKey(s)) })}
                          aria-expanded={asking === s.id}
                          onClick={() => openAsk(s.id)}
                        >
                          {t(meetKey(s))}
                        </button>
                      )}
                    </div>
                  )}
                  {asking === s.id && s.status === 'accepted' && (
                    <AskAlong
                      s={s}
                      profile={profile}
                      place={placeName(s.placeId)}
                      onClose={() => setAsking(null)}
                      onDone={(text, start) => {
                        setAsking(null);
                        // Agreed on another day: that day opens, with the session on it.
                        if (start) setPicked(start.slice(0, 10));
                        setMessage(text);
                      }}
                    />
                  )}
                  {editing !== null && editing !== 'new' && editing.id === s.id && (
                    <SessionEditor
                      profile={profile}
                      days={moveDays}
                      day={iso}
                      defaultTime={s.start.slice(11, 16)}
                      session={s}
                      onCancel={() => setEditing(null)}
                      onDone={closeEditor}
                    />
                  )}
                  {replanning?.session.id === s.id && (
                    <ReplanPanel
                      offers={replanning.offers}
                      others={replanning.others}
                      now={replanning.now}
                      onChoose={(o) => void choose(o)}
                      onCancel={() => setReplanning(null)}
                    />
                  )}
                </li>
              );
            })}
            {dayProposals.map(({ session: s }) => {
              const label = { activity: sessionName(s, lang), day: dayName(s.start) };
              return (
                <li key={s.id} className="session proposed">
                  <p className="step">{t('plan.proposed')}</p>
                  <SessionText s={s} name={label.activity} place={placeName(s.placeId)} lang={lang} />
                  <div className="actions">
                    <button type="button" aria-label={t('plan.acceptLabel', label)} onClick={() => void accept([s])}>
                      {t('plan.accept')}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      aria-label={t('plan.dismissLabel', label)}
                      onClick={() => dismiss(s.id)}
                    >
                      {t('plan.dismiss')}
                    </button>
                  </div>
                </li>
              );
            })}
            {daySnackProposals.map((s) => {
              const name = exerciseLibrary.find((e) => e.id === s.exerciseId)?.name[lang] ?? '';
              const label = { activity: name, day: dayName(s.on) };
              return (
                <li key={s.id} className="session proposed">
                  <p className="step">{t('plan.proposed')}</p>
                  <p className="session-title">
                    <strong>{t('snack.inWeek', { name })}</strong>
                  </p>
                  <p className="why">
                    {journey && t('snack.suggested', { journey: journey.journeyName[lang] })} {t('snack.what')}
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      aria-label={t('plan.acceptLabel', label)}
                      onClick={() => void acceptSnacks([s])}
                    >
                      {t('plan.accept')}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      aria-label={t('plan.dismissLabel', label)}
                      onClick={() => dismiss(s.id)}
                    >
                      {t('plan.dismiss')}
                    </button>
                  </div>
                </li>
              );
            })}
            {dayLogs.map((m) => (
              <li key={m.primary.id} className="session logged">
                <p className="session-title">
                  <strong>{sessionName(m.primary, lang)}</strong>{' '}
                  <span className="muted">
                    {t('plan.time', {
                      from: m.primary.start.slice(11, 16),
                      to: endTime(m.primary.start, m.primary.durationMin),
                    })}
                    <Km logs={m.logs} />
                  </span>
                </p>
                <p className="ok">{t('week.logged')}</p>
                <RecordedWith logs={m.logs} />
                <CorrectLog
                  log={m.logs.find(correctable)}
                  label={{ activity: sessionName(m.primary, lang), day: dayName(m.primary.start) }}
                  correcting={correcting}
                  onOpen={openCorrect}
                  editor={(log) => (
                    <LogEditor
                      profile={profile}
                      log={log}
                      days={logDays}
                      onCancel={() => setCorrecting(null)}
                      onDone={closeCorrect}
                    />
                  )}
                />
              </li>
            ))}
          </ul>
        )}
        {/* The usual times only steer the automatic planning: a suggestion works on any day (#286). */}
        {iso >= today && !held && !(pausedUntil && iso <= pausedUntil) && editing !== 'new' && (
          <TimeNowCard
            key={iso}
            profile={profile}
            weekStart={weekStart}
            nowIso={nowIso}
            date={iso}
            placeName={placeName}
            onTaken={setMessage}
          />
        )}
        {iso >= today &&
          (editing === 'new' ? (
            <SessionEditor
              profile={profile}
              days={editDays}
              day={iso}
              defaultTime={windows[0]?.from ?? '18:00'}
              onCancel={() => setEditing(null)}
              onDone={closeEditor}
            />
          ) : (
            <button type="button" className="add-session" onClick={() => openEditor('new')}>
              {t('editor.add')}
            </button>
          ))}
      </section>
    );
    return { d, iso, isToday, free: windows.length > 0 && !restDays.has(iso) && iso >= today, lines, panel };
  };
  const shownDays = days.map(weekDay);
  const dayText = (d: Date) => `${dayFmt.format(d)}, ${dateFmt.format(d)}: `;

  // What the goal in front asks for and the week still misses, one thing at a time (#339).
  const bars = barLogs && saved ? weekBars(profile, weekStart, today, { logs: barLogs, sessions: saved }) : [];
  const gap = past || held || pausedUntil || view !== 'me' ? undefined : gapOf(bars);
  const gapPart = gap && {
    id: gap.id as AimPart['id'],
    target: gap.target!,
    ...(gap.activityTypeId ? { activityTypeId: gap.activityTypeId } : {}),
    ...(gap.besides ? { besides: gap.besides } : {}),
  };
  const gapSport = activityCatalogue.find((a) => a.id === gap?.activityTypeId);
  const homeless = !!gapSport && !!places && ![undefined, ...places].some((p) => placeFits(gapSport, p));
  const unsure = gap && unsureOf(gap, saved ?? [], logs ?? [], profile, weekStart, today);
  const offered = proposals.some((p) => !!gap && serves(gap, p.session.activityTypeId));
  const effects = (x: DayLine): Effect[] => [
    ...(x.activityTypeId ? bringsOf(profile, x.activityTypeId) : []),
    ...(x.skill ? (['skill'] as const) : []),
  ];
  /** The row of a session: all variations of a sport share one. */
  const rowName = (s: PlannedSession) => {
    const activity = activityCatalogue.find((a) => a.id === s.activityTypeId);
    return activity ? recordName(activity)[lang] : sessionName(s, lang);
  };
  const ofLane = (name: string) => ({
    sessions: proposals.map((p) => p.session).filter((s) => rowName(s) === name),
    snacks: snackProposals.filter((s) => snackName(s, lang) === name),
  });
  const takeLane = async (name: string) => {
    const lane = ofLane(name);
    if (lane.sessions.length > 0) await accept(lane.sessions);
    if (lane.snacks.length > 0) await acceptSnacks(lane.snacks);
  };
  const dropLane = (name: string) => {
    const lane = ofLane(name);
    setDismissed(new Set([...dismissed, ...[...lane.sessions, ...lane.snacks].map((s) => s.id)]));
  };
  const otherWeek = !past && !held && !pausedUntil && view === 'me' && (
    <OtherWeekCard
      key={key}
      profile={profile}
      weekStart={weekStart}
      now={now}
      startOpen={askDifferent}
      onSaved={(text) => {
        void showPlan();
        setMessage(text);
      }}
    />
  );

  const sum = view === 'me' && logs && saved ? weekSumText(t, weekSum(profile, weekStart, today, logs, saved)) : '';

  return (
    <section aria-labelledby="week-title" className="stack">
      <div className="week-head">
        <div>
          <h2 id="week-title">{t('week.title', { week })}</h2>
          <p className="muted">{t('week.range', { from: dateFmt.format(days[0]!), to: dateFmt.format(days[6]!) })}</p>
        </div>
        <div role="group" aria-label={t('plan.weekSwitch')} className="week-nav">
          <button
            type="button"
            className="ghost icon"
            aria-label={t('week.prev')}
            onClick={() => switchWeek(offset - 1)}
          >
            <Arrow dir="prev" />
          </button>
          {offset !== 0 && (
            <button type="button" className="ghost" onClick={() => switchWeek(0)}>
              {t('plan.thisWeek')}
            </button>
          )}
          <button
            type="button"
            className="ghost icon"
            aria-label={t('plan.nextWeek')}
            onClick={() => switchWeek(offset + 1)}
          >
            <Arrow dir="next" />
          </button>
        </div>
      </div>

      <AimLine profile={profile} weekStart={weekStart} />

      {past ? (
        <>
          {sum && <p className="week-sum">{sum}</p>}
          <p className="muted">{t('week.past')}</p>
        </>
      ) : (
        <div className="plan-bar">
          {sum && <p className="week-sum">{sum}</p>}
          {/* Planning is the main action only while the week is empty; with open proposals, accepting them is (#220). */}
          <button
            type="button"
            className={proposed > 1 || planned.length > 0 ? 'ghost' : undefined}
            onClick={() => void showPlan()}
          >
            {planLabel}
          </button>
          {proposed > 1 && (
            <button type="button" onClick={() => void acceptAll()}>
              {t('plan.acceptAll')}
            </button>
          )}
        </div>
      )}

      {(people?.filter((p) => p.householdId === profile.householdId).length ?? 0) > 1 && (
        <div className="plan-bar">
          <Segmented
            label={t('household.toggle')}
            options={[
              { value: 'me' as const, text: t('household.me') },
              { value: 'household' as const, text: t('household.all') },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      )}
      {isoWeekday(now) === 7 && <WeekReview profile={profile} now={now} paused={Boolean(held || pausedUntil)} />}

      {askDifferent && otherWeek}

      <RestBanner profile={profile} now={now} resting={resting} />

      <p role="status" className="ok">
        {message}
      </p>

      {/* The answer to "suggest more", where the button is; what the plan adds to say stands below the days. */}
      {plan && (ideas.length > 0 || (proposed === 0 && notes.length === 0)) && (
        <p className="plan-answer">
          {ideas.length > 0
            ? `${t(
                unanswered
                  ? 'plan.ideasOpen'
                  : notes.some((n) => n.kind === 'goal-short')
                    ? 'plan.ideas'
                    : 'plan.ideasFull',
              )} ${ideas
                .map((s) => t('plan.idea', { day: dayName(s.start), name: sessionName(s, lang), count: s.durationMin }))
                .join(' ')}`
            : t(extras?.key === key && profile.game.weeklyMaxSessions === undefined ? 'plan.full' : 'plan.nothing')}
        </p>
      )}

      {!past && offset <= 1 && offset >= 0 && !held && !pausedUntil && view === 'me' && (
        <RoutineWaits key={`routine ${profile.id}`} profile={profile} today={today} onTaken={setMessage} />
      )}

      {gap && gapPart && !homeless && !offered && (
        <GapCard
          key={`${key} ${gap.id}`}
          profile={profile}
          weekStart={weekStart}
          nowIso={nowIso}
          part={gapPart}
          name={gapSport ? shortName(gapSport.name[lang]) : t(`aim.part.${gap.id as Effect}`)}
          onTake={(session) => void accept([session])}
          unsure={unsure}
          onDone={(s) => void completeSession(db, s.id)}
          onMissed={(s) => {
            pickDay(s.start.slice(0, 10));
            void (s.booking ? drop(s) : openReplan(s, 'missed'));
          }}
        />
      )}

      {view === 'household' ? (
        <HouseholdWeek profile={profile} days={days} today={today} />
      ) : (
        <>
          {theme === 'drum' ? (
            <>
              <WeekPads
                days={shownDays.map((x) => ({ ...x, short: shortDayFmt.format(x.d), long: dayText(x.d) }))}
                selected={selected}
                onPick={pickDay}
                effects={effects}
                helps={(x) =>
                  x.activityTypeId
                    ? helpsGoal(profile, bars, x.activityTypeId)
                    : !!x.skill && profile.aim?.kind === 'skill'
                }
                onTake={(name) => void takeLane(name)}
                onDrop={dropLane}
              />
              {shownDays.find((x) => x.iso === selected)?.panel()}
            </>
          ) : (
            <ol className="week-rows" aria-label={t('week.days')}>
              {shownDays.map(({ d, iso, isToday, lines, panel }) => (
                <li key={iso}>
                  <button
                    type="button"
                    className={isToday ? 'strip-day today' : 'strip-day'}
                    aria-pressed={iso === selected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => pickDay(iso)}
                  >
                    <span aria-hidden="true" className="strip-name">
                      {shortDayFmt.format(d)}
                    </span>
                    <span className="sr-only">{dayText(d)}</span>
                    <span className="strip-lines">
                      {lines.map((x, n) => (
                        <span key={n} className={`strip-line ${x.look}`}>
                          {x.name ? (
                            <span className="strip-text">
                              <span className="strip-title">{x.name}</span>
                              <span className="sr-only">, </span>
                              <span className="strip-info">{x.info}</span>
                            </span>
                          ) : (
                            <span className="strip-text">{x.text}</span>
                          )}
                          <DayMark look={x.look} />
                        </span>
                      ))}
                    </span>
                  </button>
                  {iso === selected && panel()}
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      {!askDifferent && otherWeek}

      {plan && (notes.length > 0 || offers.length > 0) && (
        <div className="card notes">
          <h3>{t('plan.notesTitle')}</h3>
          <ul>
            {notes.map((n) => (
              <li key={n.kind + (n.membershipId ?? '') + n.text.en}>
                {noteMembership(n.membershipId)}
                {n.text[lang]}
              </li>
            ))}
            {offers.map((o) => (
              <li key={o.ruleId}>{o.text[lang]}</li>
            ))}
          </ul>
        </div>
      )}

      {journey && !past && !held && !pausedUntil && (
        <WeekJourney
          focus={journey}
          planLabel={planLabel}
          weekStart={weekStart}
          sessions={sessions ?? []}
          suggested={
            plan
              ? snackProposals.length +
                proposals.filter((p) => p.session.workout?.exerciseIds.includes(journey.exerciseId)).length
              : undefined
          }
        />
      )}

      {sessions && logs && view === 'me' && (
        <BandWeek
          profile={profile}
          week={{ start: weekStart, end: toIsoDate(days[6]!) }}
          logs={logs}
          sessions={sessions}
        />
      )}

      {maybePlanned && (
        <RecordedCard
          key={answerKey(maybePlanned)}
          question={maybePlanned}
          onYes={() => setMessage(t('coachDone.saved'))}
          onNo={() => {
            rememberNo(answerKeys(maybePlanned));
            setJustLogged(new Set([...(justLogged ?? []), ...answerKeys(maybePlanned)]));
          }}
        />
      )}
      {!logging && (
        <div className="plan-bar">
          <button type="button" className="ghost" onClick={openLog}>
            {t('manualLog.open')}
          </button>
        </div>
      )}
      {logging && (
        <ManualLogForm
          profile={profile}
          days={logDays.length > 0 ? logDays : [today]}
          day={logDays.includes(selected) ? selected : logDays.at(-1)}
          onCancel={() => setLogging(false)}
          onDone={(text) => {
            setLogging(false);
            setMessage(text);
            setJustLogged(new Set(readAnswers()));
          }}
        />
      )}

      {checklist?.change && coachCard}

      <details className="today-more">
        <summary>{t('week.more')}</summary>
        <div className="stack">
          {!checklist?.change && coachCard}
          {view === 'me' && (
            <CoverageCard
              profile={profile}
              weekStart={weekStart}
              logs={logs ?? []}
              sessions={sessions ?? []}
              past={past}
            />
          )}
          {view === 'me' && !held && !pausedUntil && (
            <IntoCalendar
              profile={profile}
              key={key}
              sessions={planned.filter((s) => s.status === 'accepted' && s.start > nowIso)}
              short={snackEntries(snacks ?? [], profile.id, { from: weekStart, last: dayIsos.at(-1)!, nowIso }, lang)}
              placeName={placeName}
            />
          )}

          {!past && !isMix(profile.goals) && profile.hobbies.length > 0 && (
            <p className="small">
              <a href={meHash('sports')}>{t('mix.change')}</a>
            </p>
          )}

          {view === 'me' && <PasteInvite />}

          <p className="hint">{t('week.hint')}</p>
        </div>
      </details>
    </section>
  );
}

/** The day's forecast in one line, with the attribution Open-Meteo's licence asks for next to it. */
function DayWeather({ day, lang }: { day?: DailyWeather; lang: Lang }) {
  const { t } = useTranslation();
  if (!day) return null;
  const parts = [t(`weather.condition.${day.condition}`)];
  if (day.tempMaxC !== undefined && day.tempMinC !== undefined)
    parts.push(t('weather.temps', { max: Math.round(day.tempMaxC), min: Math.round(day.tempMinC) }));
  if (day.precipitationProbability !== undefined && day.precipitationProbability > 0)
    parts.push(t('weather.rainChance', { percent: Math.round(day.precipitationProbability) }));
  return (
    <p className="day-weather">
      <span>{parts.join(' · ')}</span>{' '}
      <a className="small" href={ATTRIBUTION.href} target="_blank" rel="noopener noreferrer">
        {ATTRIBUTION.text[lang]}
      </a>
    </p>
  );
}

/** "Korrigieren" for a session's log made in Weekbeat, and the log editor below it while it is open. */
function CorrectLog({
  log,
  label,
  correcting,
  onOpen,
  editor,
}: {
  log: LoggedActivity | undefined;
  label: { activity: string; day: string };
  correcting: string | null;
  onOpen: (logId: string) => void;
  editor: (log: LoggedActivity) => ReactNode;
}) {
  const { t } = useTranslation();
  if (!log) return null;
  if (correcting === log.id) return <>{editor(log)}</>;
  return (
    <div className="actions">
      <button
        type="button"
        className="ghost"
        aria-label={t('logEditor.openLabel', label)}
        onClick={() => onOpen(log.id)}
      >
        {t('logEditor.open')}
      </button>
    </div>
  );
}

function Arrow({ dir }: { dir: 'prev' | 'next' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path d={dir === 'prev' ? 'M11 3l-6 6 6 6' : 'M7 3l6 6-6 6'} stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}

function SessionText({ s, name, place, lang }: { s: PlannedSession; name: string; place?: string; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="session-title">
        <strong>{name}</strong>{' '}
        <span className="muted">
          {hasSetTime(s)
            ? t('plan.time', { from: s.start.slice(11, 16), to: endTime(s.start, s.durationMin) })
            : `${timeText(s, t)} · ${t('today.minutes', { count: s.durationMin })}`}
          {s.distanceKm !== undefined && ` · ${t('distance.km', { km: kmText(s.distanceKm, lang) })}`}
          {place ? ` · ${place}` : ''}
        </span>
      </p>
      {s.planDay?.note && <p className="plan-note">{s.planDay.note}</p>}
      {reasonText(s.why, lang) && <p className="why">{reasonText(s.why, lang)}</p>}
    </>
  );
}

/** The button to a friend: ask, note the answer, or change who comes. */
const meetKey = (s: PlannedSession) => (!s.meet ? 'meet.ask' : s.meet.asked ? 'meet.noteAnswer' : 'meet.change');

/** What to set in the Freeletics Coach for this week. Weekbeat sends nothing to Freeletics. */
function CoachCard({
  checklist,
  now,
  placeName,
}: {
  checklist: NonNullable<ReturnType<typeof coachChecklist>>;
  now: readonly number[];
  placeName: (id?: string) => string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage;
  const long = weekdayNames(lang);
  const short = weekdayNames(lang, 'short');
  const list = (days: readonly number[]) => days.map((d) => short[d - 1]).join(', ');
  const kind = (activityTypeId: string) =>
    t(activityTypeId === COACH_ACTIVITY.weighted ? 'coach.kinds.weighted' : 'coach.kinds.bodyweight');
  return (
    <section className="card coach" aria-labelledby="coach-title">
      <h3 id="coach-title">{t('coach.checklist.title', { name: COACH_NAME })}</h3>
      <p>
        {checklist.change
          ? now.length > 0
            ? t('coach.checklist.daysChange', { days: list(checklist.days), before: list(now) })
            : t('coach.checklist.days', { days: list(checklist.days) })
          : t('coach.checklist.daysSame', { days: list(checklist.days) })}
      </p>
      <ul>
        {checklist.sessions.map((s) => (
          <li key={`${s.day}-${s.activityTypeId}-${s.placeId ?? ''}`}>
            {t('coach.checklist.session', {
              day: long[s.day - 1],
              place: placeName(s.placeId) ?? t('coach.checklist.noPlace'),
              kind: kind(s.activityTypeId),
              min: s.durationMin,
            })}
          </li>
        ))}
      </ul>
      <p className="muted small">{t('coach.checklist.note')}</p>
    </section>
  );
}

/** "Garmin [device model]" under a session with Garmin data (Garmin API Brand Guidelines, #128). */
/** " · 18,2 km" next to a time, when one of the logs knows it. */
function Km({ logs }: { logs: readonly LoggedActivity[] }) {
  const { t, i18n } = useTranslation();
  const km = distanceOf(logs);
  if (km === undefined) return null;
  return <> · {t('distance.km', { km: kmText(km, (i18n.resolvedLanguage ?? 'de') as Lang) })}</>;
}

function RecordedWith({ logs }: { logs: readonly LoggedActivity[] }) {
  const { t } = useTranslation();
  const garmin = logs.find((l) => l.source === GARMIN_SOURCE);
  if (!garmin) return null;
  return <p className="muted small">{t('garmin.recordedWith', { device: garminAttribution(garmin.device) })}</p>;
}
