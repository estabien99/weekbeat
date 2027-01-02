import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getHousehold } from '../core/index.ts';
import { db } from './db.ts';
import { PwaPrompt } from './PwaPrompt.tsx';
import { TabBar, type Tab } from './components/ui/TabBar.tsx';
import { Imprint } from './pages/Imprint.tsx';
import { Me } from './pages/Me.tsx';
import { Settings } from './pages/Settings.tsx';
import { Mix } from './pages/Mix.tsx';
import { Patterns } from './pages/Patterns.tsx';
import { Remix } from './pages/Remix.tsx';
import { Path } from './pages/Path.tsx';
import { PathDetail, type PathPart } from './pages/PathDetail.tsx';
import { ExerciseDetail } from './pages/ExerciseDetail.tsx';
import { ExerciseSources } from './pages/ExerciseSources.tsx';
import { Exercises } from './pages/Exercises.tsx';
import { Places } from './pages/Places.tsx';
import { Privacy } from './pages/Privacy.tsx';
import { Setup } from './pages/Setup.tsx';
import { Sunday } from './pages/Sunday.tsx';
import { Today } from './pages/Today.tsx';
import { SeasonMix } from './pages/SeasonMix.tsx';
import { Invitation } from './pages/Invitation.tsx';
import { OwnPlan } from './pages/OwnPlan.tsx';
import { BigGoal } from './pages/BigGoal.tsx';
import { Collect } from './pages/Collect.tsx';
import { Song } from './pages/Song.tsx';
import { Track } from './pages/Track.tsx';
import { Weeks } from './pages/Weeks.tsx';
import { WeekView } from './pages/WeekView.tsx';
import { Workout } from './pages/Workout.tsx';
import { keepStorage } from './persistStorage.ts';
import { useActiveProfile } from './useActiveProfile.ts';
import { EXERCISES_HASH, SOURCES_HASH, exerciseIdFromHash } from './exerciseLibrary.ts';
import { SONG_HASH, runIdFromMixHash } from './journeySongs.ts';
import { ADVENTURE_HASH } from './storyData.ts';
import { Adventure } from './pages/Adventure.tsx';
import { AUDIENCE_HASH, ME_HASH, isSettingsHash, mePartFromHash } from './mePages.ts';
import { PATH_HASH, isBlockHash, isJourneyHash, isPathHash, isRhythmHash, pathIdFromHash } from './pathPages.ts';
import { PATTERNS_HASH, REMIX_HASH } from './patternText.ts';
import { seasonFromHash } from './seasonMix.ts';
import { AIM_HASH, QUESTIONS_HASH } from './aim.ts';
import { AimPage } from './pages/AimPage.tsx';
import { Questions } from './pages/Questions.tsx';
import { askFromHash, dayFromHash } from './askHash.ts';
import { OTHER_HASH, SUGGEST_HASH, SUNDAY_HASH } from './sunday.ts';
import { TRACK_HASH } from './trackData.ts';
import { workoutIdFromHash } from './workout.ts';
import { finishGoogle, watchGoogle } from './googleCalendar.ts';
import { autoSyncGarmin, finishConnect } from './garmin.ts';
import { INVITE_HASH } from './invite.ts';
import { OWN_PLAN_HASH } from './ownPlan.ts';
import { BIG_GOAL_HASH } from './bigGoal.ts';
import { WEEKS_HASH } from './weeksPage.ts';
import { COLLECT_HASH, NUMBER_HASH, YEAR_HASH } from './collect.ts';
import { applyLook } from './look.ts';
import { useKeepFocus } from './keepFocus.ts';
import { useHomeAssistant } from './useHomeAssistant.ts';

type Page =
  | Tab
  | PathPart
  | 'settings'
  | 'places'
  | 'ownPlan'
  | 'weeks'
  | 'invite'
  | 'privacy'
  | 'imprint'
  | 'exercises'
  | 'exercise'
  | 'exerciseSources'
  | 'workout'
  | 'sunday'
  | 'track'
  | 'patterns'
  | 'remix'
  | 'song'
  | 'bigGoal'
  | 'collect'
  | 'adventure'
  | 'mix'
  | 'season'
  | 'aim'
  | 'questions';

const PAGES: Record<string, Page> = {
  '#/woche': 'week',
  [SUGGEST_HASH]: 'week',
  [OTHER_HASH]: 'week',
  [SUNDAY_HASH]: 'sunday',
  [PATH_HASH]: 'path',
  [TRACK_HASH]: 'track',
  [PATTERNS_HASH]: 'patterns',
  [REMIX_HASH]: 'remix',
  [SONG_HASH]: 'song',
  [BIG_GOAL_HASH]: 'bigGoal',
  [COLLECT_HASH]: 'collect',
  [YEAR_HASH]: 'collect',
  [NUMBER_HASH]: 'collect',
  [ADVENTURE_HASH]: 'adventure',
  [ME_HASH]: 'me',
  [AUDIENCE_HASH]: 'me',
  [WEEKS_HASH]: 'weeks',
  '#/orte': 'places',
  [OWN_PLAN_HASH]: 'ownPlan',
  '#/datenschutz': 'privacy',
  '#/impressum': 'imprint',
  [EXERCISES_HASH]: 'exercises',
  [SOURCES_HASH]: 'exerciseSources',
};

function pageFromHash(hash: string): Page {
  if (hash.startsWith(INVITE_HASH)) return 'invite';
  if (isBlockHash(hash)) return 'block';
  if (isJourneyHash(hash)) return 'journey';
  if (isRhythmHash(hash)) return 'rhythm';
  if (isPathHash(hash)) return 'path';
  if (hash === AIM_HASH) return 'aim';
  if (hash === QUESTIONS_HASH) return 'questions';
  if (askFromHash(hash)) return 'week';
  if (runIdFromMixHash(hash)) return 'mix';
  if (seasonFromHash(hash)) return 'season';
  if (isSettingsHash(hash)) return 'me';
  if (mePartFromHash(hash)) return 'settings';
  if (dayFromHash(hash)) return 'week';
  return PAGES[hash] ?? (exerciseIdFromHash(hash) ? 'exercise' : workoutIdFromHash(hash) ? 'workout' : 'today');
}

const TABS: readonly Page[] = ['today', 'week', 'path', 'me'];
const PATH_PAGES: readonly Page[] = [
  'track',
  'patterns',
  'remix',
  'song',
  'bigGoal',
  'collect',
  'adventure',
  'mix',
  'season',
  'journey',
  'rhythm',
  'block',
];
/** Which tab is current; a workout and the week change belong to "Heute", the pages behind the Pfad to "Pfad", other sub-pages to "Ich". */
const tabOf = (page: Page): Tab =>
  TABS.includes(page)
    ? (page as Tab)
    : page === 'workout' || page === 'sunday'
      ? 'today'
      : page === 'invite'
        ? 'week'
        : PATH_PAGES.includes(page)
          ? 'path'
          : 'me';

export function App() {
  const { t } = useTranslation();
  // null = checked, no household yet; undefined = still loading.
  const household = useLiveQuery(async () => (await getHousehold(db)) ?? null, []);
  const { profiles, active, select } = useActiveProfile();
  // The whole hash, so moving from one exercise to another (easier/harder links) re-renders.
  const [hash, setHash] = useState(() => location.hash);
  const page = pageFromHash(hash);
  // Keeps the setup on screen while it saves and shows the self-check result, after the household exists.
  const [setupActive, setSetupActive] = useState(false);

  useEffect(() => {
    const onHash = () => setHash(location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Back from signing in at intervals.icu (#128): finish it and show the settings (replaceState fires no hashchange).
  useEffect(() => {
    void finishConnect().then((r) => {
      if (r.kind !== 'none') setHash(location.hash);
      // After a sign-in the settings card fetches and says what came.
      else void autoSyncGarmin(new Date());
    });
    const onShow = () => {
      if (document.visibilityState === 'visible') void autoSyncGarmin(new Date());
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);

  // Back from signing in at Google (#317), then the calendar follows the plan while the app is open.
  useEffect(() => {
    void finishGoogle(new Date()).then((r) => {
      if (r.kind !== 'none') setHash(location.hash);
    });
    return watchGoogle();
  }, []);

  const look = active?.look;
  useEffect(() => {
    if (active) applyLook(look);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the look of the person shown, not every change to them
  }, [active?.id, look?.theme, look?.colour, look?.fixed]);

  // Once there is something to lose, ask the browser to keep it.
  const hasData = Boolean(household);
  useEffect(() => {
    if (hasData) void keepStorage();
  }, [hasData]);

  const ready = household !== undefined && profiles !== undefined;
  const inSetup = ready && (household === null || setupActive);

  // WCAG 2.2 2.4.2 Page Titled: each view names itself in the browser tab and for screen readers.
  useEffect(() => {
    const name: Record<Page, string> = {
      today: t('nav.today'),
      week: t('nav.week'),
      path: t('nav.path'),
      adventure: t('story.title'),
      me: t('nav.me'),
      // The settings pages belong to "Ich" and say what they are about in their heading.
      settings: t('nav.me'),
      places: t('nav.places'),
      ownPlan: t('ownPlan.title'),
      weeks: t('weeks.title'),
      invite: t('meet.inviteTitle'),
      privacy: t('privacy.title'),
      imprint: t('imprint.title'),
      exercises: t('exercises.title'),
      // The detail page names the tab after the exercise itself.
      exercise: t('exercises.title'),
      exerciseSources: t('exercises.sources.title'),
      workout: t('workout.title'),
      sunday: t('sunday.title'),
      track: t('track.title'),
      patterns: t('patterns.title'),
      remix: t('remix.title'),
      song: t('song.title'),
      bigGoal: t('bigGoal.title'),
      collect: t('collect.title'),
      mix: t('finale.title'),
      season: t('season.title'),
      journey: t('journey.title'),
      rhythm: t('path.rhythm.title'),
      block: t('practice.title'),
      aim: t('aim.page'),
      questions: t('setup.again.title'),
    };
    // Detail pages name the tab after their own content.
    if ((page === 'exercise' || page === 'workout') && !inSetup) return;
    document.title =
      inSetup && page !== 'privacy' && page !== 'imprint' && page !== 'invite'
        ? t('setup.title')
        : t('app.pageTitle', { page: name[page] });
  }, [t, page, inSetup]);

  useKeepFocus();
  useHomeAssistant();

  const showNav = Boolean(household) && !setupActive;

  return (
    <div className={showNav ? 'app-shell' : undefined}>
      {showNav && <TabBar current={tabOf(page)} />}
      <div>
        <header className="top">
          <div>
            <h1>{t('app.name')}</h1>
            {!showNav && <p className="muted">{t('app.tagline')}</p>}
          </div>
          {household && profiles && profiles.length > 1 && active && (
            <label className="switcher">
              <span className="sr-only">{t('nav.person')}</span>
              <select value={active.id} onChange={(e) => select(e.target.value)} aria-label={t('nav.person')}>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>

        <main>
          {page === 'privacy' ? (
            // Readable before setup too: people should see it before they enter anything.
            <Privacy />
          ) : page === 'imprint' ? (
            <Imprint />
          ) : !ready ? null : page === 'invite' && !setupActive ? (
            // A friend's link opens before any setup.
            <Invitation key={hash} hash={hash} profile={household ? active : undefined} />
          ) : household === null || setupActive ? (
            <Setup
              onStart={() => setSetupActive(true)}
              onDone={(id, target = '#/') => {
                select(id);
                setSetupActive(false);
                // The first week is planned and accepted in the setup: everyone starts on "Heute" (#220), or adds what they have first.
                location.hash = target;
              }}
            />
          ) : page === 'me' ? (
            <Me profiles={profiles} active={active} settings={isSettingsHash(hash)} />
          ) : page === 'settings' && active ? (
            <Settings key={hash} part={mePartFromHash(hash)!} profiles={profiles} active={active} onSelect={select} />
          ) : page === 'exercises' ? (
            <Exercises activeId={active?.id} />
          ) : page === 'exercise' ? (
            <ExerciseDetail key={hash} exerciseId={exerciseIdFromHash(hash) ?? ''} activeId={active?.id} />
          ) : page === 'workout' ? (
            <Workout key={hash} sessionId={workoutIdFromHash(hash) ?? ''} />
          ) : page === 'exerciseSources' ? (
            <ExerciseSources />
          ) : page === 'ownPlan' && active ? (
            <OwnPlan key={active.id} profile={active} />
          ) : page === 'weeks' && active ? (
            <Weeks key={active.id} profile={active} />
          ) : page === 'aim' && active ? (
            <AimPage key={active.id} profile={active} />
          ) : page === 'questions' && active ? (
            <Questions key={active.id} profile={active} />
          ) : page === 'places' && active ? (
            <Places profiles={profiles} activeId={active.id} />
          ) : !active ? null : page === 'week' ? (
            <WeekView
              key={askFromHash(hash) || dayFromHash(hash) ? hash : 'week'}
              profile={active}
              suggest={hash === SUGGEST_HASH}
              different={hash === OTHER_HASH}
              ask={askFromHash(hash)}
              day={dayFromHash(hash)}
            />
          ) : page === 'sunday' ? (
            <Sunday key={active.id} profile={active} />
          ) : page === 'path' ? (
            <Path key={`${active.id} ${hash}`} profile={active} startWith={pathIdFromHash(hash)} />
          ) : page === 'bigGoal' ? (
            <BigGoal key={active.id} profile={active} />
          ) : page === 'collect' ? (
            <Collect key={`${active.id} ${hash}`} profile={active} hash={hash} />
          ) : page === 'track' ? (
            <Track key={active.id} profile={active} />
          ) : page === 'patterns' ? (
            <Patterns key={active.id} profile={active} />
          ) : page === 'remix' ? (
            <Remix key={active.id} profile={active} />
          ) : page === 'adventure' ? (
            <Adventure key={active.id} profile={active} />
          ) : page === 'song' ? (
            <Song key={active.id} profile={active} />
          ) : page === 'mix' ? (
            <Mix key={`${active.id}${hash}`} profile={active} runId={runIdFromMixHash(hash)} />
          ) : page === 'season' ? (
            <SeasonMix key={`${active.id}${hash}`} profile={active} season={seasonFromHash(hash)} />
          ) : page === 'journey' || page === 'rhythm' || page === 'block' ? (
            <PathDetail key={`${active.id}${page}`} profile={active} part={page} startWith={pathIdFromHash(hash)} />
          ) : (
            <Today profile={active} />
          )}
        </main>

        <footer className="muted">
          <p>{t('footer.disclaimer')}</p>
          <a className="footer-link" href="#/datenschutz" aria-current={page === 'privacy' ? 'page' : undefined}>
            {t('privacy.link')}
          </a>
          <a className="footer-link" href="#/impressum" aria-current={page === 'imprint' ? 'page' : undefined}>
            {t('imprint.link')}
          </a>
        </footer>
      </div>
      <PwaPrompt />
    </div>
  );
}
