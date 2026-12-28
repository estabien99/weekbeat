/** The pages behind "Ich": progress stays on top, everything to set has a page of its own (#190). */
export const ME_HASH = '#/ich';
export const ME_PARTS = ['health', 'people', 'mix', 'gear', 'connect', 'look', 'game', 'data'] as const;
export type MePart = (typeof ME_PARTS)[number];

const SLUG: Record<MePart, string> = {
  health: 'gesundheit',
  people: 'personen',
  mix: 'band',
  gear: 'geraete',
  connect: 'verbindungen',
  look: 'aussehen',
  game: 'spiel',
  data: 'daten',
};

export const meHash = (part: MePart) => `${ME_HASH}/${SLUG[part]}`;
export const mePartFromHash = (hash: string): MePart | undefined =>
  // The mix had a page of its own before the band (#210); old links still lead there.
  hash === `${ME_HASH}/mischung` ? 'mix' : ME_PARTS.find((p) => meHash(p) === hash);
