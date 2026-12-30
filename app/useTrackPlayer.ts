import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../core/index.ts';
import { playTrack, type TrackPlayer, type TrackSoundOptions } from './trackSound.ts';

/** Plays one track at a time, only after a tap; leaving the page or putting the app away stops it. */
export function useTrackPlayer() {
  const [playing, setPlaying] = useState(false);
  const player = useRef<TrackPlayer | null>(null);
  const latest = useRef<{ track: Track; options: TrackSoundOptions }>(undefined);
  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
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
  const play = (track: Track, options: TrackSoundOptions, onStep?: (step: number) => void) => {
    stop();
    latest.current = { track, options };
    player.current = playTrack(() => latest.current!, onStep);
    setPlaying(true);
  };
  /** What changes while it plays is heard from the next step on. */
  const update = useCallback((track: Track, options: TrackSoundOptions) => {
    latest.current = { track, options };
  }, []);
  return { playing, play, stop, update };
}
