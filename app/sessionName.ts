import { WORKOUT_TEMPLATES, type Lang, type PlannedSession } from '../core/index.ts';
import { COACH_ACTIVITY, meansOf } from '../connectors/freeletics-coach/coach.ts';
import i18n from './i18n/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';

/** What a planned session is called: a booked class as booked (#203), a day of the person's own plan by its name (#230), a built-in workout by its own name, a coach session by the coach app's (#155), else its activity's name. */
export function sessionName(
  s: Pick<PlannedSession, 'activityTypeId' | 'workout' | 'programmeId' | 'coachId' | 'booking' | 'planDay'>,
  lang: Lang,
): string {
  if (s.booking?.name) return s.booking.name;
  if (s.planDay) return s.planDay.name;
  const template = s.workout && WORKOUT_TEMPLATES.find((t) => t.id === s.workout!.templateId);
  if (template) return template.name[lang];
  if (meansOf(s) === 'coach') {
    return i18n.t(s.activityTypeId === COACH_ACTIVITY.weighted ? 'means.nameWeighted' : 'means.nameBodyweight', {
      lng: lang,
    });
  }
  return activityCatalogue.find((a) => a.id === s.activityTypeId)?.name[lang] ?? s.activityTypeId;
}
