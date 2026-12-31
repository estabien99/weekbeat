import type { Exercise, Id, IsoDate, Profile } from '../core/index.ts';
import { exerciseLibrary } from '../exercises/index.ts';

/** How an idea is done; "Heute" says it, so a person at a desk or in a wheelchair sees at once what fits. */
export type SnackPlace = 'sitting' | 'standing' | 'floor';

export interface SnackIdea {
  exercise: Exercise;
  /** Not set for the person's own step: its how-to says it. */
  place?: SnackPlace;
}

/**
 * The ideas for one short exercise a day (#288), nothing to buy or fetch. Sitting, standing and on the floor take
 * turns, so whoever asks for another idea gets a different kind.
 */
const IDEAS: readonly (readonly [Id, SnackPlace])[] = [
  ['torso-rotation', 'sitting'],
  ['calf-raise', 'standing'],
  ['glute-bridge', 'floor'],
  ['self-resisted-curl', 'sitting'],
  ['arm-raises-tyi', 'standing'],
  ['bird-dog', 'floor'],
];

const byId = (id: Id) => exerciseLibrary.find((e) => e.id === id);
const seatedSport = (id: Id) => id === 'wheeling' || id.startsWith('wheelchair-');
const dayNumber = (d: IsoDate) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/**
 * Today's ideas, the first one for the day: the open step of the person's skill if there is one, with something easier
 * right after it when it does not move on (#372), then the list
 * from a start that moves on every day. With a wheelchair sport picked, only ideas for sitting.
 */
export function snackIdeas(
  profile: Pick<Profile, 'hobbies'>,
  today: IsoDate,
  own?: Exercise,
  easier: readonly Exercise[] = [],
): SnackIdea[] {
  const seated = profile.hobbies.some(seatedSport);
  const list = IDEAS.filter(([, place]) => !seated || place === 'sitting');
  const start = dayNumber(today) % list.length;
  const turned = [...list.slice(start), ...list.slice(0, start)].flatMap(([id, place]) => {
    const exercise = byId(id);
    return exercise && id !== own?.id && !easier.some((e) => e.id === id) ? [{ exercise, place }] : [];
  });
  return own ? [{ exercise: own }, ...easier.map((e) => ({ exercise: e })), ...turned] : turned;
}
