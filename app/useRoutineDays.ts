import { useEffect, useState } from 'react';
import type { Id, IsoDate, PathStepGoal, Profile } from '../core/index.ts';
import { localDateTime } from './format.ts';
import type { PathWorld } from './practiceData.ts';
import { activitiesFor, suggestRoutineDays } from './routineDays.ts';
import { sportDay, type SportDay } from './sportDays.ts';

/** The sessions of a routine's step: the days the calendar suggests until the person picks others (#345). */
export function useRoutineDays(
  profile: Profile,
  today: IsoDate,
  goal: PathStepGoal | undefined,
  world: Pick<PathWorld, 'planned' | 'logs'>,
) {
  const [found, setFound] = useState<readonly SportDay[]>([]);
  const [on, setOn] = useState<readonly IsoDate[]>([]);
  const [touched, setTouched] = useState(false);
  const works = !!goal && activitiesFor(goal, profile).length > 0;
  const [looking, setLooking] = useState(works);
  useEffect(() => {
    if (!goal || !works) return undefined;
    let open = true;
    void suggestRoutineDays(profile, goal, world, today, localDateTime(new Date()))
      .then((days) => {
        if (!open) return;
        setFound(days);
        setOn(days.map((d) => d.on));
      })
      .finally(() => open && setLooking(false));
    return () => {
      open = false;
    };
    // Once when it is shown: a later change of the week must not pick days again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const activityTypeId: Id | undefined =
    found.find((d) => d.offer)?.offer?.session.activityTypeId ??
    (goal && works ? activitiesFor(goal, profile)[0]!.id : undefined);
  const missing = on.find((d) => !found.some((f) => f.on === d));
  useEffect(() => {
    if (!missing || !activityTypeId) return undefined;
    let open = true;
    void sportDay(profile, activityTypeId, missing, localDateTime(new Date())).then(
      (d) => open && setFound((f) => [...f, d]),
    );
    return () => {
      open = false;
    };
  }, [missing, profile, activityTypeId]);
  return {
    activityTypeId,
    on,
    pick: (days: readonly IsoDate[]) => {
      setTouched(true);
      setOn(days);
    },
    days: found.filter((f) => on.includes(f.on)).sort((a, b) => a.on.localeCompare(b.on)),
    busy: looking || missing !== undefined,
    suggested: !touched && on.length > 0,
  };
}
export type RoutineDays = ReturnType<typeof useRoutineDays>;
