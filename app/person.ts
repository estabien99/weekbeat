import type { Lang, NewProfile, Profile } from '../core/index.ts';

/**
 * The setup asks no name (#220): until a second person joins, the only one is stored under one of these, and the app
 * says "du" instead of using it.
 */
export const UNNAMED: Record<Lang, string> = { de: 'Ich', en: 'Me' };

export const isUnnamed = (p: Pick<Profile, 'name'>): boolean => Object.values(UNNAMED).includes(p.name);

/** Options for a text with `{{name}}`: without a name, i18next takes its `_self` variant. */
export const who = (p: Pick<Profile, 'name'>): { name: string; context?: 'self' } =>
  isUnnamed(p) ? { name: p.name, context: 'self' } : { name: p.name };

/** A person as `updateProfile` takes them: change one field and hand it back. */
export const editable = (p: Profile): NewProfile => ({
  name: p.name,
  lang: p.lang,
  level: p.level,
  goal: p.goals[0] ?? { kind: 'sessions', target: 3 },
  sessionMin: p.preferredSessionMin,
});
