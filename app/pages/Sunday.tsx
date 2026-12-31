import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  acceptSessions,
  applyReplan,
  completeSession,
  gameEnabled,
  healthHold,
  isPaused,
  isoWeek,
  patternsOf,
  planSnacks,
  planWeek,
  setSessionStatus,
  toIsoDate,
  trackAlbums,
  type Lang,
  type NoteKind,
  type Pattern,
  type PlannedSession,
  type PlanNote,
  type Profile,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { OtherWeekCard } from '../components/OtherWeekCard.tsx';
import { IntoCalendar } from '../components/GoogleCalendarNote.tsx';
import { snackEntries } from '../snackEntries.ts';
import { PatternCard } from '../components/PatternCard.tsx';
import { RemixChoices } from '../components/RemixChoices.tsx';
import { Joke } from '../components/ui/Joke.tsx';
import { StepBars } from '../components/ui/StepBars.tsx';
import { TrackCover } from '../components/ui/TrackRings.tsx';
import { db } from '../db.ts';
import { endTime, localeOf, weekdayNames } from '../format.ts';
import { joke } from '../humour.ts';
import { loadPlanInput } from '../planInput.ts';
import { useRemix } from '../remixData.ts';
import { sessionName } from '../sessionName.ts';
import { songName } from '../songName.ts';
import { BIG_GOAL_HASH } from '../bigGoal.ts';
import { SUGGEST_HASH, songStory, weekChange, type WeekChange } from '../sunday.ts';
import { meHash } from '../mePages.ts';
import { useFreshWeather } from '../storms.ts';
import { mondayIso } from '../trackData.ts';
import { useTrackPlayer } from '../useTrackPlayer.ts';
import { reasonText } from '../reasonText.ts';

type Step = 'open' | 'song' | 'question' | 'next' | 'end';
type Question = { kind: 'remix' } | { kind: 'pattern'; pattern: Pattern };

interface Walk {
  steps: Step[];
  /** What was open when it started; answered ones stay in the list. */
  openIds: string[];
  question?: Question;
}

const pad = (n: number) => String(n).padStart(2, '0');
const nextDay = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00`);
  return toIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

/**
 * The week change (#191): one guided minute from the week that ends to the one that comes. Every step can be passed
 * over and nothing is saved without a tap.
 */
export function Sunday({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  // The minute it was opened: neither the steps nor the proposal move while somebody is reading.
  const [now] = useState(() => new Date());
  const weeks = weekChange(now);
  const rest = healthHold(profile) || isPaused(profile, toIsoDate(now));
  return (
    <section aria-labelledby="sunday-title" className="stack">
      <p>
        <a href="#/">‹ {t('nav.today')}</a>
      </p>
      {weeks && !rest ? (
        <Steps profile={profile} now={now} weeks={weeks} />
      ) : (
        <div className="page-head">
          <h2 id="sunday-title">{t('sunday.title')}</h2>
          <p className="muted">{t(rest ? 'sunday.resting' : 'sunday.notNow')}</p>
        </div>
      )}
    </section>
  );
}

function Steps({ profile, now, weeks }: { profile: Profile; now: Date; weeks: WeekChange }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const nowIso = `${toIsoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const heading = useRef<HTMLHeadingElement>(null);
  const [walk, setWalk] = useState<Walk | null>(null);
  const [index, setIndex] = useState(0);
  const remix = useRemix(profile, now);
  // Asked now, so the proposal two steps later knows the forecast.
  useFreshWeather(weeks.coming, nextDay(weeks.coming, 6), toIsoDate(now));
  const data = useLiveQuery(async () => {
    const [household, logs, planned, sets, places, snacks] = await Promise.all([
      db.households.get(profile.householdId),
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.places.toArray(),
      db.plannedSnacks.where('on').aboveOrEqual(weeks.coming).toArray(),
    ]);
    return {
      game: Boolean(household && gameEnabled(profile, household.gameMode)),
      logs,
      planned,
      sets,
      places,
      snacks,
    };
  }, [profile, weeks.coming]);

  // The steps are settled once, as soon as everything is loaded: answering must not make the current one vanish.
  if (!walk && data && remix) {
    const openIds = data.planned
      .filter((s) => s.status === 'accepted' && s.start >= weeks.closing && s.start <= nowIso)
      .filter((s) => s.start < weeks.coming)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((s) => s.id);
    const [pattern] = patternsOf({
      profile,
      weekStart: mondayIso(now),
      logs: data.logs,
      planned: data.planned,
    }).patterns;
    // The remix is due every few weeks only, so it goes first then.
    const question: Question | undefined =
      data.game && remix.due ? { kind: 'remix' } : pattern && { kind: 'pattern', pattern };
    setWalk({
      steps: [
        ...(openIds.length > 0 ? (['open'] as const) : []),
        'song',
        ...(question ? (['question'] as const) : []),
        'next',
        'end',
      ],
      openIds,
      ...(question ? { question } : {}),
    });
  }

  const step = walk?.steps[index];
  // A new step starts at its heading, for the eye and for screen readers; the first one is simply the page.
  useEffect(() => {
    if (index === 0) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [index]);

  if (!walk || !step || !data || !remix) return null;
  const count = walk.steps.length - 1;
  const onNext = () => setIndex(index + 1);
  const song = trackAlbums({ profileId: profile.id, weekStart: weeks.coming, catalogue: activityCatalogue, ...data })
    .flatMap((a) => a.songs)
    .find((s) => s.track.weekStart === weeks.closing);
  const head = (title: string, extra?: ReactNode) => (
    <div className="hero">
      {step !== 'end' && <StepBars n={index + 1} of={count} label={t('sunday.step', { n: index + 1, of: count })} />}
      <div>
        <p className="eyebrow">{t('sunday.title')}</p>
        <h2 id="sunday-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
      </div>
      {extra}
    </div>
  );

  switch (step) {
    case 'open': {
      const sessions = walk.openIds.flatMap((id) => data.planned.find((s) => s.id === id) ?? []);
      return (
        <>
          {head(t('sunday.catch.title'))}
          <OpenSessions sessions={sessions} lang={lang} />
          <div className="actions">
            <button
              type="button"
              className={sessions.some((s) => s.status === 'accepted') ? 'ghost' : undefined}
              onClick={onNext}
            >
              {t(sessions.some((s) => s.status === 'accepted') ? 'sunday.catch.later' : 'common.next')}
            </button>
          </div>
        </>
      );
    }
    case 'song': {
      const notes = song?.track.notes ?? [];
      const story = songStory(notes);
      return (
        <>
          {head(
            song && data.game ? songName(t, song) : t('sunday.song.title'),
            <p className="meta">
              {[
                t('track.week', { week: isoWeek(new Date(`${weeks.closing}T12:00`)).week }),
                song ? t('track.notes', { count: notes.length }) : t('track.empty'),
                song && data.game && t('track.bpm', { bpm: song.track.bpm }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>,
          )}
          <div className="card sunday-song">
            {song && data.game && <SongPlayer track={song.track} profileId={profile.id} />}
            <div className="stack">
              {song ? (
                <>
                  {story.loudest && data.game && (
                    <p>
                      {t('sunday.song.loudest', {
                        instrument: t(`track.instruments.${story.loudest}.name`),
                        what: t(`track.instruments.${story.loudest}.what`),
                      })}
                    </p>
                  )}
                  {story.fullest !== undefined && (
                    <p>{t('sunday.song.fullest', { day: weekdayNames(lang)[story.fullest] })}</p>
                  )}
                  {story.quiet > 0 && <p>{t('sunday.song.quiet', { count: story.quiet })}</p>}
                </>
              ) : (
                <p>{t('sunday.song.silent')}</p>
              )}
            </div>
          </div>
          <div className="actions">
            <button type="button" onClick={onNext}>
              {t('common.next')}
            </button>
          </div>
        </>
      );
    }
    case 'question':
      return walk.question!.kind === 'remix' ? (
        <>
          {head(t('remix.title'), <p>{t('remix.intro')}</p>)}
          <RemixChoices profile={profile} choices={remix.choices} now={now} onDone={onNext} />
        </>
      ) : (
        <>
          {head(t('sunday.question.title'))}
          <PatternQuestion profile={profile} pattern={walk.question!.pattern} now={now} onNext={onNext} />
        </>
      );
    case 'next':
      return (
        <>
          {head(t('sunday.next.title'))}
          <NextWeek profile={profile} coming={weeks.coming} nowIso={nowIso} lang={lang} onNext={onNext} />
        </>
      );
    case 'end':
      return (
        <>
          {head(t('sunday.end.title'))}
          <Joke text={joke(t, profile, 'sunday', isoWeek(now).week)} />
          <IntoCalendar
            profile={profile}
            sessions={data.planned.filter(
              (s) =>
                s.status === 'accepted' &&
                s.start >= weeks.coming &&
                s.start < nextDay(weeks.coming, 7) &&
                s.start > nowIso,
            )}
            short={snackEntries(
              data.snacks,
              profile.id,
              { from: weeks.coming, last: nextDay(weeks.coming, 6), nowIso },
              lang,
            )}
            placeName={(id) => data.places.find((p) => p.id === id)?.name}
          />
          <div className="actions">
            <a className="btn" href="#/">
              {t('sunday.end.today')}
            </a>
          </div>
        </>
      );
  }
}

/** Sessions nobody ticked: done, or not this time. Both are fine, and leaving them open is too. */
function OpenSessions({ sessions, lang }: { sessions: readonly PlannedSession[]; lang: Lang }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  const answer = async (s: PlannedSession, what: 'done' | 'missed' | 'accepted') => {
    if (what === 'done') await completeSession(db, s.id);
    else if (what === 'missed') await applyReplan(db, { replaces: s.id }, 'missed');
    else await setSessionStatus(db, s.id, 'accepted');
    setMessage(t(`sunday.catch.said.${what}`, { activity: sessionName(s, lang) }));
  };
  return (
    <div className="card">
      <p className="muted">{t('sunday.catch.text')}</p>
      <ul className="track-notes">
        {sessions.map((s) => {
          const activity = sessionName(s, lang);
          const day = dayFmt.format(new Date(`${s.start.slice(0, 10)}T12:00`));
          return (
            <li key={s.id}>
              <span className="track-note">
                <strong>{activity}</strong>
                <span className="muted">
                  {day}, {s.start.slice(11, 16)} · {t('today.minutes', { count: s.durationMin })}
                </span>
              </span>
              {s.status === 'done' ? (
                <span className="ok">{t('plan.statusDone')}</span>
              ) : (
                <div className="actions">
                  {s.status === 'accepted' && (
                    <button
                      type="button"
                      aria-label={t('sunday.catch.doneLabel', { activity, day })}
                      onClick={() => void answer(s, 'done')}
                    >
                      {t('sunday.catch.done')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ghost"
                    aria-label={t(s.status === 'accepted' ? 'sunday.catch.notLabel' : 'sunday.catch.undoLabel', {
                      activity,
                      day,
                    })}
                    onClick={() => void answer(s, s.status === 'accepted' ? 'missed' : 'accepted')}
                  >
                    {t(s.status === 'accepted' ? 'sunday.catch.not' : 'sunday.catch.undo')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" className="ok">
        {message}
      </p>
    </div>
  );
}

function SongPlayer({
  track,
  profileId,
}: {
  track: Parameters<ReturnType<typeof useTrackPlayer>['play']>[0];
  profileId: string;
}) {
  const { t } = useTranslation();
  const { playing, play, stop } = useTrackPlayer();
  return (
    <div className="stack">
      <TrackCover notes={track.notes} />
      <button
        type="button"
        className={playing ? 'ghost' : undefined}
        onClick={() => (playing ? stop() : play(track, { withPlanned: false, profileId }))}
      >
        {t(playing ? 'track.stop' : 'sunday.song.listen')}
      </button>
    </div>
  );
}

function PatternQuestion({
  profile,
  pattern,
  now,
  onNext,
}: {
  profile: Profile;
  pattern: Pattern;
  now: Date;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const [said, setSaid] = useState('');
  const status = useRef<HTMLParagraphElement>(null);
  // The card with the button is gone after an answer, so the message takes the focus.
  useEffect(() => {
    if (said) status.current?.focus();
  }, [said]);
  return (
    <>
      {!said && <PatternCard profile={profile} pattern={pattern} now={now} onAnswer={setSaid} />}
      <p role="status" className="ok" ref={status} tabIndex={-1}>
        {said}
      </p>
      <div className="actions">
        <button type="button" className={said ? undefined : 'ghost'} onClick={onNext}>
          {t(said ? 'common.next' : 'sunday.skip')}
        </button>
      </div>
    </>
  );
}

/** Most useful first: what keeps sessions out of the week, then what is only good to know. */
const NOTE_ORDER: NoteKind[] = [
  'no-activity',
  'no-duration',
  'no-distance',
  'no-place',
  'long-unknown',
  'dark',
  'check-in-limit',
  'goal-own',
  'goal-short',
  'skipped-often',
];
const rankOf = (n: PlanNote) => (NOTE_ORDER.indexOf(n.kind) + NOTE_ORDER.length + 1) % (NOTE_ORDER.length + 1);
/** Where the person can change it. */
const NOTE_LINKS: Partial<
  Record<NoteKind, ('times' | 'likes' | 'length' | 'round' | 'lights' | 'place' | 'longest' | 'goal')[]>
> = {
  'no-activity': ['likes'],
  'no-duration': ['length'],
  'no-distance': ['round'],
  'no-place': ['place'],
  'long-unknown': ['longest'],
  dark: ['times', 'lights'],
  'goal-short': ['times', 'goal'],
};
const NOTE_HREF = {
  times: meHash('times'),
  likes: meHash('sports'),
  length: meHash('sessions'),
  round: meHash('mix'),
  lights: meHash('sports'),
  place: '#/orte',
  longest: BIG_GOAL_HASH,
  goal: meHash('mix'),
} as const;

/** What stands in the coming week and what the planner proposes: take it, change it by hand, or leave it. */
function NextWeek({
  profile,
  coming,
  nowIso,
  lang,
  onNext,
}: {
  profile: Profile;
  coming: string;
  nowIso: string;
  lang: Lang;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  /** Shortened sessions the person wants at their usual length after all. */
  const [atUsual, setAtUsual] = useState<ReadonlySet<string>>(new Set());
  const data = useLiveQuery(async () => {
    const [input, plannedSnacks] = await Promise.all([loadPlanInput(coming, nowIso), db.plannedSnacks.toArray()]);
    const plan = planWeek(input);
    const end = nextDay(coming, 7);
    const standing = input.anchors.filter(
      (s) =>
        s.profileId === profile.id &&
        s.start >= coming &&
        s.start < end &&
        (s.status === 'accepted' || s.status === 'done'),
    );
    const known = new Set(input.anchors.map((s) => s.id));
    return {
      standing,
      proposals: plan.proposals.filter((p) => p.session.profileId === profile.id && !known.has(p.session.id)),
      snacks: plan.snacks.filter(
        (s) =>
          s.profileId === profile.id &&
          !plannedSnacks.some((x) => x.profileId === s.profileId && x.on === s.on && x.exerciseId === s.exerciseId),
      ),
      notes: plan.notes.filter((n) => n.profileId === profile.id),
      places: input.places,
    };
  }, [profile, coming, nowIso]);
  if (!data) return null;
  const { standing, proposals, snacks, places } = data;
  const usualOf = new Map(proposals.flatMap((p) => (p.usual ? [[p.session.id, p.usual] as const] : [])));
  const proposed = proposals.map((p) =>
    p.usual && atUsual.has(p.session.id) ? { ...p.session, ...p.usual } : p.session,
  );
  // One is enough. That a session is shorter stands in its own reason.
  const [note] = data.notes
    .filter((n) => n.kind !== 'skipped-often' || usualOf.size === 0)
    .sort((a, b) => rankOf(a) - rankOf(b));
  const fresh = proposed.length + snacks.length > 0;
  const days = weekdayNames(lang, 'short');
  const dayOf = (iso: string) => days[(new Date(`${iso.slice(0, 10)}T12:00`).getDay() + 6) % 7];
  const rows = [
    ...[...standing, ...proposed].map((s) => ({
      id: s.id,
      at: s.start,
      name: sessionName(s, lang),
      meta: [
        t('plan.time', { from: s.start.slice(11, 16), to: endTime(s.start, s.durationMin) }),
        places.find((p) => p.id === s.placeId)?.name,
      ]
        .filter(Boolean)
        .join(' · '),
      why: standing.includes(s) ? t('sunday.next.standing') : reasonText(s.why, lang),
      usual: usualOf.get(s.id)?.durationMin,
      short: proposals.find((p) => p.session.id === s.id)?.session.durationMin,
    })),
    ...snacks.map((s) => ({
      id: s.id,
      at: s.on,
      name: t('snack.inWeek', { name: exerciseLibrary.find((e) => e.id === s.exerciseId)?.name[lang] ?? '' }),
      meta: '',
      why: '',
      usual: undefined,
      short: undefined,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const take = async () => {
    setBusy(true);
    if (proposed.length > 0) await acceptSessions(db, proposed);
    if (snacks.length > 0) await planSnacks(db, profile.id, snacks);
    onNext();
  };
  return (
    <>
      <div className="card">
        {rows.length > 0 ? (
          <ul className="sunday-week">
            {rows.map((r) => (
              <li key={r.id}>
                <span className="sunday-day">{dayOf(r.at)}</span>
                <span className="track-note">
                  <strong>{r.name}</strong>
                  {r.meta && <span>{r.meta}</span>}
                  {r.why && <span className="muted small">{r.why}</span>}
                  {r.usual !== undefined && (
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        setAtUsual((on) => new Set(on.has(r.id) ? [...on].filter((id) => id !== r.id) : [...on, r.id]))
                      }
                    >
                      {t(atUsual.has(r.id) ? 'sunday.next.short' : 'sunday.next.usual', {
                        count: atUsual.has(r.id) ? r.short : r.usual,
                      })}
                      <span className="sr-only">: {r.name}</span>
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('sunday.next.empty')}</p>
        )}
      </div>
      {note && (
        <div className="card">
          <p>{note.text[lang]}</p>
          {NOTE_LINKS[note.kind] && (
            <div className="actions">
              {NOTE_LINKS[note.kind]!.map((k) => (
                <a key={k} className="btn" href={NOTE_HREF[k]}>
                  {t(`sunday.note.${k}`)}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
      <OtherWeekCard profile={profile} weekStart={coming} now={new Date()} onSaved={setSaved} />
      <p role="status" className="ok">
        {saved}
      </p>
      <div className="actions">
        {fresh && (
          <button type="button" disabled={busy} onClick={() => void take()}>
            {t('sunday.next.take')}
          </button>
        )}
        <a className="btn" href={SUGGEST_HASH}>
          {t('sunday.next.adjust')}
        </a>
        <button type="button" className={fresh ? 'ghost' : undefined} onClick={onNext}>
          {t(fresh ? 'sunday.skip' : 'common.next')}
        </button>
      </div>
    </>
  );
}
