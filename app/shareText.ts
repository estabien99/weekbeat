/**
 * Hands a message to the phone's share menu, so the person sends it with the app they like; without one it goes to
 * the clipboard. Says what happened; when neither works it throws, and the text can still be copied by hand.
 */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (import.meta.env.VITE_NATIVE === '1') {
    const { Share } = await import('@capacitor/share');
    try {
      await Share.share({ text });
      return 'shared';
    } catch (e) {
      // The plugin's only sign of a closed share sheet is this message (SharePlugin.java).
      if (e instanceof Error && e.message === 'Share canceled') return 'cancelled';
      throw e;
    }
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Not allowed here (e.g. inside another page): the clipboard is still an option.
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
