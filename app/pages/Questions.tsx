import { useLiveQuery } from 'dexie-react-hooks';
import { getAvailability, type Profile } from '../../core/index.ts';
import { COACH_ID } from '../../connectors/freeletics-coach/coach.ts';
import { AIM_HASH, draftOf, leadingAim } from '../aim.ts';
import { db } from '../db.ts';
import { Setup } from './Setup.tsx';

/** The questions of the setup once more (#288), with today's answers; nothing is deleted. */
export function Questions({ profile }: { profile: Profile }) {
  // Read once: saving must not fill the form in anew while it is still open.
  const known = useLiveQuery(
    async () => ({
      windows: (await getAvailability(db, profile.id))?.windows ?? [],
      places: await db.places.toArray(),
      coached: (await db.programmes.where('profileId').equals(profile.id).toArray()).some(
        (p) => p.connectorId === COACH_ID,
      ),
    }),
    [profile.id],
  );
  if (!known) return null;
  const front = leadingAim(profile);
  return (
    <Setup
      onStart={() => undefined}
      onDone={() => {
        location.hash = AIM_HASH;
      }}
      again={{
        profile,
        ...known,
        ...(front ? { aim: draftOf(front, profile) } : {}),
        onBack: () => {
          location.hash = AIM_HASH;
        },
      }}
    />
  );
}
