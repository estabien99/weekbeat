/**
 * Asks the browser to keep this site's data for good. Without it, a browser may delete IndexedDB when the device
 * runs low on space, and everything people log lives only there. The browser decides (Chrome without asking, more
 * likely once the app is installed), so a "no" is asked again on a later start. Never throws: without it the app
 * works as before.
 */
export async function keepStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = navigator.storage,
): Promise<boolean> {
  try {
    if (!storage?.persist) return false;
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return false;
  }
}
