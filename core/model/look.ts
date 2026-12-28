import type { WeekbeatDB } from './db.ts';
import { LOOKS, type Id, type Look, type Theme } from './types.ts';
import { ValidationError } from './repo.ts';

export const THEMES = Object.keys(LOOKS) as Theme[];
export const DEFAULT_LOOK: Look = { theme: 'drum', colour: 'blue' };

export const isLook = (x: Pick<Look, 'theme' | 'colour'>): boolean =>
  Object.hasOwn(LOOKS, x.theme) && (LOOKS[x.theme] as readonly string[]).includes(x.colour);

/** What to show now: the chosen colour, or the theme's dark or high-contrast one while the device asks for it. */
export function shownLook(look: Look, device: { dark: boolean; contrast: boolean }): Pick<Look, 'theme' | 'colour'> {
  const { theme, colour } = look;
  if (look.fixed || colour === 'contrast') return { theme, colour };
  if (device.contrast) return { theme, colour: 'contrast' };
  return { theme, colour: device.dark ? 'dark' : colour };
}

export async function setLook(db: WeekbeatDB, id: Id, look: Look): Promise<void> {
  if (!isLook(look)) throw new ValidationError('look', 'Unknown look');
  if (!(await db.profiles.get(id))) throw new ValidationError('profile', 'Unknown profile');
  await db.profiles.update(id, { look });
}
