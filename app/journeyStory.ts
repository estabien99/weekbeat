import type { TFunction } from 'i18next';
import type { Humour, JourneyStepProgress, Lang, MixChapter } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';
import { testAmount } from './journeyText.ts';
import type { SongOfJourney } from './journeySongs.ts';

export interface StoryChapter {
  title: string;
  /** What happened, from the person's own entries, then a light line. */
  text: string;
}

const LINES = { beat: 'finale.lines.beat', practise: 'finale.lines.practise' } as const;

/** A chapter of a finished journey's story (#139), told from its dates, days and tests. Same journey, same story. */
export function storyChapter(
  t: TFunction,
  lang: Lang,
  dateText: (iso: string) => string,
  humour: Humour,
  { journey, run }: Pick<SongOfJourney, 'journey' | 'run'>,
  { kind, part }: MixChapter,
): StoryChapter {
  if (kind === 'start' || !part) {
    return kind === 'start'
      ? {
          title: t('finale.start'),
          text: `${t('finale.startText', { date: dateText(run.startedOn) })} ${journey.summary[lang]}`,
        }
      : { title: t('finale.finale'), text: t('finale.finaleText') };
  }
  const { step } = part;
  const exercise = exerciseLibrary.find((e) => e.id === step.step.exerciseId)!;
  // One after the other, so two steps never share a line until all were used.
  const lines = t(LINES[step.step.goal.kind], { returnObjects: true }) as unknown as string[];
  return {
    title: exercise.name[lang],
    text: [
      fact(t, dateText, step, exercise, part.days),
      part.quiet ? t('finale.break') : '',
      step.known || humour === 'off' ? '' : lines[part.index % lines.length]!,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

function fact(
  t: TFunction,
  dateText: (iso: string) => string,
  step: JourneyStepProgress,
  exercise: Parameters<typeof testAmount>[1],
  days: number,
): string {
  if (step.known || !step.doneOn) return t('finale.known');
  const date = dateText(step.doneOn);
  return step.beat
    ? t('finale.beat', {
        date,
        from: testAmount(t, exercise, step.beat.from),
        to: testAmount(t, exercise, step.beat.to),
      })
    : t('finale.practised', { count: days, date });
}
