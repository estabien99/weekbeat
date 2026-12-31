import { setGameEnabled, setGameMode, type GameMode, type Id, type Profile, type WeekbeatDB } from '../core/index.ts';

/**
 * The plain mode (#230): the week, its goal and how the last weeks went, without points, badges, stories, songs and
 * jokes. The person shown already carries the household's switch (`withHousehold`), so one look at them is enough.
 */
export const isPlain = (profile: Pick<Profile, 'game'>): boolean => !profile.game.enabled;

/** People as the app shows them: a household that switched the game off as a whole is plain for everyone. */
export const withHousehold = (profiles: Profile[], mode: GameMode | undefined): Profile[] =>
  mode === 'off' ? profiles.map((p) => ({ ...p, game: { ...p.game, enabled: false } })) : profiles;

/** Saves one person's choice. Where the household had the game off, the others stay plain. */
export async function choosePlain(
  db: WeekbeatDB,
  id: Id,
  plain: boolean,
  profiles: readonly Profile[],
  mode: GameMode | undefined,
): Promise<void> {
  await db.transaction('rw', db.profiles, db.households, async () => {
    if (mode === 'off') {
      if (plain) return;
      for (const p of profiles) if (p.id !== id) await setGameEnabled(db, p.id, false);
      await setGameMode(db, 'solo');
    }
    await setGameEnabled(db, id, !plain);
  });
}
