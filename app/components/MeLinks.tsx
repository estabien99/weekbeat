import { useTranslation } from 'react-i18next';
import { healthHold, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { AIM_HASH, QUESTIONS_HASH } from '../aim.ts';
import { EXERCISES_HASH } from '../exerciseLibrary.ts';
import { localeOf } from '../format.ts';
import { meHash } from '../mePages.ts';
import { OWN_PLAN_HASH } from '../ownPlan.ts';
import { useDateText } from '../useDateText.ts';
import { who } from '../person.ts';

/** Everything to set, one line each with where it stands; the pause comes first, it is needed in a hurry (#190). */
export function MeLinks({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const date = useDateText();
  const locale = localeOf((i18n.resolvedLanguage ?? 'de') as Lang);
  const today = toIsoDate(new Date());
  const resting = profiles.flatMap((p) => {
    if (healthHold(p)) return [t('me.links.held', who(p))];
    return p.pausedUntil && p.pausedUntil >= today
      ? [t('me.links.paused', { ...who(p), date: date(p.pausedUntil) })]
      : [];
  });
  const links = [
    {
      href: meHash('health'),
      title: t('health.title'),
      text: resting.length > 0 ? resting.join(' · ') : t('health.notPaused'),
    },
    {
      href: meHash('people'),
      title: t('me.links.people'),
      text: new Intl.ListFormat(locale, { type: 'conjunction' }).format(profiles.map((p) => p.name)),
    },
    { href: AIM_HASH, title: t('aim.page'), text: t('aim.intro') },
    { href: QUESTIONS_HASH, title: t('setup.again.rowTitle'), text: t('setup.again.row') },
    { href: meHash('mix'), title: t('band.title'), text: t('me.links.mixText') },
    { href: OWN_PLAN_HASH, title: t('ownPlan.title'), text: t('ownPlan.linkText') },
    { href: '#/orte', title: t('nav.places'), text: t('me.links.placesText') },
    { href: EXERCISES_HASH, title: t('exercises.title'), text: t('me.links.exercisesText') },
    { href: meHash('gear'), title: t('gear.title'), text: t('gear.rowText') },
    { href: meHash('connect'), title: t('me.links.connect'), text: t('me.links.connectText') },
    { href: meHash('look'), title: t('me.links.look'), text: t('me.links.lookText') },
    { href: meHash('game'), title: t('me.links.game'), text: t('me.links.gameText') },
    { href: meHash('data'), title: t('me.links.data'), text: t('me.links.dataText') },
  ];
  return (
    <nav className="card" aria-label={t('me.links.label')}>
      <ul className="link-list path-links">
        {links.map((l) => (
          <li key={l.href}>
            <a href={l.href}>
              <span>
                {l.title} <span className="muted small">{l.text}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
