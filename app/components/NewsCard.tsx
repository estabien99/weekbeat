import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, Profile } from '../../core/index.ts';
import { recordHint, recordText } from '../crate.ts';
import { crateWhy } from '../crateWhy.ts';
import { whyText } from '../crateWhyText.ts';
import { db } from '../db.ts';
import { localIso } from '../otherWeek.ts';
import { ME_HASH } from '../mePages.ts';
import { usePathWorld, type PathWorld } from '../practiceData.ts';
import { songName } from '../songName.ts';
import { useStory } from '../storyData.ts';
import { TRACK_HASH } from '../trackData.ts';
import { readSeen, recordHash, rememberSeen, weekNews, type WeekNews } from '../weekNews.ts';
import { StoryCard } from './StoryCard.tsx';
import { RecordCover } from './ui/RecordCover.tsx';
import { TrackCover } from './ui/TrackRings.tsx';

/** Something new on "Heute" (#288): one thing at a time, gone for the week once it was opened or put away. */
export function NewsCard({ profile, today }: { profile: Profile; today: string }) {
  const { t } = useTranslation();
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(readSeen()));
  const [away, setAway] = useState(false);
  const answer = useRef<HTMLParagraphElement>(null);
  const world = usePathWorld(profile);
  const story = useStory(profile);
  const data = useLiveQuery(async () => {
    const [household, runs, sets] = await Promise.all([
      db.households.get(profile.householdId),
      db.journeyRuns.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
    ]);
    return { gear: household?.gear, gameMode: household?.gameMode, runs, sets };
  }, [profile.id, profile.householdId]);
  // The button that was tapped is gone: go on at the answer.
  useEffect(() => {
    if (away) answer.current?.focus();
  }, [away]);
  if (!world || !data || story === undefined) return null;
  // One thing at a time: the next one waits for the next visit.
  if (away)
    return (
      <p ref={answer} className="muted" tabIndex={-1}>
        {t('news.away')}
      </p>
    );
  const news = weekNews({ profile, today, world, ...data, story, seen, now: localIso(new Date()) });
  const put = (key: string) => {
    rememberSeen(key);
    setSeen(new Set([...seen, key]));
    setAway(true);
  };
  return (
    <>
      {(!story || news?.kind === 'story') && profile.game.enabled && <StoryCard profile={profile} />}
      {news && news.kind !== 'story' && (
        <News news={news} profile={profile} today={today} world={world} onAway={() => put(news.key)} />
      )}
    </>
  );
}

function News({
  news,
  profile,
  today,
  world,
  onAway,
}: {
  news: Exclude<WeekNews, { kind: 'story' }>;
  profile: Profile;
  today: string;
  world: PathWorld;
  onAway: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const hint = news.kind === 'try' ? recordHint(news.record, profile, t, lang) : undefined;
  const why = news.kind === 'try' && whyText(crateWhy(news.record, { profile, today, world }), t, lang);
  const shown =
    news.kind === 'level'
      ? {
          title: t('news.level.title', { level: news.level }),
          text: t('news.level.text'),
          link: { href: ME_HASH, label: t('news.level.open') },
        }
      : news.kind === 'record'
        ? {
            title: t('news.record.title', { name: songName(t, news.song) }),
            text: t('news.record.text'),
            link: { href: TRACK_HASH, label: t('news.record.open') },
            cover: <TrackCover notes={news.song.track.notes} />,
          }
        : {
            title: recordText(news.record, t, lang).title,
            text: why
              ? `${why[0]!.toLocaleUpperCase(lang)}${why.slice(1)}.`
              : hint?.star
                ? hint.text
                : recordText(news.record, t, lang).does,
            link: { href: recordHash(news.record), label: t('news.try.open') },
            cover: <RecordCover record={news.record} />,
          };
  return (
    <section className="card news-card" aria-labelledby="news-title">
      {shown.cover}
      <div>
        <p className="eyebrow">{t(`news.${news.kind}.eyebrow`)}</p>
        <h3 id="news-title">{shown.title}</h3>
        <p className="muted">{shown.text}</p>
      </div>
      <div className="actions">
        <a className="btn" href={shown.link.href} onClick={() => rememberSeen(news.key)}>
          {shown.link.label}
        </a>
        <button type="button" className="ghost" onClick={onAway}>
          {t('news.close')}
        </button>
      </div>
    </section>
  );
}
