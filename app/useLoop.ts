import { useCallback, useEffect, useRef, useState } from 'react';
import { play, type Heard, type TrackPlayer } from './trackSound.ts';

/**
 * Plays one loop at a time, only after a tap; `playing` says which. The newest `heardAt` is asked at every step, so a
 * change is heard at once. Leaving the page or putting the app away stops it.
 */
export function useLoop() {
  const [playing, setPlaying] = useState<string>();
  const player = useRef<TrackPlayer | null>(null);
  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setPlaying(undefined);
  }, []);
  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      player.current?.stop();
      player.current = null;
    };
  }, [stop]);
  /** From a tap only. */
  const start = (name: string, loop: number, heardAt: (step: number) => Heard, onStep: (step: number) => void) => {
    stop();
    player.current = play(heardAt, { loop, onStep });
    setPlaying(name);
  };
  return { playing, start, stop };
}
