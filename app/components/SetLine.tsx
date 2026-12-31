import { useTranslation } from 'react-i18next';
import { type Aim, type Lang, type Profile } from '../../core/index.ts';
import { AIM_HASH, type AimFacts } from '../aim.ts';
import { isPlain } from '../plain.ts';
import { hasSetList, onStageNow, songName } from '../setList.ts';
import { SongPad } from './SetList.tsx';

/** The set list in one line under the goal, the same on every page (#347): a pad per song and what plays now. */
export function SetLine({
  aim,
  profile,
  today,
  weekStart,
  facts,
  offer,
}: {
  aim: Aim;
  profile: Profile;
  today: string;
  weekStart: string;
  facts: AimFacts;
  /** Says where the songs come from while there are none yet. */
  offer: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const words = isPlain(profile) ? 'plain' : 'music';
  if (!hasSetList(aim)) return null;
  if (!aim.songs?.length)
    return offer ? (
      <p className="set-offer">
        <a href={AIM_HASH}>{t(`setList.offer.${words}`)}</a>
      </p>
    ) : null;
  const { states, now, fresh } = onStageNow(aim, profile, today, weekStart, facts);
  const done = fresh.at(-1);
  return (
    <a className="set-line" href={AIM_HASH}>
      <span className="set-pads" aria-hidden="true">
        {states.map((s) => (
          <SongPad key={s.song.id} state={s} now={s === now} />
        ))}
      </span>
      <span>
        {done && (
          <strong className="set-fresh">{t('setList.fresh', { name: songName(done.song, aim, t, lang) })}</strong>
        )}
        <span>
          {now ? t(`setList.plays.${words}`, { name: songName(now.song, aim, t, lang) }) : t(`setList.all.${words}`)}
        </span>
        <span className="sr-only">
          {t('setList.count', { done: states.filter((s) => s.finished).length, count: states.length })}
        </span>
      </span>
    </a>
  );
}
