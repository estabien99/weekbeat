import { useEffect, useState } from 'react';
import type { Id, IsoDate, PathStepGoal, Profile } from '../core/index.ts';
import { localDateTime } from './format.ts';
import type { PlanTurn } from './planTurn.ts';
import type { PathWorld } from './practiceData.ts';
import { activitiesFor, planWorkouts, standsFor, suggestPlanDays, suggestRoutineDays } from './routineDays.ts';
import { sportDay, type SportDay } from './sportDays.ts';

const NONE: readonly SportDay[] = [];

/** The sessions of a step: the days the calendar suggests until the person picks others (#345). */
export function useRoutineDays(
  profile: Profile,
  today: IsoDate,
  goal: PathStepGoal | undefined,
  world: Pick<PathWorld, 'planned' | 'logs'>,
  /** Only for a plan over a few weeks (#351): its sessions come with a workout. */
  turn?: PlanTurn,
  /** The person has just asked for it. */
  asked = false,
) {
  const [found, setFound] = useState<readonly SportDay[]>(NONE);
  const [on, setOn] = useState<readonly IsoDate[]>([]);
  const [touched, setTouched] = useState(false);
  /** The picked days with their workouts, and which days those were made for. */
  const [mixed, setMixed] = useState<{ key: string; days: readonly SportDay[] }>({ key: '', days: NONE });
  const works = !!goal && (turn ? !!standsFor(turn.step) : activitiesFor(goal, profile).length > 0);
  const [looking, setLooking] = useState(works);
  useEffect(() => {
    if (!goal || !works) return undefined;
    let open = true;
    const now = localDateTime(new Date());
    void (
      turn
        ? suggestPlanDays(profile, turn, world, today, now, asked)
        : suggestRoutineDays(profile, goal, world, today, now)
    )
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
    (goal && works ? (turn ? standsFor(turn.step) : activitiesFor(goal, profile)[0]!.id) : undefined);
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
  const days = found.filter((f) => on.includes(f.on)).sort((a, b) => a.on.localeCompare(b.on));
  const key = missing === undefined ? days.map((d) => d.on).join() : '';
  const mixes = !!turn && key !== '' && mixed.key !== key;
  useEffect(() => {
    if (!turn || !mixes) return undefined;
    let open = true;
    void planWorkouts(profile, turn, days, today, localDateTime(new Date())).then(
      (list) => open && setMixed({ key, days: list }),
    );
    return () => {
      open = false;
    };
    // The key says which days they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mixes]);
  return {
    activityTypeId,
    on,
    pick: (picked: readonly IsoDate[]) => {
      setTouched(true);
      setOn(picked);
    },
    days: turn ? (mixes || key === '' ? NONE : mixed.days) : days,
    busy: looking || missing !== undefined || mixes,
    suggested: !touched && on.length > 0,
  };
}
export type RoutineDays = ReturnType<typeof useRoutineDays>;
