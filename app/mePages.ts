/** The pages behind "Ich": progress first, the settings beside it, and a page of its own for each thing to set (#190). */
export const ME_HASH = '#/ich';
/** "Ich", opened at the settings. */
export const SETTINGS_HASH = `${ME_HASH}/einstellungen`;
/** "Ich", opened at the audience (#395). */
export const AUDIENCE_HASH = `${ME_HASH}/publikum`;
export const ME_PARTS = [
  'health',
  'mix',
  'sports',
  'times',
  'sessions',
  'coach',
  'gear',
  'look',
  'game',
  'connect',
  'data',
  'people',
] as const;
export type MePart = (typeof ME_PARTS)[number];

const SLUG: Record<MePart, string> = {
  health: 'gesundheit',
  mix: 'band',
  sports: 'sportarten',
  times: 'zeiten',
  sessions: 'einheiten',
  coach: 'freeletics',
  gear: 'geraete',
  look: 'aussehen',
  game: 'spiel',
  connect: 'verbindungen',
  data: 'daten',
  people: 'personen',
};

export const meHash = (part: MePart) => `${ME_HASH}/${SLUG[part]}`;
export const mePartFromHash = (hash: string): MePart | undefined =>
  // "Mehr oder weniger" had a page of its own before (#210); old links still lead to it.
  hash === `${ME_HASH}/mischung` ? 'sports' : ME_PARTS.find((p) => meHash(p) === hash);

/** Older links to the settings had an address of their own. */
export const isSettingsHash = (hash: string): boolean => hash === SETTINGS_HASH || hash === '#/einstellungen';
