import {
  getHousehold,
  isMix,
  setStyle,
  type Id,
  type IsoDate,
  type PlanStyle,
  type Profile,
  type WeekbeatDB,
} from '../core/index.ts';
import { choosePlain, isPlain } from './plain.ts';

/**
 * How much Weekbeat does, the one choice for it (#358, owner decision 31.12.2026): "simple" is the plain mode with one
 * weekly goal, "smart" lets Weekbeat lead, and by "hand" the person has goals of their own and asks for suggestions.
 * It is read from what is saved anyway, so older data and exports have a mode too.
 */
export const MODES = ['simple', 'smart', 'hand'] as const;
export type Mode = (typeof MODES)[number];

/** People from before the choice have none; several goals are the mark of "by hand" then. */
export const styleOf = (profile: Pick<Profile, 'style' | 'goals'>): PlanStyle =>
  profile.style ?? (isMix(profile.goals) ? 'personal' : 'simple');

export const modeOf = (profile: Pick<Profile, 'game' | 'style' | 'goals'>): Mode =>
  isPlain(profile) ? 'simple' : styleOf(profile) === 'personal' ? 'hand' : 'smart';

/** What a mode stands for in the saved data; who already follows a story keeps that in "smart". */
export const styleFor = (mode: Mode, now?: PlanStyle): PlanStyle =>
  mode === 'hand' ? 'personal' : mode === 'smart' && now === 'adventure' ? now : 'simple';

/** Saves the choice; goals that don't fit the mode are parked and come back with it, entries are never touched. */
export async function saveMode(db: WeekbeatDB, id: Id, mode: Mode, today: IsoDate): Promise<void> {
  await db.transaction('rw', db.profiles, db.households, async () => {
    const people = await db.profiles.toArray();
    const me = people.find((p) => p.id === id);
    await choosePlain(db, id, mode === 'simple', people, (await getHousehold(db))?.gameMode);
    await setStyle(db, id, styleFor(mode, me?.style), today);
  });
}
