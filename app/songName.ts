import type { TFunction } from 'i18next';
import type { Song } from '../core/index.ts';

/** A song's name, picked from the list of its main instrument by calendar week: the same week, the same name. */
export function songName(t: TFunction, song: Pick<Song, 'theme' | 'week'>): string {
  const names = t(`track.songs.${song.theme}`, { returnObjects: true }) as string[];
  return names[song.week % names.length]!;
}
