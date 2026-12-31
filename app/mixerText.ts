import type { TFunction } from 'i18next';
import { GAME_TUNING, MILESTONE_TUNING, isPaused, toIsoDate, type Lang, type Profile } from '../core/index.ts';
import { goalTitle } from './band.ts';
import { BIG_GOAL_HASH, goalName, goalWhen } from './bigGoal.ts';
import { challengeText } from './challengeText.ts';
import { COLLECT_HASH, amountText, collectName, collectSo } from './collect.ts';
import { kmText } from './distance.ts';
import { meHash } from './mePages.ts';
import type { Pad } from './mixer.ts';
import { pairBell, pairHalves, pairName } from './pairs.ts';
import { BLOCK_HASH, JOURNEY_HASH, RHYTHM_HASH } from './pathPages.ts';
import type { PathWorld } from './practiceData.ts';
import { rhythmLine } from './rhythmLine.ts';
import { ADVENTURE_HASH } from './storyData.ts';
import { TRACK_HASH } from './trackData.ts';

export interface PadText {
  title: string;
  /** Where it stands, in a few words. */
  sub?: string;
  about?: string;
  link?: { href: string; label: string };
}

export interface PadContext {
  t: TFunction;
  lang: Lang;
  dateText: (iso: string) => string;
  profile: Profile;
  world: PathWorld;
  today: string;
}

/** A pair that has just opened says so for a week. */
const weekAgo = (today: string) => {
  const d = new Date(`${today}T12:00`);
  d.setDate(d.getDate() - 7);
  return toIsoDate(d);
};

/** A pad of the mixer in words. */
export function padText(pad: Pad, { t, lang, dateText, profile, world, today }: PadContext): PadText {
  switch (pad.kind) {
    case 'sport': {
      const { done, planned } = pad;
      return {
        title: pad.strength ? t('activityCategories.strength') : (pad.name?.[lang] ?? t('mixer.any')),
        sub:
          done > 0
            ? t('mixer.done', { count: done })
            : planned > 0
              ? t('mixer.planned', { count: planned })
              : undefined,
        about: `${t('mixer.about.sport', { done, planned })} ${t('mixer.about.sportFrom')}`,
        link: { href: '#/woche', label: t('bigGoal.toWeek') },
      };
    }
    case 'mini':
      return {
        title: t('mixer.mini'),
        sub: pad.days > 0 ? t('mixer.days', { count: pad.days }) : undefined,
        about: t('mixer.about.mini'),
        link: { href: '#/', label: t('mixer.toToday') },
      };
    case 'long': {
      const km = pad.way && kmText(pad.way.km, lang);
      return {
        title: t('mixer.long'),
        sub: km && t('bigGoal.weekKm', { km }),
        about:
          pad.way?.kind === 'day'
            ? t('bigGoal.dayWeek')
            : t(!pad.way ? 'bigGoal.ask' : pad.way.kind === 'less' ? 'bigGoal.less' : 'bigGoal.nextLong', { km }),
        link: { href: BIG_GOAL_HASH, label: t('mixer.toBig') },
      };
    }
    case 'skill':
      return {
        title: pad.name[lang],
        sub:
          pad.step !== undefined
            ? t('today.stepOf', { n: pad.step, of: pad.of })
            : t(pad.fork ? 'mixer.fork' : 'mixer.finished'),
      };
    case 'block':
      return {
        title: t('practice.title'),
        sub: pad.name?.[lang],
        about: t('path.links.blockText'),
        link: { href: BLOCK_HASH, label: t('today.blockMore') },
      };
    case 'rhythm':
      return {
        title: pad.name[lang],
        sub: pad.weeks
          ? pad.weeks.n === undefined
            ? t('plans.over')
            : t('plans.week', { n: pad.weeks.n, count: pad.weeks.of })
          : t('mixer.routine'),
        about: [
          rhythmLine(t, lang, { world, profile, today }, pad.enrollment)?.text,
          pad.enrollment.coopId && t('path.coop.leaveNote'),
        ]
          .filter(Boolean)
          .join(' '),
        link: { href: RHYTHM_HASH, label: t(pad.weeks ? 'plans.open' : 'path.rhythm.open') },
      };
    case 'goal': {
      const { goal, done } = pad.progress;
      return {
        title: (pad.several && goalTitle(t, lang, goal)) || t('mixer.week'),
        sub: pad.paused
          ? t('mixer.paused')
          : t(`mixer.goal.${goal.kind}`, { done: kmText(Math.min(done, goal.target), lang), target: goal.target }),
        about: pad.paused ? t('game.paused') : t('mixer.about.goal'),
        link: { href: meHash('mix'), label: t('mixer.toGoals') },
      };
    }
    case 'big':
      return {
        title: goalName(pad.goal, lang),
        sub: goalWhen(t, pad.goal, today),
        about: t('mixer.about.big', { date: dateText(pad.goal.date) }),
        link: { href: BIG_GOAL_HASH, label: t('mixer.toBig') },
      };
    case 'collected': {
      const { goal, done, state } = pad.progress;
      return {
        title: collectName(t, lang, goal),
        sub:
          state === 'ahead' && goal.kind === 'year'
            ? t('mixer.fromYear', { year: goal.year })
            : t('mixer.soFar', { done: amountText(done, lang) }),
        about: `${collectSo(t, lang, goal, done)}. ${isPaused(profile, today) ? t('collect.paused') : t('mixer.about.collectOn')}`,
        link: { href: COLLECT_HASH, label: t('mixer.toCollect') },
      };
    }
    case 'step':
      return {
        title: pad.name[lang],
        sub: t('mixer.nextStep'),
        about: t('mixer.about.step'),
        link: { href: JOURNEY_HASH, label: t('journey.now.open') },
      };
    case 'fork':
      return {
        title: t('mixer.direction'),
        sub: t(pad.found ? 'mixer.found' : 'mixer.together'),
        about: pad.found
          ? t('journey.fork.choose')
          : t(pad.walking ? 'mixer.about.fork' : 'mixer.about.forkMissing', { name: pad.rhythm[lang] }),
        link: { href: JOURNEY_HASH, label: t('mixer.toSkill') },
      };
    case 'challenge':
      return {
        title: t('journey.challenge.title'),
        about: `${challengeText(t, pad.unit, pad.target)}. ${t('journey.challenge.ready')}`,
        link: { href: JOURNEY_HASH, label: t('mixer.toSkill') },
      };
    case 'find':
      return {
        title: pad.name?.[lang] ?? t('mixer.sound'),
        sub: t(`mixer.find.${pad.unit}`, { done: pad.done, target: pad.target }),
        about: `${t(`mixer.about.find.${pad.find}`)} ${t(`journey.finds.how.${pad.unit}`, { max: MILESTONE_TUNING[pad.unit].perDay })}`,
        link: { href: JOURNEY_HASH, label: t('mixer.toSkill') },
      };
    case 'pair': {
      const { state } = pad;
      const halves = pairHalves(t, state, pad.skill[lang]);
      return {
        title: pairName(t, state.pair.id),
        sub: t(state.openedOn ? 'mixer.found' : 'mixer.together'),
        about: state.openedOn
          ? `${state.openedOn > weekAgo(today) ? t('pairs.new') : t('pairs.on', { date: dateText(state.openedOn) })} ${pairBell(t, state.pair.id)}`
          : `${t('pairs.how')} ${halves.skill}. ${halves.weeks}.`,
        link: state.openedOn
          ? { href: TRACK_HASH, label: t('journey.challenge.hear') }
          : { href: JOURNEY_HASH, label: t('mixer.toSkill') },
      };
    }
    case 'story':
      return {
        title: pad.name[lang],
        sub: t('story.episode', { n: pad.episode, of: pad.of }),
        about: t(pad.ready ? 'mixer.about.storyReady' : 'mixer.about.story', { max: GAME_TUNING.storyScenesPerWeek }),
        link: { href: ADVENTURE_HASH, label: t('style.toStory') },
      };
    case 'learn':
      return { title: t('mixer.learn') };
    case 'aim':
      return { title: t('mixer.aim') };
  }
}
