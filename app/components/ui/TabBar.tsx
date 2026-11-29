import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export type Tab = 'today' | 'week' | 'path' | 'me';

const TAB_HREF: Record<Tab, string> = { today: '#/', week: '#/woche', path: '#/pfad', me: '#/ich' };

/** Own simple line icons (no icon set from another app); decorative, the label names the tab. */
function TabIcon({ tab }: { tab: Tab }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: '0 0 22 22',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    'aria-hidden': true,
  };
  switch (tab) {
    case 'today':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="4" />
          <path d="M11 2v2M11 18v2M2 11h2M18 11h2M4.6 4.6l1.4 1.4M16 16l1.4 1.4M4.6 17.4 6 16M16 6l1.4-1.4" />
        </svg>
      );
    case 'week':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="16" height="14" rx="3" />
          <path d="M3 9h16M8 3v4M14 3v4" />
        </svg>
      );
    case 'path':
      return (
        <svg {...common}>
          <path d="M5 18c3-7 9-3 12-12" />
          <circle cx="5" cy="18" r="2" fill="currentColor" />
          <circle cx="17" cy="6" r="2" fill="currentColor" />
        </svg>
      );
    case 'me':
      return (
        <svg {...common}>
          <circle cx="11" cy="8" r="4" />
          <path d="M4 19c1-4 4-6 7-6s6 2 7 6" />
        </svg>
      );
  }
}

/**
 * Main navigation: a bottom tab bar on phones, a side rail from 900 px. While the bar is fixed at the bottom it
 * sets --nav-space to its height, so content and focused controls are never hidden behind it (WCAG 2.4.11).
 */
export function TabBar({ current }: { current: Tab }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty('--nav-space', getComputedStyle(el).position === 'fixed' ? `${el.offsetHeight}px` : '0px');
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--nav-space');
    };
  }, []);

  const tabs: Tab[] = ['today', 'week', 'path', 'me'];
  return (
    <nav className="tabbar" aria-label={t('nav.label')} ref={ref}>
      <ul>
        {tabs.map((tab) => (
          <li key={tab}>
            <a href={TAB_HREF[tab]} aria-current={tab === current ? 'page' : undefined}>
              <span className="tab-icon">
                <TabIcon tab={tab} />
              </span>
              {t(`nav.${tab}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
