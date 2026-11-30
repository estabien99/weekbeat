import { WORKOUT_TEMPLATES, type Lang, type PlannedSession } from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** What a planned session is called: a built-in workout by its own name, else its activity's name. */
export function sessionName(s: Pick<PlannedSession, 'activityTypeId' | 'workout'>, lang: Lang): string {
  const template = s.workout && WORKOUT_TEMPLATES.find((t) => t.id === s.workout!.templateId);
  if (template) return template.name[lang];
  return activityCatalogue.find((a) => a.id === s.activityTypeId)?.name[lang] ?? s.activityTypeId;
}
