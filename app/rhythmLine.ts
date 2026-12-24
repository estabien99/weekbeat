import type { TFunction } from 'i18next';
import { pathById, pathProgress, type Lang, type PathEnrollment, type Profile } from '../core/index.ts';
import { pathInputFor, type PathWorld } from './practiceData.ts';

/** A weekly rhythm in one line: its name and where this week stands. */
export function rhythmLine(
  t: TFunction,
  lang: Lang,
  { world, profile, today }: { world: PathWorld; profile: Profile; today: string },
  enrollment: PathEnrollment | undefined,
): { name: string; text: string } | undefined {
  const path = enrollment && pathById(enrollment.pathId);
  if (!path) return undefined;
  const progress = pathProgress(pathInputFor(world, profile, enrollment, path, today));
  const now = progress.current !== undefined ? progress.steps[progress.current] : undefined;
  return {
    name: path.name[lang],
    text: !now
      ? t('path.finished')
      : now.thisWeek
        ? t(now.step.goal.kind === 'minutes' ? 'path.thisWeekMinutes' : 'path.thisWeek', now.thisWeek)
        : now.step.title[lang],
  };
}
