/**
 * Hands a text file to the person. In the browser it downloads; the Android app has no downloads, so the file goes
 * to the system's share sheet (save to Drive, Files, …). The app keeps only the latest one, in its private cache.
 */
export async function saveTextFile(name: string, text: string): Promise<void> {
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
    await Share.share({ files: [uri] });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
