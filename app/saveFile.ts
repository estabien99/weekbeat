/**
 * Hands a text file to the person. In the browser it downloads; the Android app has no downloads, so the file goes
 * to the system's share sheet (save to Drive, Files, …). The app keeps only the latest one, in its private cache.
 * Says whether it was handed over or the person closed the share sheet; everything else that goes wrong throws.
 */
export async function saveTextFile(
  name: string,
  text: string,
  type: 'application/json' | 'text/calendar' = 'application/json',
): Promise<'saved' | 'cancelled'> {
  if (import.meta.env.VITE_NATIVE === '1') {
    const [{ Directory, Encoding, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    // The previous export; missing on the first one.
    await Filesystem.rmdir({ path: 'export', directory: Directory.Cache, recursive: true }).catch(() => undefined);
    const { uri } = await Filesystem.writeFile({
      path: `export/${name}`,
      directory: Directory.Cache,
      data: text,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await Share.share({ files: [uri] });
    } catch (e) {
      // The plugin's only sign of a closed share sheet is this message (SharePlugin.java).
      if (e instanceof Error && e.message === 'Share canceled') return 'cancelled';
      throw e;
    }
    return 'saved';
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}
