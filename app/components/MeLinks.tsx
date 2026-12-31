import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_LOOK,
  HOME_GEAR,
  OWN_PLAN,
  getAvailability,
  healthHold,
  isMix,
  toIsoDate,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { COACH_ID, answersOf } from '../../connectors/freeletics-coach/coach.ts';
import { AIM_HASH, QUESTIONS_HASH, aimTitle, leadingAim } from '../aim.ts';
import { db } from '../db.ts';
import { EXERCISES_HASH } from '../exerciseLibrary.ts';
import { humourOf } from '../humour.ts';
import { meHash } from '../mePages.ts';
import { providerName } from '../memberships.ts';
import { connectedText, goalText, listText, sessionsText, sportsText, timesText } from '../meValues.ts';
import { OWN_PLAN_HASH } from '../ownPlan.ts';
import { isUnnamed, who } from '../person.ts';
import { isPlain } from '../plain.ts';
import { useDateText } from '../useDateText.ts';

interface Row {
  href: string;
  title: string;
  /** What is chosen now, not what the page is about. */
  value: string;
  /** Nothing to choose here: the value only says what the page is for. */
  about?: true;
}

/** Everything to set, by topic, each row with what is chosen now; the pause comes first, it is needed in a hurry (#190). */
export function MeLinks({ profile, profiles }: { profile: Profile; profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const today = toIsoDate(new Date());
  const data = useLiveQuery(async () => {
    const [availability, household, places, memberships, programmes, connectors] = await Promise.all([
      getAvailability(db, profile.id),
      db.households.get(profile.householdId),
      db.places.toArray(),
      db.memberships.toArray(),
      db.programmes.where('profileId').equals(profile.id).toArray(),
      db.connectors.toArray(),
    ]);
    return { availability, household, places, memberships, programmes, connectors };
  }, [profile.id, profile.householdId]);
  if (!data) return null;

  const resting = profiles.flatMap((p) => {
    if (healthHold(p)) return [t('me.links.held', who(p))];
    return p.pausedUntil && p.pausedUntil >= today
      ? [t('me.links.paused', { ...who(p), date: date(p.pausedUntil) })]
      : [];
  });
  const aim = leadingAim(profile);
  const style = profile.style ?? (isMix(profile.goals) ? 'personal' : 'simple');
  const coach = data.programmes.find((p) => p.connectorId === COACH_ID);
  const plan = data.programmes.find((p) => p.connectorId === OWN_PLAN);
  const gear = HOME_GEAR.filter((g) => data.household?.gear?.includes(g));
  const look = profile.look ?? DEFAULT_LOOK;
  const plain = isPlain(profile);

  const groups: { id: string; title?: string; rows: Row[] }[] = [
    {
      id: 'health',
      rows: [
        {
          href: meHash('health'),
          title: t('health.title'),
          value: resting.length > 0 ? resting.join(' · ') : t('health.notPaused'),
        },
      ],
    },
    {
      id: 'training',
      title: isUnnamed(profile) ? t('me.groups.training') : t('me.groups.training_named', { name: profile.name }),
      rows: [
        {
          href: AIM_HASH,
          title: t('me.links.aim'),
          value: aim && aim.kind !== 'open' ? aimTitle(aim, profile, t, lang) : t('aim.open'),
        },
        {
          href: meHash('mix'),
          title: t('me.links.mix'),
          value: `${t(`style.${style}.name`)} · ${goalText(t, profile)}`,
        },
        { href: meHash('sports'), title: t('me.links.sports'), value: sportsText(t, lang, profile) },
        {
          href: meHash('times'),
          title: t('me.links.times'),
          value: timesText(t, lang, data.availability?.windows ?? [], profile.fixedDates?.length ?? 0),
        },
        { href: meHash('sessions'), title: t('me.links.sessions'), value: sessionsText(t, profile) },
        {
          href: meHash('coach'),
          title: t('me.links.coach'),
          value: coach ? t('me.value.coach', { count: answersOf(coach).daysPerWeek }) : t('me.value.notUsed'),
        },
        {
          href: OWN_PLAN_HASH,
          title: t('me.links.plan'),
          value: plan ? t('me.value.plan', { count: plan.typicalSessions.length }) : t('me.value.noPlan'),
        },
      ],
    },
    {
      id: 'places',
      title: t('me.groups.places'),
      rows: [
        {
          href: '#/orte',
          title: t('me.links.places'),
          value:
            data.places.length + data.memberships.length > 0
              ? listText(t, lang, [
                  ...data.places.map((p) => p.name),
                  ...data.memberships.map((m) => providerName(m.provider, t)),
                ])
              : t('me.value.noPlaces'),
        },
        {
          href: meHash('gear'),
          title: t('gear.title'),
          value:
            gear.length > 0
              ? listText(
                  t,
                  lang,
                  gear.map((g) => t(`gear.names.${g}`)),
                )
              : t('me.value.noGear'),
        },
      ],
    },
    {
      id: 'app',
      title: t('me.groups.app'),
      rows: [
        {
          href: meHash('look'),
          title: t('me.links.look'),
          value: `${t(`look.theme.${look.theme}`)} · ${t(`look.colour.${look.colour}`)}`,
        },
        {
          href: meHash('game'),
          title: t('me.links.game'),
          value: plain
            ? t('settings.game.plain.name')
            : `${t('settings.game.play.name')} · ${t('me.value.humour', { how: t(`humour.${humourOf(profile)}`) })}`,
        },
        {
          href: meHash('connect'),
          title: t('me.links.connect'),
          value: connectedText(t, lang, data.connectors, profile.id),
        },
        { href: meHash('data'), title: t('me.links.data'), value: lang === 'de' ? 'Deutsch' : 'English' },
      ],
    },
    {
      id: 'more',
      title: t('me.groups.more'),
      rows: [
        {
          href: meHash('people'),
          title: t('me.links.people'),
          value: profiles.every(isUnnamed)
            ? t('me.value.justYou')
            : listText(
                t,
                lang,
                profiles.map((p) => p.name),
              ),
        },
        { href: QUESTIONS_HASH, title: t('setup.again.rowTitle'), value: t('setup.again.row'), about: true },
        { href: EXERCISES_HASH, title: t('exercises.title'), value: t('me.links.exercisesText'), about: true },
      ],
    },
  ];
  return (
    <nav className="stack" aria-label={t('me.links.label')}>
      {groups.map((g) => (
        <section key={g.id} className="card settings-group" aria-labelledby={g.title && `settings-${g.id}`}>
          {g.title && <h3 id={`settings-${g.id}`}>{g.title}</h3>}
          <ul className="link-list path-links">
            {g.rows.map((r) => (
              <li key={r.href}>
                <a href={r.href} className={r.about && 'about'}>
                  <span>
                    <span className="settings-name">{r.title}</span> <span className="settings-value">{r.value}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
