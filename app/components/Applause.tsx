import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import type { FanId, IsoDate, Lang, Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { audienceOf, comment, dayNumber, newsOfToday } from '../audience.ts';
import { badgeLabel, loadBadgeData } from '../badges.ts';
import { joke } from '../humour.ts';
import { AUDIENCE_HASH } from '../mePages.ts';
import { isPlain } from '../plain.ts';
import { FanPicture } from './ui/FanPicture.tsx';

/** Fans on the picture at once; the rest stands further back. */
const IN_FRONT = 5;

function Says({ id, text }: { id: FanId; text: string }) {
  const { t } = useTranslation();
  return (
    <p className="fan-says">
      {text}
      <span>{t('fans.says', { name: t(`fans.who.${id}.name`), kind: t(`fans.who.${id}.kind`) })}</span>
    </p>
  );
}

/**
 * After a session (#395): a fan comments, and what the day brought is said here: the week's goal, who is new and new
 * badges. In the plain mode it is one line, with the audience off only the news. Gone the next day.
 */
export function Applause({ profile, today }: { profile: Profile; today: IsoDate }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const data = useLiveQuery(() => loadBadgeData(profile), [profile.householdId, profile.id]);
  const news = data && newsOfToday(profile, data, today);
  if (!news) return null;
  const activity = activityCatalogue.find((a) => a.id === news.activityTypeId)?.name[lang] ?? '';
  const says = comment(t, profile, news.fans, news.count, activity);
  if (isPlain(profile))
    return says ? (
      <div className="fan-line">
        <FanPicture id={says.id} />
        <p>{says.text}</p>
      </div>
    ) : null;
  if (!says && !news.goal && news.arrived.length + news.badges.length === 0) return null;

  // Whoever speaks and whoever is new stands in front.
  const first = new Set([says?.id, ...news.arrived.map((f) => f.id)]);
  const front = [...news.fans].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id))).slice(0, IN_FRONT);
  return (
    <section className="card applause" aria-labelledby="applause-title">
      <h3 id="applause-title">{t(news.goal ? 'fans.goal' : 'fans.applause')}</h3>
      {says && <Says {...says} />}
      {front.length > 0 && (
        <div className="crowd">
          {front.map((f) => (
            <FanPicture key={f.id} id={f.id} />
          ))}
        </div>
      )}
      {(news.arrived.length > 0 || news.badges.length > 0) && (
        <ul className="applause-news">
          {news.arrived.map((f) => (
            <li key={f.id}>
              <FanPicture id={f.id} />
              <p>
                <span className="eyebrow">{t('fans.new')}</span>
                <strong>
                  {t('fans.says', { name: t(`fans.who.${f.id}.name`), kind: t(`fans.who.${f.id}.kind`) })}
                </strong>
                <span>{t(`fans.who.${f.id}.about`)}</span>
              </p>
            </li>
          ))}
          {news.badges.map((b) => (
            <li key={b.key}>
              <span className="badge-mark" aria-hidden="true" />
              <p>
                <span className="eyebrow">{t('fans.badge')}</span>
                <strong>{badgeLabel(b, t, lang)}</strong>
              </p>
            </li>
          ))}
        </ul>
      )}
      {news.fans.length > 0 && <a href={AUDIENCE_HASH}>{t('fans.open')}</a>}
    </section>
  );
}

/** Somebody is glad about a day of rest: the cushion once it is there, else the houseplant. */
export function RestFan({ profile, today }: { profile: Profile; today: IsoDate }) {
  const { t } = useTranslation();
  const data = useLiveQuery(() => loadBadgeData(profile), [profile.householdId, profile.id]);
  const text = joke(t, profile, 'rest', dayNumber(today));
  if (!data || !text) return null;
  const knut = !isPlain(profile) && audienceOf(profile, data, today).some((f) => f.id === 'knut');
  const id = knut ? 'knut' : 'gerda';
  return (
    <div className="rest-fan">
      <FanPicture id={id} />
      <Says id={id} text={text} />
    </div>
  );
}
