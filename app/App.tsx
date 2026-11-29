import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getHousehold } from '../core/index.ts';
import { db } from './db.ts';
import { PwaPrompt } from './PwaPrompt.tsx';
import { TabBar, type Tab } from './components/ui/TabBar.tsx';
import { Imprint } from './pages/Imprint.tsx';
import { Me } from './pages/Me.tsx';
import { Path } from './pages/Path.tsx';
import { Places } from './pages/Places.tsx';
import { Privacy } from './pages/Privacy.tsx';
import { Setup } from './pages/Setup.tsx';
import { Today } from './pages/Today.tsx';
import { WeekView } from './pages/WeekView.tsx';
import { useActiveProfile } from './useActiveProfile.ts';

type Page = Tab | 'places' | 'privacy' | 'imprint';

const PAGES: Record<string, Page> = {
  '#/woche': 'week',
  '#/pfad': 'path',
  '#/ich': 'me',
  // Older links to the settings page.
  '#/einstellungen': 'me',
  '#/orte': 'places',
  '#/datenschutz': 'privacy',
  '#/impressum': 'imprint',
};

function pageFromHash(): Page {
  return PAGES[location.hash] ?? 'today';
}

/** Which tab is current; sub-pages belong to "Ich". */
const tabOf = (page: Page): Tab => (page === 'places' || page === 'privacy' || page === 'imprint' ? 'me' : page);

export function App() {
  const { t } = useTranslation();
  // null = checked, no household yet; undefined = still loading.
  const household = useLiveQuery(async () => (await getHousehold(db)) ?? null, []);
  const { profiles, active, select } = useActiveProfile();
  const [page, setPage] = useState<Page>(pageFromHash);
  // Keeps the setup on screen while it saves and shows the self-check result, after the household exists.
  const [setupActive, setSetupActive] = useState(false);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const ready = household !== undefined && profiles !== undefined;
  const inSetup = ready && (household === null || setupActive);

  // WCAG 2.2 2.4.2 Page Titled: each view names itself in the browser tab and for screen readers.
  useEffect(() => {
    const name: Record<Page, string> = {
      today: t('nav.today'),
      week: t('nav.week'),
      path: t('nav.path'),
      me: t('nav.me'),
      places: t('nav.places'),
      privacy: t('privacy.title'),
      imprint: t('imprint.title'),
    };
    document.title =
      inSetup && page !== 'privacy' && page !== 'imprint' ? t('setup.title') : t('app.pageTitle', { page: name[page] });
  }, [t, page, inSetup]);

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
          ) : !ready ? null : household === null || setupActive ? (
            <Setup
              onStart={() => setSetupActive(true)}
              onDone={(id) => {
                select(id);
                setSetupActive(false);
                // The first week is planned and accepted in the setup: start on "Heute".
                location.hash = '#/';
              }}
            />
          ) : page === 'me' ? (
            <Me profiles={profiles} />
          ) : page === 'places' && active ? (
            <Places profiles={profiles} activeId={active.id} />
          ) : !active ? null : page === 'week' ? (
            <WeekView profile={active} />
          ) : page === 'path' ? (
            <Path profile={active} />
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
