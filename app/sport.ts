import {
  addHobby,
  goalCovers,
  saveActivityMix,
  type ActivityType,
  type Id,
  type MixAmount,
  type Profile,
} from '../core/index.ts';
import { activityCatalogue } from '../knowledge/index.ts';
import { db } from './db.ts';
import { leadOf, sameFamily } from './families.ts';
import type { Pad } from './mixer.ts';

/** How much of a sport the person wants. The planner weighs its next suggestions by it; the week stays as it is. */
export const SPORT_AMOUNTS = ['less', 'normal', 'more'] as const;
export type SportAmount = (typeof SPORT_AMOUNTS)[number];

const mixOf = (profile: Profile, id: Id) => profile.activityMix?.find((m) => m.activityTypeId === id)?.amount;

/** Liked, and not resting right now. */
export const playsSport = (profile: Profile, id: Id): boolean =>
  profile.hobbies.includes(id) && mixOf(profile, id) !== 'off';

export const amountOf = (profile: Profile, id: Id): SportAmount => {
  const amount = mixOf(profile, id);
  return amount === 'more' || amount === 'less' ? amount : 'normal';
};

/** Changes how much of some sports the person wants; all their other amounts stay. */
async function setAmounts(profile: Profile, to: ReadonlyMap<Id, MixAmount | 'normal'>): Promise<void> {
  await saveActivityMix(db, profile.id, {
    activityMix: [
      ...(profile.activityMix ?? []).filter((m) => !to.has(m.activityTypeId)),
      ...[...to].flatMap(([activityTypeId, amount]) => (amount === 'normal' ? [] : [{ activityTypeId, amount }])),
    ],
    ridesInDark: profile.ridesInDark ?? false,
  });
}

export const setAmount = (profile: Profile, id: Id, amount: SportAmount): Promise<void> =>
  setAmounts(
    profile,
    // All variations the person picked keep the same amount.
    new Map([id, ...profile.hobbies.filter((h) => sameFamily(h, id))].map((x) => [x, amount])),
  );

/** Strength is one pad on the stage, and so are the variations of any other sport. */
export const padOfSport = (activity: Pick<ActivityType, 'id' | 'category'>): string =>
  activity.category === 'strength' ? 'strength' : leadOf(activity.id);

/** Puts a sport on the stage and returns its pad. */
export async function plugSport(activity: ActivityType, amount: SportAmount, profile: Profile): Promise<string> {
  await addHobby(db, profile.id, activity.id);
  await setAmount(profile, activity.id, amount);
  return `sport:${padOfSport(activity)}`;
}

/** The sports of a pad the person picked themselves. */
export const ownSports = (pad: Pad, profile: Profile): ActivityType[] =>
  pad.kind === 'sport'
    ? activityCatalogue.filter((a) => pad.activityIds?.includes(a.id) && playsSport(profile, a.id))
    : [];

/** Lets a sport rest; it gives back how to undo that. What a goal is about stays: its goal would have nothing left. */
export function restSport(pad: Pad, profile: Profile): (() => Promise<() => Promise<void>>) | undefined {
  const own = ownSports(pad, profile);
  const wanted = own.some((a) =>
    profile.goals.some((g) => (g.activityTypeIds?.length || g.categories?.length) && goalCovers(g, a)),
  );
  if (own.length === 0 || wanted) return undefined;
  return async () => {
    await setAmounts(profile, new Map(own.map((a) => [a.id, 'off'])));
    return () => setAmounts(profile, new Map(own.map((a) => [a.id, amountOf(profile, a.id)])));
  };
}
