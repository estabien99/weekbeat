import { describe, expect, it } from 'vitest';
import de from './de.json';
import en from './en.json';

/**
 * Health, consent and legal wording changes only with the owner's approval. The texts stand in files that may merge
 * without it, so this table holds a hash of them, and the "Owner OK" gate holds every PR that touches this file.
 * When the wording changes on purpose, copy the new hash from the failing test. The privacy page: privacy.test.ts.
 */
const STATE: Record<string, string> = {
  calendar: '800fda6cd47b6eca',
  errors: '78777c930718ddde',
  exercises: '58c5b6824b45af62',
  footer: 'ef7c65a33cbeb1de',
  garmin: '7a40d790e45b87fa',
  google: '17b34ca9fcadbe4d',
  health: 'a76dc576505cf286',
  homeAssistant: '7485c312451eda99',
  imprint: '628562d9cbe64c37',
  meet: '053c5e715c1fdc87',
  practice: '78f8e248bc2b11b4',
  setup: '7124a5a396074291',
  sick: '2d2f437bb68dc318',
  startOver: '0d4baa0d166e5b29',
  weather: '838a289a77d663b5',
};

/** Sections and single texts that always count: health, legal, deleting, and what is stored or leaves the device. */
const ALWAYS = [
  ...['health', 'sick', 'imprint', 'startOver', 'footer.disclaimer', 'practice.endHint'],
  ...['garmin.kept', 'garmin.auto', 'weather.sendsMore', 'weather.townHint', 'calendar.kept', 'calendar.secret'],
  ...['google.how', 'homeAssistant.sendsMore', 'homeAssistant.kept', 'meet.linkHint', 'meet.whoHint'],
];
/** Words that make any other text count too, wherever it stands: consent, privacy law, health claims. */
const WORDS = {
  de: /willig(e|st|en|t|ung)\b|zustimm|Datenschutz|DSGVO|Gesundheit|medizin|ärzt|\barzt|diagnos|krankheit|verletz|schmerz|therap|heil(en|t|ung|sam)|linder|vorbeug/i,
  en: /\bconsent|\bprivacy|GDPR|\bhealth|medic|doctor|diagnos|illness|disease|injur|\bpain|therap|\bcure|\bheal(s|ing)?\b|\bprevent/i,
};

type Texts = { [key: string]: unknown };
const flat = (texts: Texts, path = ''): [string, string][] =>
  Object.entries(texts).flatMap(([key, v]) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? flat(v as Texts, `${path}${key}.`)
      : [[path + key, JSON.stringify(v)] as [string, string]],
  );

/** Hash of the guarded texts per section, in both languages; a text counts in both when it counts in one. */
async function stateOf(german: Texts, english: Texts): Promise<Record<string, string>> {
  const [g, e] = [new Map(flat(german)), new Map(flat(english))];
  const guarded = [...new Set([...g.keys(), ...e.keys()])]
    .filter((key) => !key.startsWith('privacy.'))
    .filter(
      (key) =>
        ALWAYS.some((a) => key === a || key.startsWith(`${a}.`)) ||
        WORDS.de.test(g.get(key) ?? '') ||
        WORDS.en.test(e.get(key) ?? ''),
    )
    .sort();
  const state: Record<string, string> = {};
  for (const section of new Set(guarded.map((key) => key.split('.')[0]!))) {
    const texts = guarded.filter((key) => key.split('.')[0] === section).map((key) => [key, g.get(key), e.get(key)]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(texts)));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    state[section] = hex.slice(0, 16);
  }
  return state;
}

describe('health, consent and legal wording', () => {
  it('changes only together with this table', async () => {
    expect(await stateOf(de, en)).toEqual(STATE);
  });

  it('knows every section and text it names', () => {
    const keys = [...flat(de), ...flat(en)].map(([key]) => key);
    expect(ALWAYS.filter((a) => !keys.some((key) => key === a || key.startsWith(`${a}.`)))).toEqual([]);
  });

  it('notices a changed, a removed and a new text, but no other wording', async () => {
    const before = await stateOf({ health: { ok: 'Ja' }, week: { a: 'Hallo' } }, { health: { ok: 'Yes' } });
    expect(await stateOf({ health: { ok: 'Ja' }, week: { a: 'Hi' } }, { health: { ok: 'Yes' } })).toEqual(before);
    expect(await stateOf({ health: { ok: 'Ja' } }, { health: { ok: 'Yes!' } })).not.toEqual(before);
    expect(await stateOf({}, {})).not.toEqual(before);
    const claim = { health: { ok: 'Ja' }, week: { a: 'Hilft gegen Schmerzen' } };
    expect(await stateOf(claim, { health: { ok: 'Yes' } })).not.toEqual(before);
  });
});
