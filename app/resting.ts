import { isAppointment, pausePeriods, type IsoDate, type PlannedSession, type Profile } from '../core/index.ts';

/**
 * Planned sessions on days the plan rests (pause mode or a health hold). They are only hidden, not changed: when the
 * pause ends earlier, what is still to come is simply there again. A booked class or a date with a friend stays, because it may have
 * to be cancelled, and so does everything that is done.
 */
export function restingCheck(profile: Profile, today: IsoDate): (s: PlannedSession) => boolean {
  const periods = pausePeriods(profile, today);
  return (s) => {
    const day = s.start.slice(0, 10);
    return (
      s.profileId === profile.id &&
      s.status === 'accepted' &&
      !isAppointment(s) &&
      periods.some((p) => p.from <= day && day <= p.to)
    );
  };
}
