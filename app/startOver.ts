import { useSyncExternalStore } from 'react';
import { clearAll, clearHistory, exportAll, exportFileName, type Id } from '../core/index.ts';
import { db } from './db.ts';
import { forgetRecordings, revokeAll } from './garmin.ts';
import { emptyHaLists } from './homeAssistant.ts';
import { applyLook } from './look.ts';
import { forgetRestart } from './restart.ts';
import { saveTextFile } from './saveFile.ts';

/** Everything the app keeps beside the database starts with this. */
const PREFIX = 'weekbeat.';

function forgetStored(storage: Storage): void {
  for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key);
}

/** Saves all data as a file; "cancelled" when the person closed the share sheet. */
export async function saveBackup(): Promise<'saved' | 'cancelled'> {
  const file = await exportAll(db);
  return saveTextFile(exportFileName(new Date()), JSON.stringify(file, null, 2));
}

/** Deletes one person's history; fetching recordings by itself stops, or the last weeks would be back at once. */
export async function deleteHistory(profileId: Id): Promise<void> {
  await forgetRecordings(profileId);
  await clearHistory(db, profileId);
  forgetRestart(profileId);
}

/** Whether intervals.icu could not be reached to withdraw the access; the setup, on screen by then, says so. */
let unrevoked = false;
const listeners = new Set<() => void>();
export const useUnrevoked = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unrevoked,
  );

/** Deletes everything on this device. The app then shows the setup. */
export async function deleteEverything(fetchFn: typeof fetch = fetch): Promise<void> {
  const connections = await db.connectors.toArray();
  // Off the device first: a slow intervals.icu must not keep anything here.
  await clearAll(db);
  // The setup takes over; it ends on the start page.
  location.hash = '#/';
  applyLook();
  try {
    forgetStored(localStorage);
    forgetStored(sessionStorage);
  } catch {
    // Storage is blocked: then nothing was kept there either.
  }
  // Nothing may remind any more; when Home Assistant is out of reach, its list ends after two weeks at the latest.
  void emptyHaLists(connections);
  unrevoked = (await revokeAll(connections, fetchFn)) > 0;
  for (const l of listeners) l();
}
