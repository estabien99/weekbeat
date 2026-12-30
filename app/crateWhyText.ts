import type { TFunction } from 'i18next';
import type { Lang } from '../core/index.ts';
import type { CrateWhy } from './crateWhy.ts';
import { localeOf } from './format.ts';
import { shortName } from './shortName.ts';
import { sessionName } from './sessionName.ts';

/** The reason in a few words. */
export function whyText(why: CrateWhy | undefined, t: TFunction, lang: Lang): string | undefined {
  if (!why) return undefined;
  if (why.kind === 'part')
    return t(why.open ? 'crate.why.open' : 'crate.why.part', { part: t(`aim.part.${why.part as 'strength'}`) });
  if (why.kind === 'trains') return t('crate.why.trains', { part: t(`aim.part.${why.part as 'strength'}`) });
  const name = why.session ? shortName(sessionName(why.session, lang)) : shortName(why.activity.name[lang]);
  if (!why.session) return t(why.aim ? 'crate.why.aim' : 'crate.goesWith', { name });
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' });
  return t('crate.why.planned', { name, day: day.format(new Date(`${why.session.start.slice(0, 10)}T12:00`)) });
}
