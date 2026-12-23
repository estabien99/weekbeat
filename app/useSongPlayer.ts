import { useCallback, useEffect, useRef, useState } from 'react';
import { playSong, type SongPlayback } from './songSound.ts';
import type { TrackPlayer } from './trackSound.ts';

/**
 * Plays a song on a page: `bar` is the one heard now, undefined while silent. The newest `playback` is asked at every
 * step, so a new genre is heard at once. Leaving the page or putting the app away stops it.
 */
export function useSongPlayer(playback: SongPlayback | undefined) {
  const [bar, setBar] = useState<number>();
  const player = useRef<TrackPlayer | null>(null);
  const latest = useRef(playback);
  useEffect(() => {
    latest.current = playback;
  });
  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setBar(undefined);
  }, []);
  /** From a tap only. */
  const start = (from: number, onEnd?: () => void) => {
    if (!latest.current) return;
    player.current = playSong(() => latest.current!, {
      from,
      onBar: setBar,
      onEnd: () => {
        stop();
        onEnd?.();
      },
    });
    setBar(from);
  };
  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
      player.current = null;
    };
  }, [stop]);
  return { bar, start, stop };
}
